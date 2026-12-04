import { PlotStatus } from 'src/common/Enums/plot.enum';
import { buildServices } from 'src/database/testing/services';
import {
  createTestDatabase,
  TestDatabase,
} from 'src/database/testing/test-database';
import { loadSnapshot, PROJECT_ONE, RAWABI, seedDatabase } from './seed';

describe('seed (snapshot of the site’s plan data)', () => {
  let tdb: TestDatabase;
  let svc: ReturnType<typeof buildServices>;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-secret';
    tdb = await createTestDatabase({ seed: true });
    svc = buildServices(tdb);
  });
  afterAll(() => tdb.close());

  const count = (slug: string, status?: PlotStatus) =>
    svc.publicService
      .inventory(slug)
      .then((inv) =>
        status
          ? inv.plots.filter((p) => p.status === status).length
          : inv.plots.length,
      );

  it('project 1: 1074 plots, 677 available (the rest seeded as sold)', async () => {
    expect(await count(PROJECT_ONE.slug)).toBe(1074);
    expect(await count(PROJECT_ONE.slug, PlotStatus.AVAILABLE)).toBe(677);
    expect(await count(PROJECT_ONE.slug, PlotStatus.SOLD)).toBe(397);
  });

  it('Rawabi: 293 plots, 257 available, 36 sold', async () => {
    expect(await count(RAWABI.slug)).toBe(293);
    expect(await count(RAWABI.slug, PlotStatus.AVAILABLE)).toBe(257);
    expect(await count(RAWABI.slug, PlotStatus.SOLD)).toBe(36);
  });

  it('the inventory reproduces the site’s plots.json and blocks.json exactly', async () => {
    const { plots, blocks } = loadSnapshot();
    const inv = await svc.publicService.inventory(PROJECT_ONE.slug);
    expect(inv.project).toEqual(PROJECT_ONE);
    const byNo = new Map(inv.plots.map((p) => [p.no, p]));
    for (const p of plots) {
      expect(byNo.get(p.no)).toEqual({
        no: p.no,
        block: p.block,
        use: p.use,
        sale: p.sale,
        status: p.available ? 'available' : 'sold',
        area: p.area ?? null,
        price: p.basePrice ?? null,
        frontage: p.frontage ?? null,
      });
    }
    const blockByNo = new Map(inv.blocks.map((b) => [b.no, b]));
    for (const b of blocks) {
      expect(blockByNo.get(b.block)).toEqual({
        no: b.block,
        wholeSale: b.wholeSale,
        price: b.value,
      });
    }
    // Every block a plot mentions exists, including those blocks.json omits.
    expect(new Set(inv.blocks.map((b) => b.no))).toEqual(
      new Set(plots.map((p) => p.block)),
    );
  });

  it('Rawabi keeps areas and side lengths, with no prices', async () => {
    const { rawabiLots } = loadSnapshot();
    const inv = await svc.publicService.inventory(RAWABI.slug);
    expect(inv.project).toEqual(RAWABI);
    expect(inv.plots.every((p) => p.price === null)).toBe(true);
    const lot = rawabiLots[0];
    const row = await tdb.models.plotModel.findOne({
      where: { projectId: 2, no: lot.no },
    });
    expect(Number(row!.area)).toBe(lot.area);
    expect(row!.sides).toEqual(lot.sides);
  });

  it('runs only on an empty database', async () => {
    const result = await seedDatabase(tdb.models);
    expect(result.skipped).toBe(true);
    expect(await tdb.models.plotModel.count()).toBe(1074 + 293);
  });
});
