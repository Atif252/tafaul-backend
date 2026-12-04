import { csvCell, normaliseDigits, toCsv } from './leads.helper';

describe('normaliseDigits (same as the site)', () => {
  it('turns Arabic-Indic and Persian digits into 0-9 and drops spaces and dashes', () => {
    expect(normaliseDigits('٠٥٥ ١٢٣-٤٥٦٧')).toBe('0551234567');
    expect(normaliseDigits('۰۵۵۱۲۳۴۵۶۷')).toBe('0551234567');
    expect(normaliseDigits('055-123 4567')).toBe('0551234567');
  });
});

describe('CSV', () => {
  it('starts with a UTF-8 BOM so Excel reads Arabic', () => {
    const csv = toCsv(['name'], [['محمد']]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toBe('﻿name\r\nمحمد\r\n');
  });

  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
  });

  it('defuses spreadsheet formulas from untrusted input', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('0551234567')).toBe('0551234567');
  });

  it('writes dates as ISO and empties for null', () => {
    expect(csvCell(new Date('2026-12-01T10:00:00Z'))).toBe(
      '2026-12-01T10:00:00.000Z',
    );
    expect(csvCell(null)).toBe('');
  });
});
