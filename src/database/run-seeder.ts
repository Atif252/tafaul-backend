/**
 * yarn seed: loads the site's plan snapshot into an empty database (see
 * seeders/seed.ts). Run `yarn migrate up` first. Does nothing when projects
 * already exist.
 */
import * as dotenv from 'dotenv';
import { databaseConfigFromEnv } from '../configuration/configuration.service';
import { createSequelize, describeDatabase } from './connection';
import { initModels } from './models';
import { seedDatabase } from './seeders/seed';

dotenv.config();

async function main(): Promise<void> {
  const config = databaseConfigFromEnv();
  console.log(`Target: ${describeDatabase(config).label}`);
  const sequelize = createSequelize(config);
  try {
    await sequelize.authenticate();
    const summary = await seedDatabase(initModels(sequelize));
    console.log(
      summary.skipped
        ? 'Projects already exist: nothing seeded.'
        : `Seeded ${summary.projects} projects, ${summary.blocks} blocks, ${summary.plots} plots.`,
    );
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
