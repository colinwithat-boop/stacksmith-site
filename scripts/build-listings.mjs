// Builds listings/: every copy the Japanese shops list for each printing,
// for the app's card page (its Stores tab; 2026-12-18):
//
//   listings/index.json        the sets with a file, [set, printings, listings, bytes],
//                              and when each shop was read
//   listings/sets/<set>.json   one Scryfall set's printings (the set code is
//                              Scryfall's, lower case), one row per printing:
//                              [scryfall id, listing, listing, ...], a listing
//                              [shop, lang, cond, finish, price, stock, product, prev]
//                              (scripts/listings-data.mjs)
//
// No requests to the shops: the shop builds (scripts/build-hareruya.mjs,
// build-bigweb.mjs) leave a work file of what they read when they really
// read the shop (_work/listings/<shop>.json), and this merges them with
// the live listings files (stateless): a shop read this run gives its
// listings anew, each with `prev`, the price the live file had for it; a
// shop not read this run (its live files were young enough to publish
// again) keeps its live listings as they are; no shop read this run
// publishes the live files again byte for byte. A live folder that cannot
// be read is read once more, then the copy the workflow keeps of the last
// good files (the Actions cache, restored into --kept) is used (also when
// the site has none); with neither, the run stops (the workflow's keep step
// then decides what is published), since `prev` and the kept shop would
// be lost. By hand:
//
//   node scripts/build-listings.mjs [--site _site] [--work _work/listings] [--live <url or dir>|--no-live] [--kept <dir>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SHOPS, isFresh, listingsIndexBody, listingsSetBody, mergeListings, scrapedOf, setRows } from './listings-data.mjs';
import { liveSource, readLiveOrKept, writeFolder } from './live-sets.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const SITE_URL = process.env.SITE_URL || 'https://stacksmith-app.pages.dev/';
const SITE = path.resolve(ROOT, arg('--site', '_site'));
const WORK = path.resolve(ROOT, arg('--work', '_work/listings'));
const LIVE = args.includes('--no-live') ? null : arg('--live', SITE_URL);
const KEPT = arg('--kept', null);
/** Cloudflare Pages serves no file over 25 MiB; a set file near it stops the run. */
const MAX_FILE_BYTES = 24 * 1024 * 1024;
const indexName = 'listings/index.json';
const fileOf = (code) => `listings/sets/${code}.json`;

const readJson = (file) => {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.warn(`::warning::${file} could not be read: ${e instanceof Error ? e.message : e}`);
    return null;
  }
};

// ---- Which shops were read this run.
const fresh = {};
for (const shop of SHOPS) {
  const work = readJson(path.join(WORK, `${shop}.json`));
  const cards = readJson(path.join(SITE, shop, 'cards.json'));
  if (isFresh(work, cards, shop)) {
    fresh[shop] = work;
    console.log(`${shop}: read this run (${work.scraped}), ${work.rows.length} listings`);
  } else console.log(`${shop}: not read this run${work ? ' (its work file is not the published cards file’s)' : ''}: its live listings are kept`);
}

// ---- The live files.
const { folder: live } = await readLiveOrKept(liveSource(LIVE), KEPT ? path.resolve(ROOT, KEPT) : null, indexName, fileOf);
if (live === undefined) {
  console.error('::error::the live listings files could not be read, and there is no kept copy: the live files are left as they are');
  process.exit(1);
}
if (Object.keys(fresh).length === 0) {
  if (live === null) {
    console.log('No shop was read this run and the site has no listings yet: nothing to publish.');
    process.exit(0);
  }
  writeFolder(SITE, indexName, fileOf, live.files, live.indexText);
  console.log(`No shop was read this run: ${live.files.size} live listings files published again as they are.`);
  process.exit(0);
}

// ---- The merge.
const liveFiles = new Map();
if (live) for (const [code, text] of live.files) liveFiles.set(code, JSON.parse(text));
const { sets, counts, changed } = mergeListings({ live: liveFiles, fresh });
const scraped = scrapedOf(live?.index);
for (const [shop, work] of Object.entries(fresh)) scraped[shop] = work.scraped;
const updated = new Date().toISOString().slice(0, 10);
const files = new Map();
const index = [];
let total = 0;
let largest = ['', 0];
for (const [set, cards] of [...sets].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const rows = setRows(cards);
  if (rows.length === 0) continue;
  const body = listingsSetBody({ set, updated, scraped, rows });
  const bytes = Buffer.byteLength(body);
  if (bytes > MAX_FILE_BYTES) {
    console.error(`::error::listings/sets/${set}.json would be ${(bytes / 1048576).toFixed(1)} MiB, over the 25 MiB a Pages file may be: the live files are left as they are`);
    process.exit(1);
  }
  if (bytes > largest[1]) largest = [set, bytes];
  total += bytes;
  files.set(set, body);
  index.push([set, rows.length, rows.reduce((n, r) => n + r.length - 1, 0), bytes]);
}
const indexText = listingsIndexBody({ updated, scraped, sets: index });
writeFolder(SITE, indexName, fileOf, files, indexText);
console.log(
  `listings/: ${files.size} set files, ${index.reduce((n, s) => n + s[1], 0)} printings, ${JSON.stringify(counts)} listings, ${changed} priced differently from the live files, ${(total / 1e6).toFixed(1)} MB in all (largest ${largest[0]} ${(largest[1] / 1e6).toFixed(2)} MB)`,
);
