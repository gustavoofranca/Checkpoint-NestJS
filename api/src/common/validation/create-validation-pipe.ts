import { type ArgumentMetadata, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { hasNul } from '../text/has-nul';
import { type FieldError, RequestValidationException } from './request-validation.exception';

// Every body, query string and path parameter goes through here, so this is where NUL is refused.
// Only top-level values are checked: request DTOs are flat and reject anything nested.
class RequestValidationPipe extends ValidationPipe {
  override async transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    const values: [string, unknown][] =
      typeof value === 'object' && value !== null
        ? Object.entries(value)
        : [[metadata.data ?? metadata.type, value]];
    const errors = values
      .filter(([, item]) => hasNul(item))
      .map(([field]) => ({ field, message: `${field} must not contain the NUL character` }));
    if (errors.length > 0) {
      throw new RequestValidationException(errors);
    }
    return super.transform(value, metadata);
  }
}

export function createValidationPipe(): ValidationPipe {
  return new RequestValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => new RequestValidationException(flattenValidationErrors(errors)),
  });
}

export function flattenValidationErrors(errors: ValidationError[], parentPath = ''): FieldError[] {
  return errors.flatMap((error) => {
    const field = parentPath === '' ? error.property : `${parentPath}.${error.property}`;
    const own = Object.values(error.constraints ?? {}).map((message) => ({ field, message }));
    return [...own, ...flattenValidationErrors(error.children ?? [], field)];
  });
}
