import { PlotStatus } from 'src/common/Enums/plot.enum';
import { LeadStatus } from 'src/common/Enums/lead.enum';
import { SaleStatus } from 'src/common/Enums/sale.enum';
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
const buyer = { buyerName: 'محمد العتيبي', buyerMobile: '0551234567' };

/** The thrown error's response body. */
async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (e: any) {
    return { status: e.getStatus?.(), ...e.getResponse?.() };
  }
  throw new Error('expected a failure');
}

describe('SalesService (reservation rules on the seeded project)', () => {
  let tdb: TestDatabase;
  let svc: ReturnType<typeof buildServices>;
  let admin: AuthUser;
  let sara: AuthUser;
  let omar: AuthUser;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-secret';
    tdb = await createTestDatabase({ seed: true });
    svc = buildServices(tdb);
    admin = await createStaff(tdb.models, UserRole.ADMIN);
    sara = await createStaff(tdb.models, UserRole.SALES);
    omar = await createStaff(tdb.models, UserRole.SALES);
  });
  afterAll(() => tdb.close());

  const statusOf = async (no: number) =>
    (await tdb.models.plotModel.findByPk(await plotId(tdb.models, P1, no)))!
      .status;

  async function leadFor(owner: AuthUser) {
    const { lead } = await svc.leads.createManual(admin, {
      name: 'عميل',
      mobile: '0551112222',
      assignedToId: owner.id,
    });
    return lead;
  }

  it('reserves an available plot: plot reserved, lead reserved, listed price agreed', async () => {
    const lead = await leadFor(sara);
    const sale = await svc.sales.reserve(sara, {
      projectSlug: P1,
      plotIds: [await plotId(tdb.models, P1, 56)],
      leadId: lead.id,
      ...buyer,
    });
    expect(sale.status).toBe(SaleStatus.RESERVED);
    expect(sale.salespersonId).toBe(sara.id);
    expect(Number(sale.agreedPrice)).toBe(914_592_00);
    expect(await statusOf(56)).toBe(PlotStatus.RESERVED);
    const after = await tdb.models.leadModel.findByPk(lead.id);
    expect(after!.status).toBe(LeadStatus.RESERVED);
    expect(svc.projectsChanged).toHaveBeenCalledWith([P1]);

    await flush();
    const logs = await tdb.models.activityLogModel.findAll({
      where: { entityType: 'PLOT', entityId: await plotId(tdb.models, P1, 56) },
    });
    expect(logs.map((l) => l.action)).toContain('PLOT_STATUS_CHANGED');
    expect(logs.every((l) => l.metadata?.label === 'قطعة 56')).toBe(true);
    const saleLog = await tdb.models.activityLogModel.findOne({
      where: { entityType: 'SALE', entityId: sale.id },
    });
    expect(saleLog!.metadata).toMatchObject({ label: buyer.buyerName });
    const leadLog = await tdb.models.activityLogModel.findOne({
      where: {
        entityType: 'LEAD',
        entityId: lead.id,
        action: 'LEAD_STATUS_CHANGED',
      },
    });
    expect(leadLog!.metadata).toMatchObject({ label: lead.name });
  });

  it('refuses a plot that is not available (409 PLOT_NOT_AVAILABLE)', async () => {
    // Plot 1 is unavailable in the site data, seeded as sold.
    const res = await failure(
      svc.sales.reserve(admin, {
        projectSlug: P1,
        plotIds: [await plotId(tdb.models, P1, 1)],
        ...buyer,
      }),
    );
    expect(res).toMatchObject({
      status: 409,
      code: 'PLOT_NOT_AVAILABLE',
      details: { plotNos: [1] },
    });
  });

  it('refuses the same plot twice (the second reservation loses)', async () => {
    const id = await plotId(tdb.models, P1, 57);
    await svc.sales.reserve(admin, {
      projectSlug: P1,
      plotIds: [id],
      ...buyer,
    });
    const res = await failure(
      svc.sales.reserve(admin, { projectSlug: P1, plotIds: [id], ...buyer }),
    );
    expect(res).toMatchObject({ status: 409, code: 'PLOT_NOT_AVAILABLE' });
  });

  it('refuses part of a block sold whole (400 BLOCK_SOLD_WHOLE) and leaves it untouched', async () => {
    const block = await tdb.models.blockModel.findOne({
      where: { no: 19, projectId: 1 },
    });
    const members = await tdb.models.plotModel.findAll({
      where: { blockId: block!.id },
      order: [['no', 'ASC']],
    });
    expect(members).toHaveLength(12);
    const res = await failure(
      svc.sales.reserve(admin, {
        projectSlug: P1,
        plotIds: members.slice(0, 5).map((p) => p.id),
        ...buyer,
      }),
    );
    expect(res).toMatchObject({ status: 400, code: 'BLOCK_SOLD_WHOLE' });
    expect(res.details).toEqual({
      blockNo: 19,
      plotNos: members.map((p) => p.no),
      missingPlotNos: members.slice(5).map((p) => p.no),
    });
    const still = await tdb.models.plotModel.count({
      where: { blockId: block!.id, status: PlotStatus.AVAILABLE },
    });
    expect(still).toBe(12);
  });

  it('reserves a whole block at the block price', async () => {
    const block = await tdb.models.blockModel.findOne({
      where: { no: 21, projectId: 1 },
    });
    const members = await tdb.models.plotModel.findAll({
      where: { blockId: block!.id },
    });
    const sale = await svc.sales.reserve(admin, {
      projectSlug: P1,
      plotIds: members.map((p) => p.id),
      ...buyer,
    });
    expect(Number(sale.agreedPrice)).toBe(5_344_736_00);
    expect(
      await tdb.models.plotModel.count({
        where: { blockId: block!.id, status: PlotStatus.RESERVED },
      }),
    ).toBe(members.length);
  });

  it('refuses plots from another project', async () => {
    const rawabiPlot = await plotId(tdb.models, 'rawabi-aljumum', 1);
    const res = await failure(
      svc.sales.reserve(admin, {
        projectSlug: P1,
        plotIds: [rawabiPlot],
        ...buyer,
      }),
    );
    expect(res).toMatchObject({ status: 400, code: 'PLOT_PROJECT_MISMATCH' });
  });

  it('Sales cannot reserve for a lead that is not theirs, or as someone else', async () => {
    const omarsLead = await leadFor(omar);
    const id = await plotId(tdb.models, P1, 65);
    expect(
      await failure(
        svc.sales.reserve(sara, {
          projectSlug: P1,
          plotIds: [id],
          leadId: omarsLead.id,
          ...buyer,
        }),
      ),
    ).toMatchObject({ status: 403 });
    expect(
      await failure(
        svc.sales.reserve(sara, {
          projectSlug: P1,
          plotIds: [id],
          salespersonId: omar.id,
          ...buyer,
        }),
      ),
    ).toMatchObject({ status: 403 });
    expect(await statusOf(65)).toBe(PlotStatus.AVAILABLE);
  });

  it('complete: reserved -> completed, plots sold, lead won; then final', async () => {
    const lead = await leadFor(sara);
    const reserved = await svc.sales.reserve(sara, {
      projectSlug: P1,
      plotIds: [await plotId(tdb.models, P1, 66)],
      leadId: lead.id,
      ...buyer,
    });
    const done = await svc.sales.complete(sara, reserved.id);
    expect(done.status).toBe(SaleStatus.COMPLETED);
    expect(done.completedAt).toBeTruthy();
    expect(await statusOf(66)).toBe(PlotStatus.SOLD);
    expect((await tdb.models.leadModel.findByPk(lead.id))!.status).toBe(
      LeadStatus.WON,
    );
    expect(await failure(svc.sales.complete(sara, reserved.id))).toMatchObject({
      status: 409,
      code: 'INVALID_STATUS_TRANSITION',
      details: { saleId: reserved.id, status: 'completed' },
    });
    expect(
      await failure(svc.sales.cancel(admin, reserved.id, 'too late')),
    ).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });
  });

  it('Sales cannot complete someone else’s sale', async () => {
    const sale = await svc.sales.reserve(omar, {
      projectSlug: P1,
      plotIds: [await plotId(tdb.models, P1, 67)],
      ...buyer,
    });
    expect(await failure(svc.sales.complete(sara, sale.id))).toMatchObject({
      status: 403,
    });
  });

  it('cancel: reserved -> cancelled, plots available again, lead back to contacted', async () => {
    const lead = await leadFor(sara);
    const sale = await svc.sales.reserve(sara, {
      projectSlug: P1,
      plotIds: [await plotId(tdb.models, P1, 68)],
      leadId: lead.id,
      ...buyer,
    });
    const cancelled = await svc.sales.cancel(admin, sale.id, 'Buyer withdrew');
    expect(cancelled.status).toBe(SaleStatus.CANCELLED);
    expect(cancelled.cancelReason).toBe('Buyer withdrew');
    expect(await statusOf(68)).toBe(PlotStatus.AVAILABLE);
    expect((await tdb.models.leadModel.findByPk(lead.id))!.status).toBe(
      LeadStatus.CONTACTED,
    );
  });

  it('a cancelled whole block comes back available as a whole', async () => {
    const block = await tdb.models.blockModel.findOne({
      where: { no: 22, projectId: 1 },
    });
    const members = await tdb.models.plotModel.findAll({
      where: { blockId: block!.id },
    });
    const sale = await svc.sales.reserve(admin, {
      projectSlug: P1,
      plotIds: members.map((p) => p.id),
      ...buyer,
    });
    await svc.sales.cancel(admin, sale.id, 'changed mind');
    expect(
      await tdb.models.plotModel.count({
        where: { blockId: block!.id, status: PlotStatus.AVAILABLE },
      }),
    ).toBe(members.length);
  });

  it('filters by lead, and Sales still see only their own sales of it', async () => {
    const lead = await leadFor(sara);
    const mine = await svc.sales.reserve(sara, {
      projectSlug: P1,
      plotIds: [await plotId(tdb.models, P1, 69)],
      leadId: lead.id,
      ...buyer,
    });
    // An admin records a second sale for the same lead under Omar.
    const omars = await svc.sales.reserve(admin, {
      projectSlug: P1,
      plotIds: [await plotId(tdb.models, P1, 70)],
      leadId: lead.id,
      salespersonId: omar.id,
      ...buyer,
    });
    const paging = { offset: 0, orderBy: 'reservedAt', order: 'ASC' as const };
    const forAdmin = await svc.sales.list(admin, { leadId: lead.id }, paging);
    expect(forAdmin.rows.map((s) => s.id)).toEqual([mine.id, omars.id]);
    const forSara = await svc.sales.list(sara, { leadId: lead.id }, paging);
    expect(forSara.rows.map((s) => s.id)).toEqual([mine.id]);
    const forOmar = await svc.sales.list(omar, { leadId: lead.id }, paging);
    expect(forOmar.rows.map((s) => s.id)).toEqual([omars.id]);
  });

  it('Sales only list their own sales', async () => {
    const { rows } = await svc.sales.list(
      sara,
      {},
      {
        offset: 0,
        orderBy: 'reservedAt',
        order: 'DESC',
      },
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((s) => s.salespersonId === sara.id)).toBe(true);
  });
});
