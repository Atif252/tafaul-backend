/**
 * Mirrors the public site's interest form (tafaul-real-estate
 * src/modules/Interest/interest.validation.ts), so a number the form accepts
 * is accepted here and stored the same way.
 */

/** Saudi mobile, after normalising: 05 followed by eight digits. */
export const SAUDI_MOBILE_PATTERN = /^05\d{8}$/;

/** A broker (FAL) licence number as the site allows it. */
export const BROKER_PATTERN = /^[A-Za-z0-9-]*$/;

/** Arabic-Indic and Persian digits typed on phones become 0–9. Spaces and dashes are dropped. */
export function normaliseDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[\s-]/g, '');
}

/** class-transformer helpers for DTOs. */
export const trimValue = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const mobileValue = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? normaliseDigits(value) : value;

/** An optional text field: trimmed, and empty means not given. */
export const optionalText = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

const BOM = '﻿';

/**
 * A cell safe for Excel and Google Sheets: quoted when it needs to be, and a
 * value starting with = + - @ (or a tab/CR) prefixed with ' so a spreadsheet
 * never runs it as a formula. A name typed into the public form is untrusted.
 */
export type CsvValue = string | number | boolean | Date | null | undefined;

export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * CSV with a UTF-8 byte-order mark, so Excel opens Arabic text correctly
 * instead of guessing a Windows code page.
 */
export function toCsv(header: string[], rows: CsvValue[][]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(','));
  return BOM + lines.join('\r\n') + '\r\n';
}
