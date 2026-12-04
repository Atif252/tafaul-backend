import * as fs from 'fs';
import * as path from 'path';
import { Transaction } from 'sequelize';
import { PlotSale, PlotStatus, PlotUse } from '../../common/Enums/plot.enum';
import { Models } from '../models';

/**
 * Loads the public site's plan data into an empty database. The JSON files in
 * ./data are a snapshot of tafaul-real-estate's src/data (plots.json,
 * blocks.json) and src/data/projects/rawabi-aljumum (lots.json, blocks.json)
 * as they were when the backend was created. From then on the database is the
 * source of truth for prices and statuses.
 *
 * Runs only when the projects table is empty, so re-running it never
 * duplicates or overwrites anything staff have changed.
 *
 * Project 1's data has no "reserved": a plot is available or not. Unavailable
 * plots are seeded as sold, which the site shows the same way (an open item
 * with the client: some may really be reserved).
 */

export const PROJECT_ONE = {
  slug: 'imtidad-wali-al-ahd-1',
  name: 'جوهرة العاصمة',
  priced: true,
};
export const RAWABI = {
  slug: 'rawabi-aljumum',
  name: 'روابي الجموم',
  priced: false,
};

interface SitePlot {
  no: number;
  block: number;
  use: PlotUse;
  available: boolean;
  sale: PlotSale;
  area?: number;
  basePrice?: number;
  frontage?: number;
}
interface SiteBlock {
  block: number;
  plotCount: number;
  availableCount: number;
  wholeSale: boolean;
  value: number | null;
}
interface RawabiLot {
  no: number;
  block: number;
  area: number;
  sides: { north: number; south: number; east: number; west: number };
  use: PlotUse;
  status: PlotStatus;
}
interface RawabiBlock {
  no: number;
  plots: number;
  area: number;
  center: [number, number];
}

const DATA_DIR = path.join(__dirname, 'data');

function readJson<T>(...parts: string[]): T {
  return JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, ...parts), 'utf8'),
  ) as T;
}

export function loadSnapshot() {
  return {
    plots: readJson<SitePlot[]>('plots.json'),
    blocks: readJson<SiteBlock[]>('blocks.json'),
    rawabiLots: readJson<RawabiLot[]>('rawabi-aljumum', 'lots.json'),
    rawabiBlocks: readJson<RawabiBlock[]>('rawabi-aljumum', 'blocks.json'),
  };
}

const halalas = (riyals: number | null | undefined) =>
  riyals === null || riyals === undefined ? null : Math.round(riyals * 100);

const CHUNK = 200;

async function insertInChunks<T extends object>(
  model: { bulkCreate: (rows: T[], options: object) => Promise<unknown> },
  rows: T[],
  transaction: Transaction,
) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    await model.bulkCreate(rows.slice(i, i + CHUNK), { transaction });
  }
}

/** Every block number its plots mention, with the block's own data where it has some. */
function blockNumbers(plotBlocks: number[], listed: number[]): number[] {
  return [...new Set([...plotBlocks, ...listed])].sort((a, b) => a - b);
}

export interface SeedSummary {
  skipped: boolean;
  projects: number;
  blocks: number;
  plots: number;
}

export async function seedDatabase(models: Models): Promise<SeedSummary> {
  const { projectModel, blockModel, plotModel } = models;
  if ((await projectModel.count()) > 0) {
    return { skipped: true, projects: 0, blocks: 0, plots: 0 };
  }
  const data = loadSnapshot();
  const sequelize = projectModel.sequelize!;

  return sequelize.transaction(async (transaction) => {
    let blockCount = 0;
    let plotCount = 0;

    // Project 1: جوهرة العاصمة (priced).
    const one = await projectModel.create(PROJECT_ONE, { transaction });
    const siteBlocks = new Map(data.blocks.map((b) => [b.block, b]));
    const oneBlockNos = blockNumbers(
      data.plots.map((p) => p.block),
      data.blocks.map((b) => b.block),
    );
    await insertInChunks(
      blockModel,
      oneBlockNos.map((no) => ({
        projectId: one.id,
        no,
        wholeSale: siteBlocks.get(no)?.wholeSale ?? false,
        price: halalas(siteBlocks.get(no)?.value),
        area: null,
      })),
      transaction,
    );
    const oneBlockIds = await blockIdsByNo(models, one.id, transaction);
    await insertInChunks(
      plotModel,
      data.plots.map((p) => ({
        projectId: one.id,
        blockId: oneBlockIds.get(p.block)!,
        no: p.no,
        use: p.use,
        sale: p.sale,
        status: p.available ? PlotStatus.AVAILABLE : PlotStatus.SOLD,
        area: p.area ?? null,
        price: halalas(p.basePrice),
        frontage: p.frontage ?? null,
        sides: null,
      })),
      transaction,
    );
    blockCount += oneBlockNos.length;
    plotCount += data.plots.length;

    // Rawabi Al-Jumum (not priced yet: the site shows status and area only).
    const rawabi = await projectModel.create(RAWABI, { transaction });
    const rawabiBlocks = new Map(data.rawabiBlocks.map((b) => [b.no, b]));
    const rawabiBlockNos = blockNumbers(
      data.rawabiLots.map((l) => l.block),
      data.rawabiBlocks.map((b) => b.no),
    );
    await insertInChunks(
      blockModel,
      rawabiBlockNos.map((no) => ({
        projectId: rawabi.id,
        no,
        wholeSale: false,
        price: null,
        area: rawabiBlocks.get(no)?.area ?? null,
      })),
      transaction,
    );
    const rawabiBlockIds = await blockIdsByNo(models, rawabi.id, transaction);
    const statuses = Object.values(PlotStatus) as string[];
    await insertInChunks(
      plotModel,
      data.rawabiLots.map((l) => {
        if (!statuses.includes(l.status)) {
          throw new Error(`Rawabi lot ${l.no} has unknown status ${l.status}`);
        }
        return {
          projectId: rawabi.id,
          blockId: rawabiBlockIds.get(l.block)!,
          no: l.no,
          use: l.use,
          sale: PlotSale.INDIVIDUAL,
          status: l.status,
          area: l.area,
          price: null,
          frontage: null,
          sides: l.sides,
        };
      }),
      transaction,
    );
    blockCount += rawabiBlockNos.length;
    plotCount += data.rawabiLots.length;

    return {
      skipped: false,
      projects: 2,
      blocks: blockCount,
      plots: plotCount,
    };
  });
}

async function blockIdsByNo(
  models: Models,
  projectId: number,
  transaction: Transaction,
): Promise<Map<number, number>> {
  const rows = await models.blockModel.findAll({
    where: { projectId },
    attributes: ['id', 'no'],
    transaction,
  });
  return new Map(rows.map((b) => [b.no, b.id]));
}
