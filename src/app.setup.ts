import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { TimeoutInterceptor } from './common/interceptors/interceptors';
import { GlobalValidationPipe } from './common/pipes/global-validation.pipe';
import { rateLimitKey } from './common/utils/rate-limit-key';
import { publicLeadsRateLimitKey } from './common/utils/site-client-ip';
import { ConfigurationModule } from './configuration/configuration.module';
import { ConfigurationService } from './configuration/configuration.service';
import { setupSwagger } from './setup-swagger';
import { ErrorCode } from './shared/error-codes';
import { AllExceptionsFilter } from './shared/http-exception.filter';

/**
 * Everything main.ts sets on the app before it listens, in one function so the
 * e2e tests run against exactly the same pipeline (headers, CORS, limits,
 * validation, error envelope).
 */
export function configureApp(app: NestExpressApplication): void {
  const configService = app
    .select(ConfigurationModule)
    .get(ConfigurationService);

  // Security headers. CSP / cross-origin embedder policy are disabled because
  // this is a JSON API (no server-rendered HTML) and enabling them would block
  // the Swagger UI assets; the meaningful protections (HSTS, noSniff, frameguard,
  // referrer-policy, hidePoweredBy, etc.) stay on.
  // NOTE: no CSRF middleware — auth is stateless Bearer tokens in the
  // Authorization header (not cookies), so the API is not CSRF-exploitable.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  // Build the CORS allow-list from CORS_ORIGIN (comma-separated): the admin
  // app. Requests with no Origin header (the website's server, curl) are
  // always allowed — the Origin header is only sent by browsers, which is what
  // the allow-list is protecting. Entries are normalised (trim + drop trailing
  // slash), and one may use * for one host label — "https://*.vercel.app" —
  // for preview deployments whose subdomain changes with every build.
  const normalizeOrigin = (value: string) => value.trim().replace(/\/+$/, '');
  const escapeRegExp = (value: string) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const configured = configService.corsOrigins
    .map(normalizeOrigin)
    .filter(Boolean);
  const allowedOrigins = new Set(
    configured.filter((origin) => !origin.includes('*')),
  );
  const allowedPatterns = configured
    .filter((origin) => origin.includes('*'))
    .map(
      (origin) =>
        new RegExp(`^${origin.split('*').map(escapeRegExp).join('[^./]+')}$`),
    );

  app.enableCors({
    origin: (origin, callback) => {
      const candidate = origin ? normalizeOrigin(origin) : '';
      if (
        !origin ||
        allowedOrigins.has(candidate) ||
        allowedPatterns.some((pattern) => pattern.test(candidate))
      ) {
        callback(null, true);
      } else {
        console.warn(`Blocked CORS origin: ${origin}`);
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: false,
  });

  app.useGlobalInterceptors(new TimeoutInterceptor());

  // Trust the first proxy (load balancer) so express-rate-limit keys on the
  // real client IP from X-Forwarded-For, not the proxy's internal IP.
  app.set('trust proxy', 1);

  const limits = configService.rateLimitConfig;
  const tooMany =
    (message: string, label: string) => (req: Request, res: Response) => {
      console.error(
        `[${label} RATE LIMIT EXCEEDED] IP: ${req.ip} Path: ${req.path} Time: ${new Date().toISOString()}`,
      );
      // The same envelope as every other error (AllExceptionsFilter).
      res.status(429).json({
        code: ErrorCode.RateLimited,
        message,
        statusCode: 429,
        timestamp: new Date().toISOString(),
        path: req.originalUrl,
      });
    };

  // Global limiter. Keyed per USER for authenticated requests (JWT `sub`),
  // per IP only for anonymous ones - see rateLimitKey() for the decision
  // table and why.
  const jwtService = app.get(JwtService, { strict: false });
  const jwtSecret = configService.authConfig.jwtSecret;
  const verifyAccessToken = (token: string) =>
    jwtService.verify(token, { secret: jwtSecret });
  app.use(
    rateLimit({
      windowMs: limits.windowMs,
      max: limits.max,
      keyGenerator: (req) => rateLimitKey(req, verifyAccessToken),
      handler: tooMany('Too many requests, please try again later.', 'GLOBAL'),
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  // Strict limiter for the one brute-forceable auth endpoint. Deliberately
  // NOT applied to /auth/refresh-token, /auth/logout or
  // /auth/change-password, which are token-bearing and called routinely.
  // Only failed attempts count: an office signing in every morning from one
  // address must not lock itself out, while password guessing still does.
  app.use(
    '/auth/login',
    rateLimit({
      windowMs: limits.authWindowMs,
      max: limits.authMax,
      skipSuccessfulRequests: true,
      handler: tooMany('Too many attempts, please try again later.', 'AUTH'),
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  // The interest form is the only unauthenticated write in the API. Per
  // visitor address here; LeadsService adds a per-mobile limit
  // (INTEREST_LIMIT_PER_HOUR). The website's server forwards the form, so
  // every lead arrives from its address: when it proves itself with the
  // shared secret, the bucket is the visitor's address it forwards in
  // x-client-ip (see site-client-ip.ts).
  const siteSecret = configService.siteSharedSecret;
  app.use(
    '/public/leads',
    rateLimit({
      windowMs: limits.publicLeadsWindowMs,
      max: limits.publicLeadsMax,
      keyGenerator: (req) => publicLeadsRateLimitKey(req, siteSecret),
      skip: (req) => req.method !== 'POST',
      handler: tooMany(
        'Too many submissions, please try again later.',
        'PUBLIC LEADS',
      ),
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  // Strict whitelisting on request bodies only (kills mass-assignment),
  // transform-only on query/param so pagination & sort keep working.
  app.useGlobalPipes(new GlobalValidationPipe());

  if (configService.documentationEnabled) {
    setupSwagger(app);
  }

  app.useGlobalFilters(new AllExceptionsFilter());
}
