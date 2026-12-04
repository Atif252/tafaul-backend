import * as fs from 'fs';
import * as path from 'path';
import { Sequelize } from 'sequelize';
import { SequelizeStorage, Umzug } from 'umzug';

/**
 * Tracked migrations for tafaul-backend, copied from hhc-backend.
 *
 * Every applied migration is recorded by name in `schema_migrations`, so what an
 * environment has is a query away instead of a guess. Migrations live in
 * `src/database/migrations/` and are named `YYYYMMDDHHMMSS-description.ts`;
 * they run in name order. The first one creates every table.
 *
 * Unlike hhc-backend there is no SQL-dump baseline: this database was built by
 * migrations from day one. Migrations use only `queryInterface` with
 * DataTypes (no raw SQL), so the same files run on SQLite, MySQL and
 * PostgreSQL.
 *
 * Names are recorded WITHOUT the file extension. Under ts-node the files are
 * `.ts` and in the build they are `.js`; keeping the extension would make a
 * production run believe nothing had ever been applied.
 */

export const MIGRATION_TABLE = 'schema_migrations';
export const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');
export const MIGRATION_NAME_PATTERN = /^\d{14}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

type QueryInterface = ReturnType<Sequelize['getQueryInterface']>;

interface MigrationModule {
  up: (context: QueryInterface) => Promise<unknown>;
  down?: (context: QueryInterface) => Promise<unknown>;
}

export function migrationNameFromPath(filePath: string): string {
  return path.basename(filePath).replace(/\.(ts|js)$/, '');
}

/**
 * Migration files in run order. Throws on a badly named file rather than
 * silently skipping it — a migration that never runs is the failure this whole
 * setup exists to prevent.
 */
export function listMigrationFiles(dir: string = MIGRATIONS_DIR): string[] {
  const files = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => /\.(ts|js)$/.test(name))
    .filter((name) => !/\.d\.ts$|\.spec\.(ts|js)$|\.map$/.test(name));

  const misnamed = files.filter(
    (name) => !MIGRATION_NAME_PATTERN.test(migrationNameFromPath(name)),
  );
  if (misnamed.length) {
    throw new Error(
      `Migration file(s) not named YYYYMMDDHHMMSS-description: ${misnamed.join(', ')}. ` +
        'Create migrations with `yarn migrate create <description>`.',
    );
  }

  return files
    .sort((a, b) =>
      migrationNameFromPath(a).localeCompare(migrationNameFromPath(b)),
    )
    .map((name) => path.join(dir, name));
}

function loadMigration(filePath: string): MigrationModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const loaded = require(filePath);
  const migration: MigrationModule = loaded?.default ?? loaded;
  if (typeof migration?.up !== 'function') {
    throw new Error(`${filePath} does not export an up() function`);
  }
  return migration;
}

export interface Migrator {
  umzug: Umzug<QueryInterface>;
  storage: SequelizeStorage;
  migrationsDir: string;
}

export function createMigrator(
  sequelize: Sequelize,
  options: { migrationsDir?: string; log?: (line: string) => void } = {},
): Migrator {
  const log = options.log ?? ((line: string) => console.log(line));
  // `timestamps` adds createdAt/updatedAt to schema_migrations, so each row also
  // answers *when* a migration reached an environment, not just whether it
  // did.
  const storage = new SequelizeStorage({
    sequelize,
    tableName: MIGRATION_TABLE,
    modelName: 'SchemaMigration',
    timestamps: true,
  });

  const umzug = new Umzug({
    context: sequelize.getQueryInterface(),
    storage,
    migrations: () =>
      listMigrationFiles(options.migrationsDir).map((filePath) => ({
        name: migrationNameFromPath(filePath),
        path: filePath,
        up: async ({ context }) => loadMigration(filePath).up(context),
        down: async ({ context }) => {
          const migration = loadMigration(filePath);
          if (!migration.down) {
            throw new Error(
              `${migrationNameFromPath(filePath)} has no down() and cannot be reverted`,
            );
          }
          return migration.down(context);
        },
      })),
    logger: {
      info: (event: Record<string, unknown>) => {
        if (event.event === 'migrating' || event.event === 'reverting') {
          log(
            `  → ${event.event === 'migrating' ? 'applying' : 'reverting'} ${String(event.name)}`,
          );
        } else if (event.event === 'migrated' || event.event === 'reverted') {
          log(
            `  ✓ ${String(event.name)} (${Number(event.durationSeconds ?? 0).toFixed(1)}s)`,
          );
        }
      },
      warn: (event: Record<string, unknown>) =>
        log(`  ! ${JSON.stringify(event)}`),
      error: (event: Record<string, unknown>) =>
        log(`  ✗ ${JSON.stringify(event)}`),
      debug: () => undefined,
    },
  });

  return {
    umzug,
    storage,
    migrationsDir: options.migrationsDir ?? MIGRATIONS_DIR,
  };
}

export interface MigrationState {
  executed: string[];
  pending: string[];
}

/**
 * Reads what is applied and pending WITHOUT creating the tracking table.
 * umzug's own executed()/pending() create it on first use, which would make
 * `status` write to a database it promises only to read. hhc-backend asks
 * information_schema (MySQL only); tableExists works on every engine.
 */
export async function readMigrationState(
  sequelize: Sequelize,
  migrator: Migrator,
): Promise<MigrationState> {
  const tracked = await sequelize
    .getQueryInterface()
    .tableExists(MIGRATION_TABLE);
  const executed = tracked
    ? (await migrator.umzug.executed()).map((m) => m.name)
    : [];
  const pending = listMigrationFiles(migrator.migrationsDir)
    .map(migrationNameFromPath)
    .filter((name) => !executed.includes(name));
  return { executed, pending };
}
