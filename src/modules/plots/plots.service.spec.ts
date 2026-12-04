import { PlotStatus } from 'src/common/Enums/plot.enum';
import { UserRole } from 'src/common/Enums/user.enum';
import { AuthUser } from 'src/common/interface/auth-request.interface';
import { buildServices } from 'src/database/testing/services';
import {
  createStaff,
  createTestDatabase,
  flush,
  plotId,
  TestDatabase,
} from 'src/database/testing/test-database';

const P1 = 'imtidad-wali-al-ahd-1';
const RAWABI = 'rawabi-aljumum';

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (e: any) {
    return { status: e.getStatus?.(), ...e.getResponse?.() };
  }
  throw new Error('expected a failure');
}

describe('PlotsService (price and status changes)', () => {
  let tdb: TestDatabase;
  let svc: ReturnType<typeof buildServices>;
  let admin: AuthUser;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-secret';
    tdb = await createTestDatabase({ seed: true });
    svc = buildServices(tdb);
    admin = await createStaff(tdb.models, UserRole.ADMIN, { name: 'Admin' });
  });
  afterAll(() => tdb.close());

  const plot = async (slug: string, no: number) =>
    (await tdb.models.plotModel.findByPk(await plotId(tdb.models, slug, no)))!;
  const blockOf = (no: number) =>
    tdb.models.blockModel.findOne({ where: { projectId: 1, no } });

  it('lists with filters, a plot-number search and an allowlisted sort', async () => {
    const paging = { offset: 0, orderBy: 'no', order: 'ASC' as const };
    const all = await svc.plots.list(P1, {}, paging);
    expect(all.count).toBe(1074);

    const block3 = await svc.plots.list(P1, { block: 3 }, paging);
    expect(block3.rows.every((p) => p.block?.no === 3)).toBe(true);

    const search = await svc.plots.list(P1, { search: '56' }, paging);
    expect(search.rows.map((p) => p.no)).toEqual([56]);
    const nonsense = await svc.plots.list(P1, { search: 'abc' }, paging);
    expect(nonsense.count).toBe(0);

    const ranged = await svc.plots.list(
      P1,
      { status: PlotStatus.AVAILABLE, areaMin: 700, priceMax: 900_000 },
      paging,
    );
    expect(ranged.count).toBeGreaterThan(0);
    for (const p of ranged.rows) {
      expect(Number(p.area)).toBeGreaterThanOrEqual(700);
      expect(Number(p.price)).toBeLessThanOrEqual(900_000_00);
    }

    const ids = [
      await plotId(tdb.models, P1, 57),
      await plotId(tdb.models, P1, 56),
      await plotId(tdb.models, RAWABI, 1), // another project's: not returned
    ];
    const known = await svc.plots.list(P1, { ids }, paging);
    expect(known.rows.map((p) => p.no)).toEqual([56, 57]);

    const byBlock = await svc.plots.list(
      P1,
      {},
      {
        offset: 0,
        limit: 1,
        orderBy: 'block',
        order: 'DESC',
      },
    );
    expect(byBlock.rows[0].block?.no).toBe(69);
  });

  it('changes a price, logs {price:{from,to}} in riyals and calls the site webhook', async () => {
    const id = await plotId(tdb.models, P1, 56);
    const updated = await svc.plots.update(admin, id, { price: 950_000.5 });
    expect(Number(updated.price)).toBe(95_000_050);
    expect(svc.projectsChanged).toHaveBeenCalledWith([P1]);
    await flush();
    const [log] = await tdb.models.activityLogModel.findAll({
      where: { entityType: 'PLOT', entityId: id },
      order: [['id', 'DESC']],
    });
    expect(log.action).toBe('PLOT_PRICE_CHANGED');
    expect(log.changes).toEqual({
      price: { from: 914_592, to: 950_000.5 },
    });
    expect(log.actorName).toBe('Admin');
    expect(log.metadata).toMatchObject({
      projectSlug: P1,
      plotNo: 56,
      label: 'قطعة 56',
    });
  });

  it('refuses removing the price of an available plot in a priced project', async () => {
    const res = await failure(
      svc.plots.update(admin, await plotId(tdb.models, P1, 69), {
        price: null,
      }),
    );
    expect(res).toMatchObject({
      status: 400,
      code: 'PLOT_PRICE_REQUIRED',
      details: { plotNos: [69] },
    });
  });

  it('allows removing a price once the plot is sold, and in an unpriced project', async () => {
    const id = await plotId(tdb.models, P1, 70);
    await svc.plots.update(admin, id, { status: PlotStatus.SOLD });
    await svc.plots.update(admin, id, { price: null });
    expect((await plot(P1, 70)).price).toBeNull();
    // Rawabi is not priced: any price may be set or cleared.
    const r = await plotId(tdb.models, RAWABI, 5);
    await svc.plots.update(admin, r, { price: 300_000 });
    await svc.plots.update(admin, r, { price: null });
    expect((await plot(RAWABI, 5)).price).toBeNull();
  });

  it('refuses making an unpriced plot available in a priced project', async () => {
    // Plot 1 is sold with no price in the site data.
    const res = await failure(
      svc.plots.update(admin, await plotId(tdb.models, P1, 1), {
        status: PlotStatus.AVAILABLE,
      }),
    );
    expect(res).toMatchObject({ status: 400, code: 'PLOT_PRICE_REQUIRED' });
    // With a price in the same request it goes through.
    const ok = await svc.plots.update(admin, await plotId(tdb.models, P1, 1), {
      status: PlotStatus.AVAILABLE,
      price: 800_000,
    });
    expect(ok.status).toBe(PlotStatus.AVAILABLE);
  });

  it('refuses a status change on one plot of a block sold whole', async () => {
    const block = await blockOf(19);
    const [first] = await tdb.models.plotModel.findAll({
      where: { blockId: block!.id },
    });
    const res = await failure(
      svc.plots.update(admin, first.id, { status: PlotStatus.SOLD }),
    );
    expect(res).toMatchObject({ status: 400, code: 'BLOCK_SOLD_WHOLE' });
  });

  it('bulk setStatus on a whole block moves every plot together', async () => {
    const result = await svc.plots.bulk(admin, P1, {
      blockNo: 28,
      action: 'setStatus',
      value: PlotStatus.SOLD,
    });
    expect(result.matched).toBe(18);
    expect(result.changed).toBe(18);
    expect(result.plots.every((p) => p.status === PlotStatus.SOLD)).toBe(true);
  });

  it('bulk setPrice on a selection rounds to the halala', async () => {
    const ids = [
      await plotId(tdb.models, P1, 71),
      await plotId(tdb.models, P1, 72),
    ];
    const result = await svc.plots.bulk(admin, P1, {
      plotIds: ids,
      action: 'setPrice',
      value: 123_456.789,
    });
    expect(result.changed).toBe(2);
    expect(result.plots.map((p) => Number(p.price))).toEqual([
      12_345_679, 12_345_679,
    ]);
  });

  it('bulk adjustPercent moves each plot by the percentage, rounded to the halala', async () => {
    const before = await Promise.all(
      [73, 74].map(async (no) => Number((await plot(P1, no)).price)),
    );
    await svc.plots.bulk(admin, P1, {
      plotIds: [
        await plotId(tdb.models, P1, 73),
        await plotId(tdb.models, P1, 74),
      ],
      action: 'adjustPercent',
      value: -2.5,
    });
    const after = await Promise.all(
      [73, 74].map(async (no) => Number((await plot(P1, no)).price)),
    );
    after.forEach((price, i) => {
      expect(Number.isInteger(price)).toBe(true);
      expect(price).toBe(Math.round((before[i] * 97.5) / 100));
    });
  });

  it('bulk adjustPercent on a whole block also moves the block price', async () => {
    const block = await blockOf(30);
    const before = Number(block!.price);
    await svc.plots.bulk(admin, P1, {
      blockNo: 30,
      action: 'adjustPercent',
      value: 10,
    });
    await block!.reload();
    expect(Number(block!.price)).toBe(Math.round((before * 110) / 100));
    await flush();
    const logs = await tdb.models.activityLogModel.findAll({
      where: { action: 'BLOCK_PRICE_CHANGED', entityId: block!.id },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0].metadata).toMatchObject({ label: 'بلك 30' });
  });

  it('refuses bad bulk requests', async () => {
    expect(
      await failure(
        svc.plots.bulk(admin, P1, {
          blockNo: 3,
          plotIds: [1],
          action: 'setPrice',
          value: 1,
        }),
      ),
    ).toMatchObject({ status: 400 });
    expect(
      await failure(
        svc.plots.bulk(admin, P1, {
          blockNo: 3,
          action: 'adjustPercent',
          value: -100,
        }),
      ),
    ).toMatchObject({ status: 400 });
    expect(
      await failure(
        svc.plots.bulk(admin, P1, {
          blockNo: 3,
          action: 'setStatus',
          value: 'gone',
        }),
      ),
    ).toMatchObject({ status: 400 });
    expect(
      await failure(
        svc.plots.bulk(admin, P1, {
          blockNo: 999,
          action: 'setPrice',
          value: 1,
        }),
      ),
    ).toMatchObject({
      status: 404,
      code: 'BLOCK_NOT_FOUND',
      details: { blockNo: 999 },
    });
    // A Rawabi plot id is not in project 1.
    expect(
      await failure(
        svc.plots.bulk(admin, P1, {
          plotIds: [await plotId(tdb.models, RAWABI, 1)],
          action: 'setPrice',
          value: 1,
        }),
      ),
    ).toMatchObject({ status: 404, code: 'PLOT_NOT_FOUND' });
  });

  it('refuses a direct status change on a plot an open reservation holds', async () => {
    const id = await plotId(tdb.models, P1, 75);
    await svc.sales.reserve(admin, {
      projectSlug: P1,
      plotIds: [id],
      buyerName: 'محمد',
      buyerMobile: '0551234567',
    });
    const res = await failure(
      svc.plots.update(admin, id, { status: PlotStatus.AVAILABLE }),
    );
    expect(res).toMatchObject({
      status: 409,
      code: 'PLOT_IN_OPEN_SALE',
      details: { plotNos: [75], saleIds: [expect.any(Number)] },
    });
    // Its price may still change.
    await svc.plots.update(admin, id, { price: 999_999 });
  });
});
