import * as bcrypt from 'bcryptjs';
import { Sequelize } from 'sequelize';
import { UserRole } from 'src/common/Enums/user.enum';
import { AuthUser } from 'src/common/interface/auth-request.interface';
import { ConfigurationService } from 'src/configuration/configuration.service';
import { DatabaseService } from '../database.service';
import { createMigrator } from '../migrator/migrator';
import { Models } from '../models';
import { seedDatabase } from '../seeders/seed';

/**
 * For specs: a fresh in-memory SQLite database built by the real migrations
 * (never sync()), optionally seeded with the site snapshot, behind a real
 * DatabaseService. Services under test get real repositories on top of it.
 */
export interface TestDatabase {
  sequelize: Sequelize;
  db: DatabaseService;
  models: Models;
  close: () => Promise<void>;
}

export async function createTestDatabase(
  options: { seed?: boolean } = {},
): Promise<TestDatabase> {
  const sequelize = new Sequelize({
    dialect: 'sqlite',
    storage: ':memory:',
    logging: false,
  });
  await createMigrator(sequelize, { log: () => undefined }).umzug.up();
  const db = new DatabaseService(new ConfigurationService());
  db.attach(sequelize);
  if (options.seed) await seedDatabase(db.getModels());
  return {
    sequelize,
    db,
    models: db.getModels(),
    close: () => sequelize.close(),
  };
}

let staffCount = 0;

/** A staff account, and the request user it signs in as. */
export async function createStaff(
  models: Models,
  role: UserRole,
  overrides: { name?: string; email?: string; password?: string } = {},
): Promise<AuthUser> {
  staffCount += 1;
  const user = await models.userModel.create({
    name: overrides.name ?? `${role} ${staffCount}`,
    email: overrides.email ?? `${role}${staffCount}@tafaul.test`,
    role,
    password: await bcrypt.hash(overrides.password ?? 'Password123', 4),
    isActive: true,
    mustChangePassword: false,
  });
  return { id: user.id, email: user.email, role, name: user.name };
}

/** Lets fire-and-forget work (activity log writes) land before asserting. */
export const flush = () => new Promise((resolve) => setTimeout(resolve, 25));

/** A plot's id from its project slug and plot number. */
export async function plotId(
  models: Models,
  slug: string,
  no: number,
): Promise<number> {
  const project = await models.projectModel.findOne({ where: { slug } });
  const plot = await models.plotModel.findOne({
    where: { projectId: project!.id, no },
  });
  return plot!.id;
}
