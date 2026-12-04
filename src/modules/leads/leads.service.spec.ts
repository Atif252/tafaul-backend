import { BadRequestException } from '@nestjs/common';
import { LeadSource, LeadStatus } from 'src/common/Enums/lead.enum';
import { UserRole } from 'src/common/Enums/user.enum';
import { GlobalValidationPipe } from 'src/common/pipes/global-validation.pipe';
import { buildServices } from 'src/database/testing/services';
import {
  createStaff,
  createTestDatabase,
  TestDatabase,
} from 'src/database/testing/test-database';
import { PublicLeadDto } from './dto/public-lead.dto';

const form = (over: Partial<PublicLeadDto> = {}): PublicLeadDto => ({
  name: 'محمد العتيبي',
  mobile: '0551234567',
  consentText: 'أوافق على أن تتواصل معي تفاعل',
  ...over,
});

/** The body as the global pipe hands it to the controller, or its 400. */
async function validate(body: unknown) {
  try {
    return {
      ok: (await new GlobalValidationPipe().transform(body, {
        type: 'body',
        metatype: PublicLeadDto,
      })) as PublicLeadDto,
    };
  } catch (e) {
    return { error: (e as BadRequestException).getResponse() as any };
  }
}

describe('POST /public/leads validation (mirrors the site’s zod schema)', () => {
  it('normalises Arabic-Indic digits, spaces and dashes in the mobile and trims the name', async () => {
    const { ok } = await validate({
      ...form(),
      name: '  سارة  ',
      mobile: '٠٥٥ ١٢٣-٤٥٦٧',
      broker: '',
      project: '',
    });
    expect(ok).toMatchObject({ name: 'سارة', mobile: '0551234567' });
    expect(ok!.broker).toBeUndefined();
  });

  it('refuses what the site refuses', async () => {
    for (const bad of [
      { name: 'م' },
      { name: 'x'.repeat(81) },
      { mobile: '0451234567' },
      { mobile: '055123456' },
      { broker: 'abc def' },
      { broker: 'x'.repeat(21) },
      { plot: 'x'.repeat(61) },
      { consentText: '' },
    ]) {
      const { error } = await validate({ ...form(), ...bad });
      expect(error).toMatchObject({ code: 'VALIDATION_ERROR' });
    }
  });

  it('strips fields the DTO does not declare', async () => {
    const { ok } = await validate({
      ...form(),
      status: 'won',
      assignedToId: 1,
    });
    expect(ok).not.toHaveProperty('status');
    expect(ok).not.toHaveProperty('assignedToId');
  });
});

