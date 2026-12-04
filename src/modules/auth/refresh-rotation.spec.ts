import {
  decideRefresh,
  durationToMs,
  ROTATION_GRACE_MS,
} from './refresh-rotation';

const now = new Date('2026-12-03T10:00:00Z');
const session = {
  refreshJti: 'jti-2',
  previousRefreshJti: 'jti-1',
  refreshRotatedAt: new Date(now.getTime() - 10_000),
};

describe('decideRefresh', () => {
  it('R2: the current token rotates', () => {
    expect(decideRefresh('jti-2', session, now)).toBe('rotate');
  });

  it('R3: the previous token within the grace window is re-issued, not rotated', () => {
    expect(decideRefresh('jti-1', session, now)).toBe('reissue');
  });

  it('R4: the previous token after the grace window is reuse', () => {
    const later = new Date(
      session.refreshRotatedAt.getTime() + ROTATION_GRACE_MS + 1,
    );
    expect(decideRefresh('jti-1', session, later)).toBe('reuse');
  });

  it('R4: an unknown or missing jti is reuse', () => {
    expect(decideRefresh('jti-0', session, now)).toBe('reuse');
    expect(decideRefresh(undefined, session, now)).toBe('reuse');
  });
});

describe('durationToMs', () => {
  it('reads jsonwebtoken-style lifetimes', () => {
    expect(durationToMs('30d')).toBe(30 * 86_400_000);
    expect(durationToMs('1h')).toBe(3_600_000);
    expect(durationToMs('45m')).toBe(2_700_000);
    expect(durationToMs('86400s')).toBe(86_400_000);
    expect(durationToMs(60)).toBe(60_000);
    expect(durationToMs('soon')).toBeNull();
  });
});
