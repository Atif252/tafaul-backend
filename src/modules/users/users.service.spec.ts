import { LeadSource } from 'src/common/Enums/lead.enum';
import { UserRole } from 'src/common/Enums/user.enum';
import { buildServices } from 'src/database/testing/services';
import {
  createStaff,
  createTestDatabase,
  flush,
  TestDatabase,
} from 'src/database/testing/test-database';
import { ActivityLogRepository } from '../activity-log/activity-log.repository';
import { ActivityLogService } from '../activity-log/activity-log.service';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (e: any) {
    return { status: e.getStatus?.(), ...e.getResponse?.() };
  }
  throw new Error('expected a failure');
}

describe('UsersService.remove', () => {
  let tdb: TestDatabase;
  let users: UsersService;
  let svc: ReturnType<typeof buildServices>;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-secret';
    tdb = await createTestDatabase({ seed: true });
    svc = buildServices(tdb);
    users = new UsersService(
      new UsersRepository(tdb.db),
      new ActivityLogService(new ActivityLogRepository(tdb.db)),
    );
  });
  afterAll(() => tdb.close());

  it('refuses an account that still has leads or sales (409 USER_HAS_RECORDS)', async () => {
    const admin = await createStaff(tdb.models, UserRole.ADMIN);
    const sales = await createStaff(tdb.models, UserRole.SALES);
    for (const mobile of ['0571111111', '0572222222']) {
      await tdb.models.leadModel.create({
        name: 'عميل',
        mobile,
        source: LeadSource.MANUAL,
        assignedToId: sales.id,
      });
    }
    await svc.sales.reserve(admin, {
      projectSlug: 'imtidad-wali-al-ahd-1',
      plotIds: [
        (await tdb.models.plotModel.findOne({
          where: { projectId: 1, no: 56 },
        }))!.id,
      ],
      buyerName: 'محمد',
      buyerMobile: '0551234567',
      salespersonId: sales.id,
    });
    expect(await failure(users.remove(admin, sales.id))).toEqual({
      status: 409,
      code: 'USER_HAS_RECORDS',
      message: expect.any(String),
      details: { leads: 2, sales: 1 },
    });
  });

  it('an admin can’t delete themselves', async () => {
    const admin = await createStaff(tdb.models, UserRole.ADMIN);
    expect(await failure(users.remove(admin, admin.id))).toMatchObject({
      status: 400,
      code: 'CANNOT_CHANGE_SELF',
    });
  });

  it('soft-deletes an account with nothing to its name, ends its sessions and logs it', async () => {
    const admin = await createStaff(tdb.models, UserRole.ADMIN);
    const leaver = await createStaff(tdb.models, UserRole.SALES, {
      name: 'خالد',
    });
    await tdb.models.userSessionModel.create({
      id: '00000000-0000-4000-8000-000000000001',
      userId: leaver.id,
      lastSeenAt: new Date(),
    });

    await users.remove(admin, leaver.id);

    expect(await tdb.models.userModel.findByPk(leaver.id)).toBeNull();
    const row = await tdb.models.userModel.findByPk(leaver.id, {
      paranoid: false,
    });
    expect(row!.deletedAt).toBeTruthy();
    const session = await tdb.models.userSessionModel.findByPk(
      '00000000-0000-4000-8000-000000000001',
    );
    expect(session!.revokedAt).toBeTruthy();
    await flush();
    const log = await tdb.models.activityLogModel.findOne({
      where: { action: 'USER_DELETED', entityId: leaver.id },
    });
    expect(log!.metadata).toMatchObject({ label: 'خالد' });

    expect(await failure(users.remove(admin, leaver.id))).toMatchObject({
      status: 404,
      code: 'USER_NOT_FOUND',
      details: { userId: leaver.id },
    });
  });
});
