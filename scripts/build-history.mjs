// Builds history/: every paper printing's daily prices over MTGJSON's last
// ~90 days, for the app's card page (a 30-day trend, a sparkline and a
// History chart for any card, owned or not):
//
//   history/index.json         the sets with a file, [set, printings, bytes],
//                              and the MTGJSON version the files are from
//   history/sets/<set>.json    one Scryfall set's printings (the set code is
//                              Scryfall's, lower case, as the app's
//                              printings.set_code), one row per printing:
//                              [scryfall id, tcg, tcg_foil, tcg_etched, cm,
//                              cm_foil, ck, ck_foil], each null or a packed
//                              series of cents over the file's `dates`
//                              (scripts/history-data.mjs encodeSeries)
//
// From MTGJSON (https://mtgjson.com, MIT): AllPrices.json.gz (~150 MB,
// read as a stream, one card at a time) and csv/cardIdentifiers.csv.gz
// (MTGJSON uuid -> Scryfall id), with Scryfall's default_cards for each
// printing's set (scripts/scryfall-bulk.mjs). Stateless: MTGJSON rebuilds
// nightly (~06:15 UTC), so a run whose MTGJSON version is the one the live
// index names publishes the live files again as they are, and any other
// run builds them whole. By hand:
//
//   node scripts/build-history.mjs [--dir _site/history] [--live <url or dir>|--no-live]
//        [--bulk <default-cards.jsonl.gz>] [--prices <AllPrices.json.gz>]
//        [--identifiers <cardIdentifiers.csv.gz>] [--meta <Meta.json>]
//
// HISTORY_FORCE=true builds even when the live files are this version's.
import { createGunzip } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';

import { parseCsvLine } from './sealed-data.mjs';
import { SERIES, WINDOW_DAYS, dayDate, dayNumber, entryScanner, historyIndexBody, historySetBody, mergeSeries, metaOf, seriesOf, setHistory } from './history-data.mjs';
import { UA, liveSource, readLiveFolder, writeFolder } from './live-sets.mjs';
import { scryfallSets } from './scryfall-bulk.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const SITE_URL = process.env.SITE_URL || 'https://stacksmith-app.pages.dev/';
const DIR = path.resolve(ROOT, arg('--dir', '_site/history'));
const SITE = path.dirname(DIR);
const FOLDER = path.basename(DIR);
const LIVE = args.includes('--no-live') ? null : arg('--live', SITE_URL);
const BULK = arg('--bulk', null);
const PRICES = arg('--prices', null);
const IDENTIFIERS = arg('--identifiers', null);
const META = arg('--meta', null);
const FORCE = process.env.HISTORY_FORCE === 'true';
const API = 'https://mtgjson.com/api/v5/';
/** Cloudflare Pages serves no file over 25 MiB; a set file near it stops the run. */
const MAX_FILE_BYTES = 24 * 1024 * 1024;

const indexName = `${FOLDER}/index.json`;
const fileOf = (code) => `${FOLDER}/sets/${code}.json`;
const started = Date.now();

/** A gzipped MTGJSON file as a stream: from disk when given, else downloaded. */
async function open(name, local) {
  if (local) return fs.createReadStream(local).pipe(createGunzip());
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(API + name, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(900_000) });
      if (!res.ok || !res.body) throw new Error(`${res.status} for ${name}`);
      return Readable.fromWeb(res.body).pipe(createGunzip());
    } catch (e) {
      if (attempt >= 3) throw e;
      console.warn(`${name}: ${e instanceof Error ? e.message : e}, trying again`);
      await new Promise((r) => setTimeout(r, 10_000 * attempt));
    }
  }
}

/** uuid -> Scryfall id from MTGJSON's identifiers CSV, read line by line. */
async function identifiers() {
  const ids = new Map();
  let rest = '';
  let header = null;
  let uuidAt = -1;
  let scryfallAt = -1;
  const take = (line) => {
    if (!line) return;
    const fields = parseCsvLine(line.replace(/\r$/, ''));
    if (!header) {
      header = fields;
      uuidAt = header.indexOf('uuid');
      scryfallAt = header.indexOf('scryfallId');
      if (uuidAt < 0 || scryfallAt < 0) throw new Error('cardIdentifiers: no uuid or scryfallId column');
      return;
    }
    if (fields[scryfallAt]) ids.set(fields[uuidAt], fields[scryfallAt]);
  };
  const decoder = new TextDecoder('utf-8');
  for await (const chunk of await open('csv/cardIdentifiers.csv.gz', IDENTIFIERS)) {
    rest += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = rest.indexOf('\n')) >= 0) {
      take(rest.slice(0, nl));
      rest = rest.slice(nl + 1);
    }
  }
  take(rest + decoder.decode());
  return ids;
}

// ---- MTGJSON's version, and the live files when they are that version's.
const meta = META
  ? JSON.parse(fs.readFileSync(META, 'utf8'))
  : JSON.parse(await (await fetch(`${API}Meta.json`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60_000) })).text());