describe('LeadsService.createFromForm', () => {
  let tdb: TestDatabase;
  let svc: ReturnType<typeof buildServices>;
  const env = { ...process.env };

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-secret';
    process.env.INTEREST_LIMIT_PER_HOUR = '3';
    tdb = await createTestDatabase({ seed: true });
    svc = buildServices(tdb);
  });
  afterAll(async () => {
    process.env = env;
    await tdb.close();
  });

  it('saves a lead, keeping a known project slug and the plot text', async () => {
    const { id } = await svc.leads.createFromForm(
      form({
        project: 'imtidad-wali-al-ahd-1',
        plot: '56',
        mobile: '0500000001',
      }),
    );
    const lead = await tdb.models.leadModel.findByPk(id);
    expect(lead).toMatchObject({
      source: LeadSource.FORM,
      status: LeadStatus.NEW,
      plotText: '56',
      projectId: 1,
      assignedToId: null,
    });
  });

  it('ignores an unknown project slug', async () => {
    const { id } = await svc.leads.createFromForm(
      form({ project: 'not-a-project', mobile: '0500000002' }),
    );
    expect((await tdb.models.leadModel.findByPk(id))!.projectId).toBeNull();
  });

  it('honeypot: answers like a success, saves nothing', async () => {
    const before = await tdb.models.leadModel.count();
    const result = await svc.leads.createFromForm(
      form({ website: 'http://spam.example', mobile: '0500000003' }),
    );
    expect(result).toEqual({ id: 0 });
    expect(await tdb.models.leadModel.count()).toBe(before);
  });

  it('allows INTEREST_LIMIT_PER_HOUR leads per mobile, then 429 RATE_LIMITED', async () => {
    const mobile = '0599999999';
    for (let i = 0; i < 3; i++) {
      await svc.leads.createFromForm(form({ mobile }));
    }
    let error: any;
    try {
      await svc.leads.createFromForm(form({ mobile }));
    } catch (e) {
      error = e;
    }
    expect(error?.getStatus()).toBe(429);
    expect(error?.getResponse()).toMatchObject({ code: 'RATE_LIMITED' });
    // Another number is unaffected.
    await expect(
      svc.leads.createFromForm(form({ mobile: '0588888888' })),
    ).resolves.toHaveProperty('id');
  });

  it('only counts the last hour', async () => {
    const mobile = '0577777777';
    for (let i = 0; i < 3; i++)
      await svc.leads.createFromForm(form({ mobile }));
    // Age the three leads past the window.
    await tdb.models.leadModel.update(
      { createdAt: new Date(Date.now() - 61 * 60 * 1000) },
      { where: { mobile }, silent: true },
    );
    await expect(
      svc.leads.createFromForm(form({ mobile })),
    ).resolves.toHaveProperty('id');
  });

  it('flags duplicate mobiles and scopes Sales to their own leads', async () => {
    const admin = await createStaff(tdb.models, UserRole.ADMIN);
    const sales = await createStaff(tdb.models, UserRole.SALES);
    const { lead } = await svc.leads.createManual(sales, {
      name: 'عميل مكرر',
      mobile: '0599999999',
    });
    expect(lead.assignedToId).toBe(sales.id);

    const paging = { offset: 0, orderBy: 'createdAt', order: 'DESC' as const };
    const mine = await svc.leads.list(sales, {}, paging);
    expect(mine.rows.map((r) => r.lead.id)).toEqual([lead.id]);
    // 3 form leads + this one share the mobile.
    expect(mine.rows[0].sameMobile).toBe(4);

    const all = await svc.leads.list(admin, {}, paging);
    expect(all.count).toBeGreaterThan(mine.count);

    // A Sales user asking for someone else's leads still gets only theirs.
    const asked = await svc.leads.list(
      sales,
      { assignedToId: admin.id },
      paging,
    );
    expect(asked.rows.every((r) => r.lead.assignedToId === sales.id)).toBe(
      true,
    );
  });
});

