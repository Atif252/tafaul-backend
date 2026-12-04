import type { Request } from 'express';
import {
  publicLeadsRateLimitKey,
  secretMatches,
  trustedClientIp,
} from './site-client-ip';

const SECRET = 'shared-site-secret';

const req = (headers: Record<string, string | string[]>, ip = '76.76.21.21') =>
  ({ headers, ip }) as unknown as Request;

describe('secretMatches', () => {
  it('matches only the exact secret', () => {
    expect(secretMatches(SECRET, SECRET)).toBe(true);
    expect(secretMatches('shared-site-secreT', SECRET)).toBe(false);
    expect(secretMatches('short', SECRET)).toBe(false);
    expect(secretMatches(undefined, SECRET)).toBe(false);
    expect(secretMatches('', SECRET)).toBe(false);
  });

  it('never matches when no secret is configured', () => {
    expect(secretMatches('', '')).toBe(false);
    expect(secretMatches('anything', '')).toBe(false);
  });
});

describe('publicLeadsRateLimitKey', () => {
  it('keys on x-client-ip when the site secret matches', () => {
    const r = req({ 'x-site-secret': SECRET, 'x-client-ip': '203.0.113.7' });
    expect(trustedClientIp(r, SECRET)).toBe('203.0.113.7');
    expect(publicLeadsRateLimitKey(r, SECRET)).toBe('ip:203.0.113.7');
  });

  it('accepts IPv6 and trims spaces', () => {
    const r = req({ 'x-site-secret': SECRET, 'x-client-ip': ' 2001:db8::1 ' });
    expect(publicLeadsRateLimitKey(r, SECRET)).toBe('ip:2001:db8::1');
  });

  it('falls back to the connecting address otherwise', () => {
    const cases: Record<string, string>[] = [
      {}, // no headers
      { 'x-client-ip': '203.0.113.7' }, // no secret
      { 'x-site-secret': 'wrong', 'x-client-ip': '203.0.113.7' },
      { 'x-site-secret': SECRET, 'x-client-ip': 'not-an-ip' },
      { 'x-site-secret': SECRET, 'x-client-ip': '203.0.113.7, 10.0.0.1' },
      { 'x-site-secret': SECRET },
    ];
    for (const headers of cases) {
      expect(publicLeadsRateLimitKey(req(headers), SECRET)).toBe(
        'ip:76.76.21.21',
      );
    }
  });

  it('ignores the headers when the backend has no secret configured', () => {
    const r = req({ 'x-site-secret': '', 'x-client-ip': '203.0.113.7' });
    expect(publicLeadsRateLimitKey(r, '')).toBe('ip:76.76.21.21');
  });

  it('uses the first value of a repeated header', () => {
    const r = req({
      'x-site-secret': [SECRET, 'x'],
      'x-client-ip': ['203.0.113.8', '203.0.113.9'],
    });
    expect(publicLeadsRateLimitKey(r, SECRET)).toBe('ip:203.0.113.8');
  });
});
