import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
  ValidationPipe,
} from '@nestjs/common';
import { ValidationError } from 'class-validator';
import { ErrorCode } from 'src/shared/error-codes';
import { validationMessages } from './validation-messages';

/**
 * A rejected request body comes back as one readable message (every failed
 * rule, in plain words) instead of class-validator's array of property-named
 * defaults. `errors` keeps the separate lines for a client that lists them.
 */
const exceptionFactory = (errors: ValidationError[]) => {
  const lines = validationMessages(errors);
  return new BadRequestException({
    code: ErrorCode.ValidationError,
    message: lines.join(' ') || 'Some of the details sent are not valid.',
    errors: lines,
  });
};

/**
 * Global validation that applies strict whitelisting to request BODIES only.
 *
 * - Bodies: `whitelist: true` strips any property not declared on the DTO,
 *   which neutralizes mass-assignment (clients can't smuggle extra columns
 *   like `role`, `status`, `isActive` into create/update payloads).
 * - Query / param: transform-only, so list parameters a DTO doesn't declare
 *   don't 400. Sort columns are still allowlisted per DTO.
 *
 * `forbidNonWhitelisted` is intentionally NOT set on bodies: stripping already
 * closes the security hole, while forbidding would 400 on benign extra fields.
 */
@Injectable()
export class GlobalValidationPipe implements PipeTransform {
  private readonly bodyPipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    exceptionFactory,
  });

  private readonly defaultPipe = new ValidationPipe({
    transform: true,
    exceptionFactory,
  });

  transform(value: unknown, metadata: ArgumentMetadata) {
    const pipe = metadata.type === 'body' ? this.bodyPipe : this.defaultPipe;
    return pipe.transform(value, metadata);
  }
}
