/**
 * yarn create-admin --email <email> --name <name> [--password <password>] [--phone <phone>]
 *
 * Creates an Admin account, the only way in before any staff exist. Without
 * --password a temporary one is generated, printed once, and the account must
 * change it after signing in.
 */
import * as bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';
import { databaseConfigFromEnv } from '../configuration/configuration.service';
import { UserRole } from '../common/Enums/user.enum';
import { temporaryPassword } from '../common/utils/temporary-password';
import { createSequelize, describeDatabase } from '../database/connection';
import { initModels } from '../database/models';

dotenv.config();

function arg(name: string): string | undefined {
  const argv = process.argv.slice(2);
  const inline = argv.find((a) => a.startsWith(`--${name}=`));
  if (inline) return inline.slice(name.length + 3);
  const at = argv.indexOf(`--${name}`);
  return at >= 0 ? argv[at + 1] : undefined;
}

async function main(): Promise<void> {
  const email = arg('email')?.trim().toLowerCase();
  const name = arg('name')?.trim();
  const given = arg('password');
  const phone = arg('phone')?.trim() || null;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) {
    throw new Error(
      'Usage: yarn create-admin --email <email> --name <name> [--password <password>] [--phone <phone>]',
    );
  }
  if (given !== undefined && given.length < 8) {
    throw new Error('--password must be at least 8 characters.');
  }

  const config = databaseConfigFromEnv();
  console.log(`Target: ${describeDatabase(config).label}`);
  const sequelize = createSequelize(config);
  try {
    const { userModel } = initModels(sequelize);
    const existing = await userModel.findOne({
      where: { email },
      paranoid: false,
    });
    if (existing) throw new Error(`An account for ${email} already exists.`);

    const password = given ?? temporaryPassword();
    const user = await userModel.create({
      name,
      email,
      phone,
      role: UserRole.ADMIN,
      password: await bcrypt.hash(password, 10),
      isActive: true,
      mustChangePassword: given === undefined,
    });
    console.log(`Created admin #${user.id} ${email}.`);
    if (given === undefined) {
      console.log(
        `Temporary password (shown once, must be changed at first sign-in): ${password}`,
      );
    }
  } finally {
    await sequelize.close();
  }
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(
      `\n✗ ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  },
);
