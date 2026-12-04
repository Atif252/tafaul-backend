/**
 * Migration CLI for tafaul-backend (hhc-backend's, without the MySQL baseline).
 *
 *   yarn migrate status                     what is applied and what is pending
 *   yarn migrate up [--yes]                 apply every pending migration
 *   yarn migrate down [--yes]               revert the most recent migration
 *   yarn migrate create <description>       scaffold a new timestamped migration
 *
 * Targets whatever DB_DIALECT / DB_* variables are set (normally from .env),
 * and prints the target before doing anything. Any command that writes to a
 * non-local database requires --yes. In the build, run it as
 * `node dist/database/migrate.js <command>`.
 *
 * hhc-backend holds a MySQL advisory lock (GET_LOCK) while migrating. There is
 * no portable equivalent across SQLite, MySQL and PostgreSQL, so run
 * migrations from one place at a time (the deploy's start:prod).
 */
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { databaseConfigFromEnv } from 'src/configuration/configuration.service';
import { createSequelize, describeDatabase } from './connection';
import {
  MIGRATIONS_DIR,
  createMigrator,
  readMigrationState,
} from './migrator/migrator';

dotenv.config();

const [command, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((a) => a.startsWith('--')));
const args = rest.filter((a) => !a.startsWith('--'));

const USAGE = `Usage: yarn migrate <command>

  status                         show applied and pending migrations
  up [--yes]                     apply all pending migrations
  down [--yes]                   revert the most recent migration
  create <description>           scaffold src/database/migrations/<timestamp>-<description>.ts
`;

function timestamp(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return (
    date.getUTCFullYear() +
    p(date.getUTCMonth() + 1) +
    p(date.getUTCDate()) +
    p(date.getUTCHours()) +
    p(date.getUTCMinutes()) +
    p(date.getUTCSeconds())
  );
}

function createMigrationFile(description: string | undefined): void {
  if (!__filename.endsWith('.ts')) {
    throw new Error(
      'Create migrations from source (yarn migrate create), not from the build.',
    );
  }
  const slug = (description ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) throw new Error('Usage: yarn migrate create <description>');

  const file = path.join(MIGRATIONS_DIR, `${timestamp()}-${slug}.ts`);
  fs.writeFileSync(
    file,
    `import { DataTypes, QueryInterface } from 'sequelize';

/**
 * TODO: say what this changes and why.
 *
 * queryInterface and DataTypes only (no raw SQL), so it runs on SQLite, MySQL
 * and PostgreSQL alike. Write it so it can be re-run safely (check before you
 * add or drop), and make down() undo exactly what up() does.
 */
export default {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    void DataTypes;
    // await queryInterface.addColumn(...)
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    // await queryInterface.removeColumn(...)
  },
};
`,
  );
  console.log(`Created ${path.relative(process.cwd(), file)}`);
}

async function main(): Promise<void> {
  if (!command || command === 'help' || flags.has('--help')) {
    console.log(USAGE);
    return;
  }
  if (command === 'create') return createMigrationFile(args.join(' '));
  if (!['status', 'up', 'down'].includes(command)) {
    throw new Error(`Unknown command "${command}".\n\n${USAGE}`);
  }

  const config = databaseConfigFromEnv();
  const target = describeDatabase(config);
  console.log(
    `Target: ${target.label}` + (target.isLocal ? ' (local)' : ' (REMOTE)'),
  );

  const writes = command === 'up' || command === 'down';
  if (writes && !target.isLocal && !flags.has('--yes')) {
    throw new Error(
      `"${command}" writes to a remote database. Check the target above, then re-run with --yes.`,
    );
  }

  const sequelize = createSequelize(config);
  try {
    await sequelize.authenticate();
    const migrator = createMigrator(sequelize);

    switch (command) {
      case 'status': {
        const state = await readMigrationState(sequelize, migrator);
        console.log(`\nApplied (${state.executed.length}):`);
        state.executed.forEach((name) => console.log(`  ✓ ${name}`));
        console.log(`\nPending (${state.pending.length}):`);
        state.pending.forEach((name) => console.log(`  · ${name}`));
        break;
      }

      case 'up': {
        const applied = await migrator.umzug.up();
        console.log(
          applied.length
            ? `Applied ${applied.length} migration(s).`
            : 'Nothing to apply.',
        );
        break;
      }

      case 'down': {
        const executed = await migrator.umzug.executed();
        const last = executed[executed.length - 1];
        if (!last) {
          console.log('Nothing to revert.');
          break;
        }
        await migrator.umzug.down();
        console.log(`Reverted ${last.name}.`);
        break;
      }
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