describe('Removing leads', () => {
  let tdb: TestDatabase;
  let svc: ReturnType<typeof buildServices>;
  const env = { ...process.env };

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-secret';
    process.env.INTEREST_LIMIT_PER_HOUR = '2';
    tdb = await createTestDatabase({ seed: true });
    svc = buildServices(tdb);
  });
  afterAll(async () => {
    process.env = env;
    await tdb.close();
  });

  const flushLogs = () => new Promise((r) => setTimeout(r, 25));
  const paging = { offset: 0, orderBy: 'createdAt', order: 'DESC' as const };

  it('anonymise: personal data goes from the lead, its notes and its log; status and assignment stay', async () => {
    const admin = await createStaff(tdb.models, UserRole.ADMIN);
    const sales = await createStaff(tdb.models, UserRole.SALES);
    const { id } = await svc.leads.createFromForm(
      form({
        name: 'نورة الحربي',
        mobile: '0561112233',
        broker: 'FAL-1',
        plot: '56',
        project: 'imtidad-wali-al-ahd-1',
      }),
    );
    await svc.leads.assign(admin, id, sales.id);
    await svc.leads.setStatus(sales, id, LeadStatus.CONTACTED);
    await svc.leads.addNote(
      sales,
      id,
      'نورة تريد قطعة على زاوية، جوالها 0561112233',
    );
    await flushLogs();

    const { lead } = await svc.leads.anonymise(admin, id);
    expect(lead).toMatchObject({
      name: 'عميل محذوف',
      mobile: '',
      broker: null,
      plotText: null,
      status: LeadStatus.CONTACTED,
      assignedToId: sales.id,
    });
    expect(lead.anonymisedAt).toBeTruthy();
    expect(
      await tdb.models.leadNoteModel.count({ where: { leadId: id } }),
    ).toBe(0);

    await flushLogs();
    const rows = await tdb.models.activityLogModel.findAll({
      where: { entityType: 'LEAD', entityId: id },
    });
    expect(rows.length).toBeGreaterThanOrEqual(5);
    const dump = JSON.stringify(rows.map((r) => r.toJSON()));
    expect(dump).not.toContain('نورة');
    expect(dump).not.toContain('0561112233');
    expect(rows.every((r) => r.metadata?.label === 'عميل محذوف')).toBe(true);
    expect(rows.map((r) => r.action)).toContain('LEAD_ANONYMISED');

    // A second call changes nothing and logs nothing more.
    await svc.leads.anonymise(admin, id);
    await flushLogs();
    expect(
      await tdb.models.activityLogModel.count({
        where: { entityType: 'LEAD', entityId: id },
      }),
    ).toBe(rows.length);
  });

  it('anonymised leads drop out of the per-mobile limit and the duplicate flag', async () => {
    const admin = await createStaff(tdb.models, UserRole.ADMIN);
    const mobile = '0562223344';
    const first = await svc.leads.createFromForm(form({ mobile }));
    await svc.leads.createFromForm(form({ mobile }));
    // Limit is 2: a third is refused...
    await expect(
      svc.leads.createFromForm(form({ mobile })),
    ).rejects.toMatchObject({
      response: { code: 'RATE_LIMITED' },
    });
    // ...until one of the two is anonymised.
    await svc.leads.anonymise(admin, first.id);
    const third = await svc.leads.createFromForm(form({ mobile }));

    const { lead, sameMobile } = await svc.leads.findOne(admin, third.id);
    expect(sameMobile).toBe(2); // the second and the third, not the anonymised one
    const { rows } = await svc.leads.list(
      admin,
      { search: 'عميل محذوف' },
      paging,
    );
    const anonymised = rows.find((r) => r.lead.id === first.id)!;
    expect(anonymised).toBeDefined();
    expect(lead.mobile).toBe(mobile);
  });

  it('delete: soft, gone from reads, still counted against the mobile', async () => {
    const admin = await createStaff(tdb.models, UserRole.ADMIN);
    const mobile = '0563334455';
    const a = await svc.leads.createFromForm(form({ mobile }));
    await svc.leads.createFromForm(form({ mobile }));
    await svc.leads.remove(admin, a.id);

    await expect(svc.leads.findOne(admin, a.id)).rejects.toMatchObject({
      response: { code: 'LEAD_NOT_FOUND', details: { leadId: a.id } },
    });
    const row = await tdb.models.leadModel.findByPk(a.id, { paranoid: false });
    expect(row!.deletedAt).toBeTruthy();
    // Deleting doesn't hand a flooding number its budget back.
    await expect(
      svc.leads.createFromForm(form({ mobile })),
    ).rejects.toMatchObject({
      response: { code: 'RATE_LIMITED' },
    });

    await flushLogs();
    const log = await tdb.models.activityLogModel.findOne({
      where: { action: 'LEAD_DELETED', entityId: a.id },
    });
    expect(log!.metadata).toMatchObject({ label: 'محمد العتيبي' });

    // A deleted lead can still be anonymised.
    const { lead } = await svc.leads.anonymise(admin, a.id);
    expect(lead.name).toBe('عميل محذوف');
  });
});
