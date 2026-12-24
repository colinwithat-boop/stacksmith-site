// Builds shops/latest.json, the game stores the Stacksmith app's Play tab
// lists ("Game stores"): OpenStreetMap's game and trading card shops (one
// Overpass query a run) merged with the hand-checked list in
// data/shops-curated.json, each store with its hours normalized to
// per-weekday minutes in its own time zone. The shape and every rule are
// in scripts/shops-data.mjs (checked by scripts/shops-data-check.mjs).
//
// Asked, once a run (the weekly .github/workflows/shops.yml, which commits
// the file only when a store changed and then publishes the site):
//  - ONE Overpass query (overpassQuery), with the site's User-Agent, POST
//    where the instance asks for it. overpass-api.de is NOT asked: its
//    policy reserves it for the OSM community and calls use in commercial
//    apps against the policy (wiki.openstreetmap.org/wiki/Overpass_API,
//    read 2026-12-18), and Stacksmith sells Pro. The instances asked
//    instead say "any project" (overpass.private.coffee also says
//    commercial use is welcome, with a meaningful User-Agent, POST, and
//    notice before large-scale use; maps.vk.com says "any project", no
//    request limits). The first that answers is used; if none does, a
//    second round after a minute, then the run fails and the committed
//    file stays. SHOPS_OVERPASS overrides the list ("url|GET,url|POST").
//  - timezone-boundary-builder's timezones.geojson.zip (~52 MB, GitHub
//    releases, ODbL) and IANA's zone.tab (~19 KB, public domain).
//
//   node scripts/build-shops.mjs [--out shops/latest.json] [--curated data/shops-curated.json]
//        [--osm-json <saved answer>] [--save-osm <file>] [--tz-zip <timezones.geojson.zip>]
//        [--tz-geojson <combined.json>] [--zone-tab <zone.tab>] [--today YYYY-MM-DD]
//
// --osm-json reads a saved Overpass answer instead of asking (for working
// on the parser without asking again); --save-osm keeps the answer.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

import {
  COL,
  countByCountry,
  isListed,
  lostShare,
  mergeShops,
  osmRow,
  overpassProblem,
  overpassQuery,
  parseZoneTab,
  readZipEntry,
  shopsFile,
  shopsText,
  splitOverpass,
  tzLookup,
  validateCurated,
} from './shops-data.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const OUT = path.resolve(ROOT, arg('--out', 'shops/latest.json'));
const CURATED = path.resolve(ROOT, arg('--curated', 'data/shops-curated.json'));
const OSM_JSON = arg('--osm-json', null);
const SAVE_OSM = arg('--save-osm', null);
const TZ_ZIP = arg('--tz-zip', null);
const TZ_GEOJSON = arg('--tz-geojson', null);
const ZONE_TAB = arg('--zone-tab', null);
const TODAY = arg('--today', new Date().toISOString().slice(0, 10));
const UA = 'Stacksmith prices (https://stacksmith-app.pages.dev/; stackscanapp@gmail.com)';
const TZ_URL = 'https://github.com/evansiroky/timezone-boundary-builder/releases/latest/download/timezones.geojson.zip';
const ZONE_TAB_URL = 'https://data.iana.org/time-zones/tzdb/zone.tab';
const OVERPASS = (process.env.SHOPS_OVERPASS || 'https://overpass.private.coffee/api/interpreter|POST,https://maps.vk.com/osm/tools/overpass/api/interpreter|GET')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => {
    const [url, method = 'POST'] = s.split('|');
    return { url, method: method.toUpperCase() };
  });
/** A week's OSM stores may not fall below this share of the committed file's (a cut-short answer). */
const MIN_RATIO = Number(process.env.SHOPS_MIN_RATIO || '0.8');
/** Nor may more than this share of the committed file's OSM stores be gone from the map (an old copy of it). */
const MAX_LOST = Number(process.env.SHOPS_MAX_LOST || '0.05');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function download(url, timeoutMs) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt >= 3) throw new Error(`${url}: ${e instanceof Error ? e.message : e}`);
      console.warn(`${url}: ${e instanceof Error ? e.message : e}, trying again`);
      await sleep(10_000 * attempt);
    }
  }
}

// ---- Time zones and countries.
const t0 = Date.now();
const zoneText = ZONE_TAB ? fs.readFileSync(ZONE_TAB, 'utf8') : (await download(ZONE_TAB_URL, 60_000)).toString('utf8');
const zoneTab = parseZoneTab(zoneText);
let tzText;
if (TZ_GEOJSON) tzText = fs.readFileSync(TZ_GEOJSON, 'utf8');
else {
  const zip = TZ_ZIP ? fs.readFileSync(TZ_ZIP) : await download(TZ_URL, 300_000);
  tzText = readZipEntry(zip, null, inflateRawSync).toString('utf8');
}
const tzOf = tzLookup(JSON.parse(tzText));
tzText = null;
console.log(`Time zones read (${((Date.now() - t0) / 1000).toFixed(1)} s): ${zoneTab.country.size} zones in zone.tab.`);
const ctx = {
  tzOf,
  countryOf: (tz) => zoneTab.country.get(tz) ?? null,
  zonesOf: (cc) => zoneTab.zones.get(cc) ?? [],
  stations: [],
};

