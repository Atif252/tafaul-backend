import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ErrorCode } from './error-codes';
import { publicErrorMessage } from './public-error';
import {
  ConfigurationErrorResult,
  ForbiddenResult,
  InternalServerErrorResult,
  NotFoundResult,
} from './errors';

/**
 * Contains helper methods to generate HTTP responses in a NestJS application.
 */
@Injectable()
export class ResponseBuilder {
  private static readonly logger = new Logger('ResponseBuilder');

  public static configurationError(code: string, description: string): never {
    const errorResult: ConfigurationErrorResult = new ConfigurationErrorResult(
      code,
      description,
    );
    throw new HttpException(
      {
        success: false,
        ...errorResult,
      },
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }

  public static forbidden(code: string, description: string): never {
    const errorResult: ForbiddenResult = new ForbiddenResult(code, description);
    throw new ForbiddenException({
      success: false,
      ...errorResult,
    });
  }

  /**
   * The catch-all for a service's `catch (err)`. An HttpException thrown inside
   * the try (a 400/403/404/409 with its own message) passes through unchanged:
   * re-wrapping it as a 500 lost its status and, for a not-found, its text
   * ("Not Found Exception"). Anything else is a real failure: the original is
   * logged, and the caller gets a 500 whose text is safe to show (see
   * publicErrorMessage).
   */
  public static internalServerError(error: unknown): never {
    if (error instanceof HttpException) throw error;
    ResponseBuilder.logger.error(
      error instanceof Error ? error.message : String(error),
      error instanceof Error ? error.stack : undefined,
    );
    const message = publicErrorMessage(error);
    const errorResult: InternalServerErrorResult =
      new InternalServerErrorResult(ErrorCode.GeneralError, message);
    throw new HttpException(
      {
        success: false,
        ...errorResult,
      },
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }

  public static notFound(code: string, description: string): never {
    const errorResult: NotFoundResult = new NotFoundResult(code, description);
    throw new NotFoundException({
      success: false,
      ...errorResult,
    });
  }

  public static ok<T>(result: T, message: string) {
    return {
      success: true,
      message,
      ...result,
    };
  }

  public static badRequest(
    code: string,
    message: string,
    details?: any,
  ): never {
    throw new HttpException(
      {
        success: false,
        code,
        message,
        ...(details && { details }),
      },
      HttpStatus.BAD_REQUEST,
    );
  }

  public static error(code: string, message: string, details?: any): never {
    throw new HttpException(
      {
        success: false,
        code,
        message,
        ...(details && { details }),
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}
