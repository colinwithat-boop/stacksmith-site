// Builds history/jp/: a rolling 90-day history of what each printing sells
// for in Japan, for the app's card page (2026-12-18):
//
//   history/jp/index.json     the sets with a file, [set, printings, bytes],
//                             the days held and the shop read they end on
//   history/jp/<set>.json     one Scryfall set's printings (the set code is
//                             Scryfall's, lower case), one row per printing:
//                             [scryfall id, ja, ja_foil, ja_etched, en, en_foil,
//                             en_etched], each null or a packed series of yen
//                             over the file's `dates`
//                             (scripts/jp-history-data.mjs)
//
// Stateless: the live files are read back and the day's points added from
// japan/cards.json, which the workflow has just merged or republished
// (no request to any shop). It starts empty and grows one point per shop
// read. A run whose japan/cards.json is the shop read the live files end
// on publishes them again byte for byte. The history lives only on the site
// and in the copy the workflow keeps of the last good files (the Actions
// cache, restored into --kept): a live folder that cannot be read is read
// once more, then the kept copy is used (also when the site has none); with
// neither, the run stops (the history would start over) and the workflow's
// keep step decides what is published. Each printing is filed under its
// Scryfall set (scripts/scryfall-bulk.mjs). By hand:
//
//   node scripts/build-jp-history.mjs [--site _site] [--live <url or dir>|--no-live] [--kept <dir>] [--bulk <default-cards.jsonl.gz>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { appendDay, inStockCells, jpIndexBody, jpSetBody } from './jp-history-data.mjs';
import { liveSource, readLiveOrKept, writeFolder } from './live-sets.mjs';
import { scryfallSets } from './scryfall-bulk.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const SITE_URL = process.env.SITE_URL || 'https://stacksmith-app.pages.dev/';
const SITE = path.resolve(ROOT, arg('--site', '_site'));
const LIVE = args.includes('--no-live') ? null : arg('--live', SITE_URL);
const BULK = arg('--bulk', null);
const KEPT = arg('--kept', null);
const MAX_FILE_BYTES = 24 * 1024 * 1024;
const indexName = 'history/jp/index.json';
const fileOf = (code) => `history/jp/${code}.json`;

// ---- The day's prices.
let japan;
try {
  japan = JSON.parse(fs.readFileSync(path.join(SITE, 'japan', 'cards.json'), 'utf8'));
} catch (e) {
  console.error(`::error::no japan/cards.json to add (${e instanceof Error ? e.message : e}): the live yen history is left as it is`);
  process.exit(1);
}
const scraped = typeof japan.scraped === 'string' ? japan.scraped : null;
const date = scraped ? scraped.slice(0, 10) : null;
if (!date || !Array.isArray(japan.rows)) {
  console.error('::error::japan/cards.json has no read time or rows: the live yen history is left as it is');
  process.exit(1);
}

// ---- The live files.
const { folder: live } = await readLiveOrKept(liveSource(LIVE), KEPT ? path.resolve(ROOT, KEPT) : null, indexName, fileOf);
if (live === undefined) {
  console.error('::error::the live yen history could not be read, and there is no kept copy: it is left as it is');
  process.exit(1);
}
if (live && live.index.scraped === scraped) {
  writeFolder(SITE, indexName, fileOf, live.files, live.indexText);
  console.log(`The live yen history already ends on the shop read of ${scraped}: ${live.files.size} set files published again as they are.`);
  process.exit(0);
}

// ---- Add the day.
const setOf = await scryfallSets({ bulk: BULK });
const today = new Map();
let inStock = 0;
let noSet = 0;
for (const row of japan.rows) {
  if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
  const cells = inStockCells(row);
  if (!cells.some((c) => c !== null)) continue;
  inStock++;
  if (!setOf.has(row[0])) noSet++;
  today.set(row[0], cells);
}
const liveFiles = new Map();
if (live) for (const [code, text] of live.files) liveFiles.set(code, JSON.parse(text));
const { dates, sets } = appendDay({ live: liveFiles, today, date, setOf });
const files = new Map();
const index = [];
let total = 0;
for (const [set, rows] of [...sets].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const body = jpSetBody({ set, updated: date, scraped, dates, rows });
  const bytes = Buffer.byteLength(body);
  if (bytes > MAX_FILE_BYTES) {
    console.error(`::error::history/jp/${set}.json would be ${(bytes / 1048576).toFixed(1)} MiB: the live yen history is left as it is`);
    process.exit(1);
  }
  total += bytes;
  files.set(set, body);
  index.push([set, rows.length, bytes]);
}
const indexText = jpIndexBody({ updated: date, scraped, dates, sets: index });
writeFolder(SITE, indexName, fileOf, files, indexText);
console.log(
  `history/jp/: ${dates.length} days (${dates[0]} to ${dates[dates.length - 1]}), ${files.size} set files, ${index.reduce((n, s) => n + s[1], 0)} printings (${inStock} in stock today${noSet ? `, ${noSet} of them with no Scryfall set: skipped unless the live files have them` : ''}), ${(total / 1e6).toFixed(1)} MB`,
);
