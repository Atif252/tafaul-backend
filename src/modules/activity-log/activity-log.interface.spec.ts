import { ActivityLogResponseEntity } from './activity-log.interface';

const row = (metadata: unknown) => ({
  id: 1,
  actorId: 2,
  actorRole: 'admin',
  actorName: 'Admin',
  action: 'PLOT_PRICE_CHANGED',
  entityType: 'PLOT',
  entityId: 56,
  projectId: 1,
  description: 'x',
  changes: null,
  metadata,
  createdAt: new Date(),
});

describe('ActivityLogResponseEntity.entityLabel', () => {
  it('is metadata.label', () => {
    expect(
      new ActivityLogResponseEntity(row({ label: 'قطعة 56' })).entityLabel,
    ).toBe('قطعة 56');
  });

  it('reads JSON stored as text', () => {
    expect(
      new ActivityLogResponseEntity(row('{"label":"بلك 19"}')).entityLabel,
    ).toBe('بلك 19');
  });

  it('is null on rows written before labels existed', () => {
    expect(new ActivityLogResponseEntity(row(null)).entityLabel).toBeNull();
    expect(
      new ActivityLogResponseEntity(row({ projectSlug: 'x' })).entityLabel,
    ).toBeNull();
  });
});
