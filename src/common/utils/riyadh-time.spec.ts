import {
  riyadhDateBounds,
  riyadhDayStart,
  riyadhWeekStart,
} from './riyadh-time';

describe('Riyadh time (UTC+3)', () => {
  it('a lead at 01:00 Riyadh belongs to that Riyadh day, not the UTC one', () => {
    // 2026-12-02T22:00Z is 2026-12-03 01:00 in Riyadh.
    expect(riyadhDayStart(new Date('2026-12-02T22:00:00Z')).toISOString()).toBe(
      '2026-12-02T21:00:00.000Z',
    );
  });

  it('the week starts on Sunday', () => {
    // Thursday 2026-12-03 15:00 Riyadh -> Sunday 2026-11-29 00:00 Riyadh.
    expect(
      riyadhWeekStart(new Date('2026-12-03T12:00:00Z')).toISOString(),
    ).toBe('2026-11-28T21:00:00.000Z');
    // On Sunday itself it is that same morning.
    expect(
      riyadhWeekStart(new Date('2026-11-29T06:00:00Z')).toISOString(),
    ).toBe('2026-11-28T21:00:00.000Z');
  });

  it('a bare date filter covers the whole Riyadh day', () => {
    const { start, end } = riyadhDateBounds('2026-12-03');
    expect(start.toISOString()).toBe('2026-12-02T21:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-03T20:59:59.999Z');
  });
});