// ---- OpenStreetMap: one query.
async function askOverpass() {
  const query = overpassQuery();
  for (let round = 1; round <= 2; round++) {
    for (const { url, method } of OVERPASS) {
      const started = Date.now();
      try {
        const res =
          method === 'GET'
            ? await fetch(`${url}?data=${encodeURIComponent(query)}`, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(300_000) })
            : await fetch(url, {
                method: 'POST',
                headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                body: `data=${encodeURIComponent(query)}`,
                signal: AbortSignal.timeout(300_000),
              });
        const text = await res.text();
        const problem = res.ok ? overpassProblem(text, res.headers.get('content-type') ?? '', Date.now()) : `${res.status}`;
        if (!problem) {
          console.log(`Overpass: ${url} answered in ${((Date.now() - started) / 1000).toFixed(0)} s (${(text.length / 1e6).toFixed(2)} MB).`);
          return text;
        }
        console.warn(`::warning::Overpass ${url}: ${problem}`);
      } catch (e) {
        console.warn(`::warning::Overpass ${url}: ${e instanceof Error ? e.message : e}`);
      }
    }
    if (round === 1) await sleep(60_000);
  }
  throw new Error('no Overpass instance answered: the committed shops file is left as it is');
}

let osmText;
if (OSM_JSON) osmText = fs.readFileSync(OSM_JSON, 'utf8');
else osmText = await askOverpass();
const problem = overpassProblem(osmText, 'application/json');
if (problem) {
  console.error(`::error::the Overpass answer is not usable: ${problem}`);
  process.exit(1);
}
if (SAVE_OSM) fs.writeFileSync(SAVE_OSM, osmText);
const osmJson = JSON.parse(osmText);
const { shops: elements, stations } = splitOverpass(osmJson);
ctx.stations = stations;
console.log(`OSM: ${elements.length} store objects, ${stations.length} stations (data of ${osmJson.osm3s?.timestamp_osm_base ?? 'unknown time'}).`);

// ---- The curated list.
const curatedJson = fs.existsSync(CURATED) ? JSON.parse(fs.readFileSync(CURATED, 'utf8')) : { v: 1, shops: [] };
const curated = validateCurated(curatedJson, ctx);
for (const w of curated.warnings) console.warn(`::warning::curated ${w}`);
if (curated.errors.length) {
  for (const e of curated.errors) console.error(`::error::curated ${e}`);
  console.error(`${curated.errors.length} problem(s) in ${path.relative(ROOT, CURATED)}: nothing written.`);
  process.exit(1);
}

// ---- The rows.
const osmRows = [];
let leftOut = 0;
for (const el of elements) {
  const row = osmRow(el, ctx);
  if (row) osmRows.push(row);
  else leftOut++;
}
const noTz = osmRows.filter((r) => !r.tz);
const merged = mergeShops(
  osmRows.filter((r) => r.tz),
  curated.rows,
);
const unchecked = merged.rows.filter((r) => !isListed(r));
merged.rows = merged.rows.filter(isListed);
for (const w of merged.warnings) console.warn(`::warning::${w}`);
const zoneless = merged.rows.filter((r) => !r.tz);
if (zoneless.length) {
  for (const r of zoneless) console.error(`::error::curated ${r.id}: no time zone (its OSM object ${r.osm ?? ''} is not among this week's stores): give it tz or lat/lon`);
  process.exit(1);
}

const previous = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;
if (previous?.shops?.length) {
  const lost = lostShare(
    previous.shops.filter((r) => r[COL.source] === 'osm').map((r) => r[COL.osm]),
    osmRows.map((r) => r.osm),
  );
  if (lost > MAX_LOST) {
    console.error(`::error::${(lost * 100).toFixed(1)}% of the committed file's OSM stores are gone (over ${MAX_LOST * 100}%): an old copy of the map? Nothing written.`);
    process.exit(1);
  }
  const before = previous.shops.filter((r) => r[COL.source] === 'osm').length;
  const now = merged.rows.filter((r) => r.source === 'osm').length;
  if (before && now < before * MIN_RATIO) {
    console.error(`::error::only ${now} OSM stores against ${before} in the committed file (under ${MIN_RATIO * 100}%): a cut-short answer? Nothing written.`);
    process.exit(1);
  }
}
const file = shopsFile(merged.rows, TODAY, previous);
const text = shopsText(file);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, text);

// ---- What the run did.
const rows = merged.rows;
const parsed = rows.filter((r) => r.hours).length;
const withHours = rows.filter((r) => r.opening_hours).length;
const jp = rows.filter((r) => r.country === 'JP');
console.log(
  [
    `Wrote ${path.relative(ROOT, OUT)}: ${rows.length} stores (${osmRows.length - noTz.length} from OSM, ${curated.rows.length} curated, ${merged.matches.length} of them matched to an OSM object), ${(text.length / 1e6).toFixed(2)} MB, updated ${file.updated}${file.updated !== TODAY ? ' (unchanged)' : ''}.`,
    `Left out: ${leftOut} OSM objects (bridge and poker clubs, mahjong, casinos, no name), ${noTz.length} with no time zone${noTz.length ? ` (${noTz.slice(0, 5).map((r) => r.id).join(', ')})` : ''}.`,
    `Not listed: ${unchecked.length} OSM stores in Japan nobody has checked for Magic.`,
    `Hours: ${withHours} stores give opening_hours, ${parsed} of them normalized (${withHours - parsed} kept as the raw string only).`,
    `Japan: ${jp.length} stores, ${jp.filter((r) => r.station).length} with a station within 1 km, ${jp.filter((r) => r.tcg).length} that say trading cards.`,
    `By country: ${countByCountry(rows)
      .slice(0, 30)
      .map(([c, n]) => `${c} ${n}`)
      .join(', ')}.`,
  ].join('\n'),
);
