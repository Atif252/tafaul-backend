import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from 'src/common/Enums/user.enum';
import { ConfigurationService } from 'src/configuration/configuration.service';
import {
  createStaff,
  createTestDatabase,
  TestDatabase,
} from 'src/database/testing/test-database';
import { ActivityLogRepository } from '../activity-log/activity-log.repository';
import { ActivityLogService } from '../activity-log/activity-log.service';
import { JwtPayload } from './auth.interface';
import { AuthService, RefreshTokenReusedException } from './auth.service';
import { ROTATION_GRACE_MS } from './refresh-rotation';
import { isUsableAsAccessToken, isUsableAsRefreshToken } from './token-type';

describe('AuthService', () => {
  let tdb: TestDatabase;
  let auth: AuthService;
  let jwt: JwtService;
  const env = { ...process.env };

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-secret';
    delete process.env.REFRESH_REUSE_ENFORCE;
    tdb = await createTestDatabase();
    jwt = new JwtService({ secret: 'test-secret' });
    auth = new AuthService(
      jwt,
      new ConfigurationService(),
      tdb.db,
      new ActivityLogService(new ActivityLogRepository(tdb.db)),
    );
  });
  afterAll(async () => {
    process.env = env;
    await tdb.close();
  });

  async function signIn() {
    const staff = await createStaff(tdb.models, UserRole.SALES, {
      password: 'Password123',
    });
    const user = await auth.validateUser(
      staff.email.toUpperCase(),
      'Password123',
    );
    const tokens = await auth.createSessionAndSignTokens({
      id: user.id,
      email: user.email,
      role: user.role,
    });
    const claims = jwt.decode<JwtPayload>(tokens.refreshToken);
    return {
      payload: {
        id: user.id,
        email: user.email,
        role: user.role,
        sid: claims.sid,
      },
      tokens,
      claims,
    };
  }

  const jtiOf = (token: string) => jwt.decode<JwtPayload>(token).jti!;

  it('signs an access and a refresh token that cannot stand in for each other', async () => {
    const { tokens } = await signIn();
    const access = jwt.decode<JwtPayload>(tokens.accessToken);
    const refresh = jwt.decode<JwtPayload>(tokens.refreshToken);
    expect(access.typ).toBe('access');
    expect(refresh.typ).toBe('refresh');
    expect(access.sid).toBe(refresh.sid);
    expect(isUsableAsAccessToken(refresh.typ)).toBe(false);
    expect(isUsableAsRefreshToken(access.typ)).toBe(false);
  });

  it('refuses a wrong password and an unknown email the same way', async () => {
    const staff = await createStaff(tdb.models, UserRole.SALES);
    for (const [email, password] of [
      [staff.email, 'wrong-password'],
      ['nobody@tafaul.test', 'Password123'],
    ]) {
      await expect(auth.validateUser(email, password)).rejects.toMatchObject({
        response: { code: 'INVALID_CREDENTIALS' },
      });
    }
  });

  it('refuses a deactivated account', async () => {
    const staff = await createStaff(tdb.models, UserRole.SALES);
    await tdb.models.userModel.update(
      { isActive: false },
      { where: { id: staff.id } },
    );
    await expect(
      auth.validateUser(staff.email, 'Password123'),
    ).rejects.toMatchObject({
      response: { code: 'ACCOUNT_INACTIVE' },
    });
  });

  it('rotates: each refresh issues a new refresh token', async () => {
    const { payload, tokens } = await signIn();
    const next = await auth.refresh(payload, jtiOf(tokens.refreshToken));
    expect(jtiOf(next.refreshToken)).not.toBe(jtiOf(tokens.refreshToken));
    const session = await tdb.models.userSessionModel.findByPk(payload.sid);
    expect(session!.refreshJti).toBe(jtiOf(next.refreshToken));
    expect(session!.previousRefreshJti).toBe(jtiOf(tokens.refreshToken));
  });

  it('two refreshes racing with the same token both succeed within the grace window', async () => {
    const { payload, tokens } = await signIn();
    const first = await auth.refresh(payload, jtiOf(tokens.refreshToken));
    const second = await auth.refresh(payload, jtiOf(tokens.refreshToken));
    expect(jtiOf(second.refreshToken)).toBe(jtiOf(first.refreshToken));
  });

  it('reuse of a rotated-away token ends the session (stolen-token detection)', async () => {
    const { payload, tokens } = await signIn();
    const r1 = jtiOf(tokens.refreshToken);
    const next = await auth.refresh(payload, r1);
    // Push the rotation outside the grace window.
    await tdb.models.userSessionModel.update(
      { refreshRotatedAt: new Date(Date.now() - ROTATION_GRACE_MS - 1000) },
      { where: { id: payload.sid } },
    );

    await expect(auth.refresh(payload, r1)).rejects.toBeInstanceOf(
      RefreshTokenReusedException,
    );
    const session = await tdb.models.userSessionModel.findByPk(payload.sid);
    expect(session!.revokedAt).not.toBeNull();
    // The legitimate holder's newer token is dead too: the session is over.
    await expect(
      auth.refresh(payload, jtiOf(next.refreshToken)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('logout ends the session', async () => {
    const { payload, tokens } = await signIn();
    expect(await auth.logout(payload.sid)).toBe(true);
    expect(await auth.logout(payload.sid)).toBe(false);
    await expect(
      auth.refresh(payload, jtiOf(tokens.refreshToken)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('change-password needs the current password, a new one, and ends other sessions', async () => {
    const staff = await createStaff(tdb.models, UserRole.SALES, {
      password: 'Password123',
    });
    const a = await auth.createSessionAndSignTokens(staff);
    const b = await auth.createSessionAndSignTokens(staff);
    const sidA = jwt.decode<JwtPayload>(a.accessToken).sid;
    const sidB = jwt.decode<JwtPayload>(b.accessToken).sid;
    const actor = { ...staff, sid: sidA };

    await expect(
      auth.changePassword(actor, 'wrong', 'NewPassword1'),
    ).rejects.toMatchObject({ response: { code: 'INVALID_CREDENTIALS' } });
    await expect(
      auth.changePassword(actor, 'Password123', 'Password123'),
    ).rejects.toMatchObject({ response: { code: 'PASSWORD_UNCHANGED' } });

    await auth.changePassword(actor, 'Password123', 'NewPassword1');
    expect(
      (await tdb.models.userSessionModel.findByPk(sidA))!.revokedAt,
    ).toBeNull();
    expect(
      (await tdb.models.userSessionModel.findByPk(sidB))!.revokedAt,
    ).not.toBeNull();
    await expect(
      auth.validateUser(staff.email, 'NewPassword1'),
    ).resolves.toBeTruthy();
  });
});