const version = meta.meta?.version ?? meta.data?.version ?? null;
console.log(`MTGJSON ${version} of ${meta.meta?.date ?? meta.data?.date}`);
const source = liveSource(LIVE);
if (!FORCE && version) {
  const live = await readLiveFolder(source, indexName, fileOf);
  if (live && live.index.mtgjson === version) {
    writeFolder(SITE, indexName, fileOf, live.files, live.indexText);
    console.log(`The live history files are MTGJSON ${version}'s: ${live.files.size} set files published again as they are.`);
    process.exit(0);
  }
  if (live === undefined) console.warn('::warning::the live history files could not be read: building them');
  else if (live) console.log(`The live history files are MTGJSON ${live.index.mtgjson}'s: building ${version}'s.`);
}

// ---- Which printing and set each MTGJSON card is.
const [setOf, idOf] = await Promise.all([scryfallSets({ bulk: BULK }), identifiers()]);
console.log(`${setOf.size} paper printings from Scryfall, ${idOf.size} MTGJSON cards with a Scryfall id`);

// ---- AllPrices, one card at a time.
let window = null;
let fileMeta = null;
const held = new Map();
const stats = { cards: 0, noId: 0, noSet: 0, noPrice: 0, currency: 0 };
let scanner = null;
const onEntry = (uuid, text) => {
  stats.cards++;
  const id = idOf.get(uuid);
  if (!id) {
    stats.noId++;
    return;
  }
  if (!setOf.has(id)) {
    stats.noSet++;
    return;
  }
  const cells = seriesOf(JSON.parse(text), window.from, WINDOW_DAYS, stats);
  if (!cells.some(Boolean)) {
    stats.noPrice++;
    return;
  }
  held.set(id, mergeSeries(held.get(id) ?? null, uuid, cells));
};
const decoder = new TextDecoder('utf-8');
let head = '';
for await (const chunk of await open('AllPrices.json.gz', PRICES)) {
  const text = decoder.decode(chunk, { stream: true });
  if (!scanner) {
    // The file's own meta, before the first card: its date ends the window.
    head += text;
    fileMeta = metaOf(head);
    if (!fileMeta) {
      if (head.length > 4096) throw new Error('AllPrices starts with no meta');
      continue;
    }
    const to = dayNumber(fileMeta.date);
    if (!Number.isFinite(to)) throw new Error(`AllPrices' date ${fileMeta.date} is not a date`);
    window = { from: to - (WINDOW_DAYS - 1), to };
    scanner = entryScanner(onEntry);
    scanner.push(head);
    head = '';
    continue;
  }
  scanner.push(text);
}
if (!scanner) throw new Error('AllPrices was empty');
scanner.push(decoder.decode());
scanner.end();
console.log(
  `AllPrices ${fileMeta.version} of ${fileMeta.date}: ${stats.cards} cards; ${held.size} printings priced; ${stats.noId} with no Scryfall id, ${stats.noSet} not a paper printing Scryfall lists, ${stats.noPrice} with no price in the window, ${stats.currency} price lists in another currency left out`,
);

// ---- One file per set.
const bySet = new Map();
for (const [id, h] of held) {
  const set = setOf.get(id);
  let cards = bySet.get(set);
  if (!cards) bySet.set(set, (cards = new Map()));
  cards.set(id, h.cells);
}
const updated = fileMeta.date;
const files = new Map();
const sets = [];
let largest = ['', 0];
let total = 0;
for (const [set, cards] of [...bySet].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const { dates, rows } = setHistory(cards, window.from);
  if (rows.length === 0) continue;
  const body = historySetBody({ set, updated, dates, rows });
  const bytes = Buffer.byteLength(body);
  if (bytes > MAX_FILE_BYTES) {
    console.error(`::error::history/sets/${set}.json would be ${(bytes / 1048576).toFixed(1)} MiB, over the 25 MiB a Pages file may be: the live files are left as they are`);
    process.exit(1);
  }
  if (bytes > largest[1]) largest = [set, bytes];
  total += bytes;
  files.set(set, body);
  sets.push([set, rows.length, bytes]);
}
const index = historyIndexBody({ updated, version: fileMeta.version, from: dayDate(window.from), to: dayDate(window.to), sets });
writeFolder(SITE, indexName, fileOf, files, index);
const priced = sets.reduce((n, s) => n + s[1], 0);
console.log(
  `${FOLDER}/: ${files.size} set files, ${priced} printings, ${(total / 1e6).toFixed(1)} MB in all (largest ${largest[0]} ${(largest[1] / 1e6).toFixed(2)} MB), index ${(index.length / 1e3).toFixed(1)} KB; series ${SERIES.map((s) => s[0]).join(', ')}; ${Math.round((Date.now() - started) / 1000)} s`,
);
