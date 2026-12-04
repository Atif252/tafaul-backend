import { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import * as fs from 'fs';
import * as http from 'http';
import { AddressInfo } from 'net';
import * as path from 'path';
import * as request from 'supertest';

/**
 * End to end over HTTP against a throwaway SQLite file (data/e2e.sqlite),
 * migrated and seeded fresh, with the real app pipeline (configureApp) and a
 * local listener standing in for the website's revalidate webhook.
 */

const STORAGE = path.join(__dirname, '..', 'data', 'e2e.sqlite');
const P1 = 'imtidad-wali-al-ahd-1';

process.env.NODE_ENV = 'test';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = STORAGE;
process.env.JWT_SECRET = 'e2e-secret';
process.env.REVALIDATE_SECRET = 'e2e-revalidate-secret';
// Low enough to reach in a test; the plain interest-form posts below use 3.
process.env.PUBLIC_LEADS_RATE_LIMIT_MAX = '5';

interface Webhook {
  secret: string | undefined;
  body: { tags: string[] };
}

describe('Tafaul API (e2e)', () => {
  let app: INestApplication;
  let site: http.Server;
  const webhooks: Webhook[] = [];
  let adminToken: string;
  let salesToken: string;
  let salesId: number;

  const api = () => request(app.getHttpServer() as http.Server);
  const asAdmin = (req: request.Test) =>
    req.set('Authorization', `Bearer ${adminToken}`);
  const asSales = (req: request.Test) =>
    req.set('Authorization', `Bearer ${salesToken}`);

  const inventoryPlot = async (no: number) => {
    const res = await api().get(`/public/projects/${P1}/inventory`).expect(200);
    return (res.body.data.plots as any[]).find((p) => p.no === no);
  };
  const plotIdOf = async (no: number) => {
    const res = await asAdmin(
      api()
        .get(`/projects/${P1}/plots`)
        .query({ search: String(no) }),
    ).expect(200);
    return res.body.data.plots[0].id as number;
  };
  const settle = () => new Promise((r) => setTimeout(r, 50));
  const until = async (check: () => boolean) => {
    for (let i = 0; i < 50 && !check(); i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
  };

  beforeAll(async () => {
    // Every refused request below would print AllExceptionsFilter's 4xx
    // banner; those refusals are the point of the tests.
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    // The website's POST /api/revalidate, recorded.
    site = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        webhooks.push({
          secret: req.headers['x-revalidate-secret'] as string | undefined,
          body: JSON.parse(raw),
        });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"revalidated":true}');
      });
    });
    await new Promise<void>((resolve) => site.listen(0, resolve));
    process.env.SITE_REVALIDATE_URL = `http://127.0.0.1:${(site.address() as AddressInfo).port}/api/revalidate`;

    // A fresh database: migrations, the site snapshot, one admin.
    fs.mkdirSync(path.dirname(STORAGE), { recursive: true });
    fs.rmSync(STORAGE, { force: true });
    const { createSequelize } = await import('src/database/connection');
    const { createMigrator } = await import('src/database/migrator/migrator');
    const { initModels } = await import('src/database/models');
    const { seedDatabase } = await import('src/database/seeders/seed');
    const sequelize = createSequelize();
    await createMigrator(sequelize, { log: () => undefined }).umzug.up();
    const models = initModels(sequelize);
    await seedDatabase(models);
    await models.userModel.create({
      name: 'Admin',
      email: 'admin@tafaul.test',
      role: 'admin',
      password: await bcrypt.hash('AdminPass123', 4),
      isActive: true,
      mustChangePassword: false,
    });
    await sequelize.close();

    const { AppModule } = await import('src/app.module');
    const { configureApp } = await import('src/app.setup');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      logger: false,
    });
    configureApp(app as NestExpressApplication);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await new Promise((resolve) => site?.close(resolve));
  });

  it('admin signs in', async () => {
    const res = await api()
      .post('/auth/login')
      .send({ email: 'Admin@Tafaul.test', password: 'AdminPass123' })
      .expect(201);
    expect(res.body).toMatchObject({
      success: true,
      data: { user: { role: 'admin', email: 'admin@tafaul.test' } },
    });
    expect(res.body.data.user).not.toHaveProperty('password');
    adminToken = res.body.data.tokens.accessToken;
  });

  it('refuses a bad password with the error envelope', async () => {
    const res = await api()
      .post('/auth/login')
      .send({ email: 'admin@tafaul.test', password: 'nope' })
      .expect(401);
    expect(res.body).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      statusCode: 401,
      path: '/auth/login',
    });
    expect(res.body.timestamp).toBeDefined();
  });

  it('changes plot 56’s price; the inventory shows it and the site is told', async () => {
    const id = await plotIdOf(56);
    expect((await inventoryPlot(56)).price).toBe(914592);
    const res = await asAdmin(api().patch(`/plots/${id}`))
      .send({ price: 960000.5 })
      .expect(200);
    expect(res.body.data.plot).toMatchObject({ no: 56, price: 960000.5 });
    expect((await inventoryPlot(56)).price).toBe(960000.5);

    await until(() => webhooks.length > 0);
    expect(webhooks[0]).toEqual({
      secret: 'e2e-revalidate-secret',
      body: { tags: [`project:${P1}`] },
    });

    const detail = await asAdmin(api().get(`/plots/${id}`)).expect(200);
    expect(detail.body.data.plot.history[0]).toMatchObject({
      action: 'PLOT_PRICE_CHANGED',
      entityLabel: 'قطعة 56',
      changes: { price: { from: 914592, to: 960000.5 } },
    });
  });

  it('admin creates a sales account; its temporary password works once and must be changed', async () => {
    const created = await asAdmin(api().post('/users'))
      .send({ name: 'سارة', email: 'sara@tafaul.test', role: 'sales' })
      .expect(201);
    salesId = created.body.data.user.id;
    const temporary = created.body.data.temporaryPassword as string;
    expect(temporary).toHaveLength(12);

    const login = await api()
      .post('/auth/login')
      .send({ email: 'sara@tafaul.test', password: temporary })
      .expect(201);
    expect(login.body.data.user.mustChangePassword).toBe(true);
    salesToken = login.body.data.tokens.accessToken;

    await asSales(api().patch('/auth/change-password'))
      .send({ currentPassword: temporary, newPassword: 'SaraPass123' })
      .expect(200);
    const me = await asSales(api().get('/auth/me')).expect(200);
    expect(me.body.data.user).toMatchObject({
      id: salesId,
      role: 'sales',
      mustChangePassword: false,
    });
  });

  it('public lead → assigned to Sales → Sales reserves → reserved on the site → admin cancels → available', async () => {
    const lead = await api()
      .post('/public/leads')
      .send({
        name: 'محمد العتيبي',
        mobile: '٠٥٥١٢٣٤٥٦٧',
        project: P1,
        plot: '57',
        consentText: 'أوافق',
      })
      .expect(201);
    const leadId = lead.body.data.id as number;
    expect(leadId).toBeGreaterThan(0);

    // Not assigned yet: Sales can't see it.
    await asSales(api().get(`/leads/${leadId}`)).expect(403);
    await asAdmin(api().patch(`/leads/${leadId}/assign`))
      .send({ assignedToId: salesId })
      .expect(200);
    const mine = await asSales(api().get('/leads')).expect(200);
    expect(mine.body.data.leads.map((l: any) => l.id)).toEqual([leadId]);
    expect(mine.body.data.leads[0]).toMatchObject({
      mobile: '0551234567',
      project: { slug: P1 },
      assignedTo: { id: salesId },
    });

    const plot57 = await plotIdOf(57);
    const sale = await asSales(api().post('/sales'))
      .send({
        projectSlug: P1,
        plotIds: [plot57],
        leadId,
        buyerName: 'محمد العتيبي',
        buyerMobile: '0551234567',
      })
      .expect(201);
    const saleId = sale.body.data.sale.id as number;
    expect(sale.body.data.sale).toMatchObject({
      status: 'reserved',
      salesperson: { id: salesId },
      agreedPrice: (await inventoryPlot(57)).price,
      plots: [{ no: 57, status: 'reserved' }],
      lead: { id: leadId, status: 'reserved' },
    });
    expect((await inventoryPlot(57)).status).toBe('reserved');

    // Only an admin cancels.
    await asSales(api().patch(`/sales/${saleId}/cancel`))
      .send({ reason: 'x' })
      .expect(403);
    const cancelled = await asAdmin(api().patch(`/sales/${saleId}/cancel`))
      .send({ reason: 'Buyer withdrew' })
      .expect(200);
    expect(cancelled.body.data.sale).toMatchObject({
      status: 'cancelled',
      cancelReason: 'Buyer withdrew',
    });
    expect((await inventoryPlot(57)).status).toBe('available');
  });

  it('Sales gets 403 on staff, the activity log and direct plot changes', async () => {
    for (const res of [
      await asSales(api().get('/users')),
      await asSales(api().get('/activity-logs')),
      await asSales(api().patch(`/plots/${await plotIdOf(65)}`)).send({
        price: 1,
      }),
      await asSales(api().post(`/projects/${P1}/plots/bulk`)).send({
        blockNo: 3,
        action: 'setPrice',
        value: 1,
      }),
      await asSales(api().patch(`/users/${salesId}`)).send({ role: 'admin' }),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
    // ...and the admin can read the log.
    const logs = await asAdmin(
      api().get('/activity-logs').query({ projectSlug: P1, limit: 5 }),
    ).expect(200);
    expect(logs.body.data.activityLogs.length).toBeGreaterThan(0);
    // Every row carries a human label for its record.
    for (const row of logs.body.data.activityLogs as any[]) {
      expect(typeof row.entityLabel).toBe('string');
      expect(row.metadata.label).toBe(row.entityLabel);
    }
    const staff = await asAdmin(
      api()
        .get('/activity-logs')
        .query({ entityType: 'USER', entityId: salesId }),
    ).expect(200);
    expect(staff.body.data.activityLogs[0].entityLabel).toBe('سارة');
  });

  it('refuses reserving part of a block sold whole', async () => {
    const block = await asAdmin(
      api().get(`/projects/${P1}/plots`).query({ block: 19 }),
    ).expect(200);
    const ids = (block.body.data.plots as any[]).map((p) => p.id);
    expect(ids).toHaveLength(12);
    const res = await asSales(api().post('/sales'))
      .send({
        projectSlug: P1,
        plotIds: ids.slice(0, 2),
        buyerName: 'محمد',
        buyerMobile: '0551234567',
      })
      .expect(400);
    const nos = (block.body.data.plots as { no: number }[]).map((p) => p.no);
    expect(res.body).toMatchObject({
      code: 'BLOCK_SOLD_WHOLE',
      statusCode: 400,
      details: { blockNo: 19, plotNos: nos, missingPlotNos: nos.slice(2) },
    });
    const firstNo = (block.body.data.plots as { no: number }[])[0].no;
    expect((await inventoryPlot(firstNo)).status).toBe('available');
  });

  it('rule errors carry details naming the plots and blocks', async () => {
    // Removing the price of an available plot in a priced project.
    const price = await asAdmin(api().patch(`/plots/${await plotIdOf(65)}`))
      .send({ price: null })
      .expect(400);
    expect(price.body).toEqual({
      code: 'PLOT_PRICE_REQUIRED',
      message: expect.any(String),
      errors: [expect.any(String)],
      details: { plotNos: [65] },
      statusCode: 400,
      timestamp: expect.any(String),
      path: expect.any(String),
    });

    // Removing a whole block's price while it is available.
    const blocks = await asAdmin(api().get(`/projects/${P1}/blocks`)).expect(
      200,
    );
    const block21 = (blocks.body.data.blocks as any[]).find((b) => b.no === 21);
    const blockPrice = await asAdmin(api().patch(`/blocks/${block21.id}`))
      .send({ price: null })
      .expect(400);
    expect(blockPrice.body).toMatchObject({
      code: 'BLOCK_PRICE_REQUIRED',
      details: { blockNo: 21 },
    });

    // A sold plot can't be reserved.
    const sold = await asAdmin(api().post('/sales'))
      .send({
        projectSlug: P1,
        plotIds: [await plotIdOf(1)],
        buyerName: 'محمد',
        buyerMobile: '0551234567',
      })
      .expect(409);
    expect(sold.body).toMatchObject({
      code: 'PLOT_NOT_AVAILABLE',
      details: { plotNos: [1] },
    });

    // Errors that name no records carry no details.
    const missing = await api().get('/leads').expect(401);
    expect(missing.body).not.toHaveProperty('details');
  });

  it('needs a token, and refuses a refresh token used as an access token', async () => {
    await api().get('/leads').expect(401);
    const login = await api()
      .post('/auth/login')
      .send({ email: 'sara@tafaul.test', password: 'SaraPass123' })
      .expect(201);
    const { refreshToken } = login.body.data.tokens;
    await api()
      .get('/leads')
      .set('Authorization', `Bearer ${refreshToken}`)
      .expect(401);
    const refreshed = await api()
      .post('/auth/refresh-token')
      .send({ refreshToken })
      .expect(201);
    expect(refreshed.body.data.tokens.refreshToken).not.toBe(refreshToken);
  });

  it('a deactivated user is out at once', async () => {
    const created = await asAdmin(api().post('/users'))
      .send({ name: 'Temp', email: 'temp@tafaul.test', role: 'sales' })
      .expect(201);
    const login = await api()
      .post('/auth/login')
      .send({
        email: 'temp@tafaul.test',
        password: created.body.data.temporaryPassword,
      })
      .expect(201);
    const token = login.body.data.tokens.accessToken;
    await api()
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await asAdmin(
      api().patch(`/users/${created.body.data.user.id}/deactivate`),
    ).expect(200);
    await api()
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });

  it('public endpoints: unknown project, validation, honeypot', async () => {
    const missing = await api()
      .get('/public/projects/nowhere/inventory')
      .expect(404);
    expect(missing.body.code).toBe('PROJECT_NOT_FOUND');
    const invalid = await api()
      .post('/public/leads')
      .send({ name: 'x', mobile: '123', consentText: '' })
      .expect(400);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');
    expect(invalid.body.errors.length).toBeGreaterThan(1);
    const bot = await api()
      .post('/public/leads')
      .send({
        name: 'Bot',
        mobile: '0551234567',
        consentText: 'x',
        website: 'http://spam',
      })
      .expect(201);
    expect(bot.body).toEqual({
      success: true,
      message: expect.any(String),
      data: { id: 0 },
    });
  });

  it('exports leads as CSV with a BOM, and serves projects and the dashboard', async () => {
    const csv = await asAdmin(api().get('/leads/export.csv')).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(csv.text).toContain('محمد العتيبي');

    const projects = await asSales(api().get('/projects')).expect(200);
    expect(projects.body.data.projects).toHaveLength(2);
    const dash = await asSales(api().get('/dashboard')).expect(200);
    expect(dash.body.data.recentActivity).toBeNull();
    expect(dash.body.data.mine.openLeads).toBe(1);
    const adminDash = await asAdmin(api().get('/dashboard')).expect(200);
    expect(adminDash.body.data.recentActivity.length).toBeGreaterThan(0);
    expect(adminDash.body.data.leads.today).toBeGreaterThanOrEqual(1);
  });
  it('anonymises a lead: the person goes from the lead and from its log', async () => {
    const created = await asAdmin(api().post('/leads'))
      .send({
        name: 'نورة الحربي',
        mobile: '0561112233',
        projectSlug: P1,
        plotText: '56',
        broker: 'FAL-9',
        assignedToId: salesId,
        note: 'نورة تفضل الزاوية',
      })
      .expect(201);
    const id = created.body.data.lead.id as number;
    await asSales(api().patch(`/leads/${id}/status`))
      .send({ status: 'contacted' })
      .expect(200);

    const logsFor = () =>
      asAdmin(
        api().get('/activity-logs').query({ entityType: 'LEAD', entityId: id }),
      ).expect(200);
    const before = await logsFor();
    expect(before.body.data.activityLogs[0].entityLabel).toBe('نورة الحربي');

    // Admin only.
    await asSales(api().patch(`/leads/${id}/anonymise`)).expect(403);
    const res = await asAdmin(api().patch(`/leads/${id}/anonymise`)).expect(
      200,
    );
    expect(res.body.data.lead).toMatchObject({
      id,
      name: 'عميل محذوف',
      mobile: null,
      broker: null,
      plotText: null,
      status: 'contacted',
      assignedTo: { id: salesId },
      duplicateMobileCount: 0,
      notes: [],
    });
    expect(typeof res.body.data.lead.anonymisedAt).toBe('string');

    await settle(); // let the LEAD_ANONYMISED row land
    const after = await logsFor();
    const rows = after.body.data.activityLogs as any[];
    expect(rows[0]).toMatchObject({
      action: 'LEAD_ANONYMISED',
      entityLabel: 'عميل محذوف',
    });
    expect(rows.every((r) => r.entityLabel === 'عميل محذوف')).toBe(true);
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain('نورة');
    expect(dump).not.toContain('0561112233');
  });

  it('deletes a lead (admin, soft) and logs it', async () => {
    const created = await asAdmin(api().post('/leads'))
      .send({ name: 'عميل مؤقت', mobile: '0569998877' })
      .expect(201);
    const id = created.body.data.lead.id as number;
    await asSales(api().delete(`/leads/${id}`)).expect(403);
    const res = await asAdmin(api().delete(`/leads/${id}`)).expect(200);
    expect(res.body).toEqual({
      success: true,
      message: 'Lead deleted',
      data: { id },
    });
    const gone = await asAdmin(api().get(`/leads/${id}`)).expect(404);
    expect(gone.body).toMatchObject({
      code: 'LEAD_NOT_FOUND',
      details: { leadId: id },
    });
    await settle();
    const logs = await asAdmin(
      api()
        .get('/activity-logs')
        .query({ action: 'LEAD_DELETED', entityId: id }),
    ).expect(200);
    expect(logs.body.data.activityLogs[0]).toMatchObject({
      entityType: 'LEAD',
      entityLabel: 'عميل مؤقت',
    });
  });

  it('deletes a staff account only when nothing is assigned to it', async () => {
    // Sara has a lead assigned and a sale: refused, with the counts.
    const busy = await asAdmin(api().delete(`/users/${salesId}`)).expect(409);
    expect(busy.body).toMatchObject({
      code: 'USER_HAS_RECORDS',
      details: { leads: expect.any(Number), sales: expect.any(Number) },
    });
    expect(busy.body.details.leads).toBeGreaterThan(0);
    expect(busy.body.details.sales).toBeGreaterThan(0);

    // Not yourself, and not as Sales.
    const me = await asAdmin(api().get('/auth/me')).expect(200);
    const self = await asAdmin(
      api().delete(`/users/${me.body.data.user.id}`),
    ).expect(400);
    expect(self.body.code).toBe('CANNOT_CHANGE_SELF');
    await asSales(api().delete(`/users/${salesId}`)).expect(403);

    // A clean account goes, and its session with it.
    const created = await asAdmin(api().post('/users'))
      .send({ name: 'خالد', email: 'khaled@tafaul.test', role: 'sales' })
      .expect(201);
    const userId = created.body.data.user.id as number;
    const login = await api()
      .post('/auth/login')
      .send({
        email: 'khaled@tafaul.test',
        password: created.body.data.temporaryPassword,
      })
      .expect(201);
    const token = login.body.data.tokens.accessToken;
    const res = await asAdmin(api().delete(`/users/${userId}`)).expect(200);
    expect(res.body.data).toEqual({ id: userId });
    await api()
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
    const list = await asAdmin(api().get('/users')).expect(200);
    expect((list.body.data.users as any[]).map((u) => u.id)).not.toContain(
      userId,
    );

    await settle();
    const logs = await asAdmin(
      api()
        .get('/activity-logs')
        .query({ action: 'USER_DELETED', entityId: userId }),
    ).expect(200);
    expect(logs.body.data.activityLogs[0].entityLabel).toBe('خالد');
  });

  // Last: it uses up the connecting address's interest-form bucket.
  it('keys the interest-form limiter on the visitor address the site vouches for', async () => {
    const secret = 'e2e-revalidate-secret';
    let n = 0;
    const post = (ip: string, siteSecret: string) =>
      api()
        .post('/public/leads')
        .set('x-site-secret', siteSecret)
        .set('x-client-ip', ip)
        .send({
          name: 'زائر',
          mobile: `05000001${String(n++).padStart(2, '0')}`,
          consentText: 'أوافق',
        });

    // Visitor A, forwarded by the site: 5 allowed, the 6th refused.
    for (let i = 0; i < 5; i++) await post('203.0.113.10', secret).expect(201);
    const refused = await post('203.0.113.10', secret).expect(429);
    expect(refused.body).toMatchObject({
      code: 'RATE_LIMITED',
      statusCode: 429,
      path: '/public/leads',
    });

    // Visitor B through the same server has a bucket of their own.
    await post('203.0.113.11', secret).expect(201);

    // A wrong secret: x-client-ip is ignored and the connecting address's
    // bucket fills up instead...
    let status = 0;
    for (let i = 0; i < 10 && status !== 429; i++) {
      status = (await post('203.0.113.12', 'not-the-secret')).status;
    }
    expect(status).toBe(429);
    // ...leaving 203.0.113.12's own bucket untouched.
    await post('203.0.113.12', secret).expect(201);
  });
});
