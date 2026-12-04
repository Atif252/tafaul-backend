import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ErrorCode } from './error-codes';
import { publicErrorMessage } from './public-error';

// Automated vulnerability scanners constantly probe public servers for PHP
// webshells, WordPress, config files, etc. Our API is Node/JSON and has none of
// these, so they always 404 — but the full banner per probe floods the logs.
// Requests matching this pattern are logged as a single terse line instead.
const SCANNER_PROBE =
  /\.(php|phtml|php5|asp|aspx|jsp|cgi|env|bak|sql|old|swp|git|yml|ini)$|\/(wp-admin|wp-login|wp-content|wp-includes|xmlrpc|phpmyadmin|phpMyAdmin|\/pma|\.env|\.git|vendor\/phpunit|eval-stdin|cgi-bin|boaform|solr|actuator|autodiscover|owa\/auth|\.well-known\/security)/i;

function codeForStatus(status: number): string {
  switch (status) {
    case 400:
      return ErrorCode.InvalidInput;
    case 401:
      return ErrorCode.Unauthorized;
    case 403:
      return ErrorCode.Forbidden;
    case 404:
      return ErrorCode.NotFound;
    case 409:
      return ErrorCode.Conflict;
    case 429:
      return ErrorCode.RateLimited;
    default:
      return ErrorCode.GeneralError;
  }
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: any, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = ErrorCode.GeneralError;
    let message = 'Internal server error';
    // Separate lines of a validation failure, for a client that lists them.
    let errors: string[] | undefined;
    // Machine-readable facts about the records a rule refused (plot and
    // block numbers, counts), so a client can highlight them without parsing
    // the message. Shapes per code: docs/errors.md.
    let details: Record<string, unknown> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();

      const responseData = exception.getResponse();
      if (typeof responseData === 'object' && responseData !== null) {
        const res: any = responseData;
        code = res.code || code;
        const raw = res.message || res.description || message;
        // Clients show `message` as is, so it is always one string. A
        // hand-thrown `new BadRequestException(['a', 'b'])` still sends an
        // array; join it rather than let it render as "a,b".
        if (Array.isArray(raw)) {
          errors = raw.map(String);
          message = errors.join(' ');
        } else {
          message = String(raw);
        }
        if (Array.isArray(res.errors)) errors = res.errors.map(String);
        if (
          res.details &&
          typeof res.details === 'object' &&
          !Array.isArray(res.details)
        ) {
          details = res.details;
        }
        // Passport's 401 and Nest's own 4xx carry no code; give them one so
        // every error response has a code a client can switch on.
        if (!res.code) code = codeForStatus(status);
      } else if (typeof responseData === 'string') {
        message = responseData;
      }
    } else if (exception instanceof Error) {
      // A database or runtime error's own text is for the logs, not the
      // client (see publicErrorMessage); the 5xx block below logs it.
      message = publicErrorMessage(exception);
    }

    // Log failed requests (4xx and 5xx errors)
    const statusCode = Number(status);
    if (statusCode >= 400) {
      const logData = {
        timestamp: new Date().toISOString(),
        method: request.method,
        route: request.url,
        statusCode: status,
        errorCode: code,
        message:
          exception instanceof Error && !(exception instanceof HttpException)
            ? exception.message
            : message,
        ip: request.ip,
        userAgent: request.get('user-agent') || 'N/A',
      };

      if (statusCode >= 500) {
        // Server errors (5xx) - log as error with stack trace
        console.error(
          '╔════════════════════════════════════════════════════════════════',
        );
        console.error('║ [SERVER ERROR - 5xx]');
        console.error(`║ Method: ${logData.method}`);
        console.error(`║ Route: ${logData.route}`);
        console.error(`║ Status: ${logData.statusCode}`);
        console.error(`║ Error Code: ${logData.errorCode}`);
        console.error(`║ Message: ${logData.message}`);
        console.error(`║ IP: ${logData.ip}`);
        console.error(`║ User-Agent: ${logData.userAgent}`);
        console.error(`║ Time: ${logData.timestamp}`);
        // Only emit full stack traces outside production to avoid leaking
        // internal code structure / file paths into shared log sinks.
        if (exception.stack && process.env.NODE_ENV !== 'production') {
          console.error('║ Stack Trace:');
          console.error(exception.stack);
        }
        console.error(
          '╚════════════════════════════════════════════════════════════════',
        );
      } else if (SCANNER_PROBE.test(request.url)) {
        // Vulnerability-scanner probe (e.g. /xyn.php) — never a real client.
        // Collapse to ONE line so the logs aren't flooded, but keep a trace.
        console.warn(
          `[probe] ${logData.statusCode} ${logData.method} ${logData.route} from ${logData.ip}`,
        );
      } else {
        // Client errors (4xx) - log as warning
        console.warn(
          '╔════════════════════════════════════════════════════════════════',
        );
        console.warn('║ [CLIENT ERROR - 4xx]');
        console.warn(`║ Method: ${logData.method}`);
        console.warn(`║ Route: ${logData.route}`);
        console.warn(`║ Status: ${logData.statusCode}`);
        console.warn(`║ Error Code: ${logData.errorCode}`);
        console.warn(`║ Message: ${logData.message}`);
        console.warn(`║ IP: ${logData.ip}`);
        console.warn(`║ User-Agent: ${logData.userAgent}`);
        console.warn(`║ Time: ${logData.timestamp}`);
        console.warn(
          '╚════════════════════════════════════════════════════════════════',
        );
      }
    }

    response.status(status).json({
      code,
      message,
      ...(errors?.length ? { errors } : {}),
      ...(details ? { details } : {}),
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
