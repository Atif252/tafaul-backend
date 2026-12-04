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
