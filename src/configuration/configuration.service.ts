import { Injectable } from '@nestjs/common';

export type DatabaseDialect = 'sqlite' | 'mysql' | 'postgres';

export const DATABASE_DIALECTS: DatabaseDialect[] = [
  'sqlite',
  'mysql',
  'postgres',
];

export interface DatabaseConfig {
  dialect: DatabaseDialect;
  /** sqlite only: the database file. */
  storage: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
  logging: boolean;
}

/**
 * Reads the database settings from an environment. A plain function (not only
 * a getter) because the migration, seed and create-admin scripts run outside
 * Nest and need the same answer the app gets.
 *
 * Fails closed on an unknown dialect, and on a server dialect missing its
 * connection details, rather than quietly falling back to SQLite: a
 * production deploy that forgot DB_DIALECT must not start on an empty file.
 */
export function databaseConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): DatabaseConfig {
  const dialect = (env.DB_DIALECT || 'sqlite').trim() as DatabaseDialect;
  if (!DATABASE_DIALECTS.includes(dialect)) {
    throw new Error(
      `DB_DIALECT must be one of ${DATABASE_DIALECTS.join(', ')} (got "${env.DB_DIALECT}").`,
    );
  }
  const logging = env.DB_LOGGING === 'true';
  if (dialect === 'sqlite') {
    return {
      dialect,
      storage: env.DB_STORAGE || './data/dev.sqlite',
      logging,
    };
  }
  const missing = ['DB_HOST', 'DB_NAME', 'DB_USERNAME'].filter(
    (key) => !env[key],
  );
  if (missing.length) {
    throw new Error(
      `Missing database environment variable(s) for ${dialect}: ${missing.join(', ')}`,
    );
  }
  return {
    dialect,
    storage: '',
    host: env.DB_HOST,
    port: env.DB_PORT ? Number(env.DB_PORT) : dialect === 'mysql' ? 3306 : 5432,
    database: env.DB_NAME,
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD || '',
    logging,
  };
}

@Injectable()
export class ConfigurationService {
  get authConfig() {
    const jwtSecret = process.env.JWT_SECRET;
    // Fail closed: no insecure fallback. A missing secret would let anyone
    // forge tokens, so refuse to start instead.
    if (!jwtSecret) {
      throw new Error(
        'JWT_SECRET environment variable is required and must be set.',
      );
    }
    return {
      jwtSecret,
      jwtExpirationTime: process.env.JWT_EXPIRES_IN || '1h',
      // Idle limit: every refresh issues a new refresh token with this
      // lifetime, so someone who opens the admin within it stays signed in.
      // Rotation with reuse detection (auth/refresh-rotation.ts) is what
      // makes a long value safe.
      jwtRefreshTokenExpirationTime:
        process.env.JWT_EXPIRATION_REFRESH_TIME || '30d',
      // Unlike hhc-backend this is on by default: there are no tokens from
      // before rotation to be careful with. 'false' switches to log-only.
      refreshReuseEnforce: process.env.REFRESH_REUSE_ENFORCE !== 'false',
    };
  }

  get databaseConfig(): DatabaseConfig {
    return databaseConfigFromEnv(process.env);
  }

  get isDevelopment(): boolean {
    return this.nodeEnv === 'development';
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  get isTest(): boolean {
    return this.nodeEnv === 'test';
  }

  get nodeEnv(): string {
    return process.env.NODE_ENV || 'development';
  }

  get port(): number {
    return Number(process.env.TRANSPORT_PORT) || 3001;
  }

  get corsOrigins() {
    return process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : [];
  }

  get swaggerConfig() {
    return {
      version: process.env.API_VERSION || 'v1.0.0',
    };
  }

  // Off by default — Swagger publishes the full API surface, so it must be
  // explicitly opted into (ENABLE_DOCUMENTATION=true) per environment.
  get documentationEnabled(): boolean {
    return process.env.ENABLE_DOCUMENTATION === 'true';
  }

  // Optional HTTP Basic Auth gate for the /documentation route. When both are
  // set, the docs page prompts for credentials before rendering.
  get swaggerAuth() {
    return {
      user: process.env.SWAGGER_USER || '',
      password: process.env.SWAGGER_PASSWORD || '',
    };
  }

  get rateLimitConfig() {
    const num = (value: string | undefined, fallback: number) =>
      Number(value) > 0 ? Number(value) : fallback;
    return {
      // Global: keyed per user for signed-in calls, per IP otherwise.
      windowMs: num(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
      max: num(process.env.RATE_LIMIT_MAX, 1500),
      // /auth/login: password guessing.
      authWindowMs: num(process.env.AUTH_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
      authMax: num(process.env.AUTH_RATE_LIMIT_MAX, 30),
      // POST /public/leads, per IP. The per-mobile limit below is separate.
      publicLeadsWindowMs: num(
        process.env.PUBLIC_LEADS_RATE_LIMIT_WINDOW_MS,
        60 * 60 * 1000,
      ),
      publicLeadsMax: num(process.env.PUBLIC_LEADS_RATE_LIMIT_MAX, 20),
    };
  }

  /**
   * Interest-form leads accepted per mobile number in a rolling hour. The
   * site's own limiter is per Vercel instance (memory), so this is the one
   * that actually holds.
   */
  get interestLimitPerHour(): number {
    const value = Number(process.env.INTEREST_LIMIT_PER_HOUR);
    return Number.isInteger(value) && value > 0 ? value : 10;
  }

  /**
   * The secret shared by the website and the backend (REVALIDATE_SECRET),
   * used both ways: the backend sends it to the site's revalidate webhook
   * (x-revalidate-secret), and the site sends it with forwarded interest
   * forms (x-site-secret) so the lead limiter trusts its x-client-ip. Empty
   * means neither is trusted.
   */
  get siteSharedSecret(): string {
    return process.env.REVALIDATE_SECRET || '';
  }

  /**
   * The public site's cache webhook. With no URL the webhook is skipped (local
   * development, or before the site reads from the API).
   */
  get siteRevalidate() {
    return {
      url: process.env.SITE_REVALIDATE_URL?.trim() || '',
      secret: this.siteSharedSecret,
    };
  }
}
