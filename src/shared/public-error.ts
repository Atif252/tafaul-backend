import { HttpException } from '@nestjs/common';

/** What a caller sees when the real cause is not something they can act on. */
export const GENERIC_ERROR_MESSAGE =
  'Something went wrong. Please try again or contact support.';

/**
 * The text safe to send to a client (or show to staff) for any error.
 *
 * Only an HttpException carries a message written for people: our code throws
 * those on purpose (400/404/409/422...) with a sentence the reader can act on.
 * Everything else, whether a database error, a runtime TypeError, a
 * third-party failure or a plain `Error` used as an internal invariant, is
 * developer text (table names, URLs, ids) and goes to the logs instead. To
 * show a message, throw an HttpException.
 */
export function publicErrorMessage(error: unknown): string {
  if (error instanceof HttpException) {
    const res = error.getResponse();
    if (typeof res === 'string' && res) return res;
    const body = res as { message?: unknown; description?: unknown };
    // ResponseBuilder.notFound puts its text in `description`; its
    // `.message` is only "Not Found Exception".
    const text = body?.message ?? body?.description;
    if (Array.isArray(text)) return text.map(String).join(' ');
    if (typeof text === 'string' && text) return text;
    return error.message || GENERIC_ERROR_MESSAGE;
  }
  return GENERIC_ERROR_MESSAGE;
}
