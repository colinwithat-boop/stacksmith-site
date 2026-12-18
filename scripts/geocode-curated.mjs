// One-time positions for data/shops-curated.json: each store's address
// looked up in OpenStreetMap through Nominatim (nominatim.openstreetmap.org),
// so a row's lat/lon is OSM data under the ODbL, the licence of the rest of
// shops/latest.json, and never Google's (the maps the stores' pages embed).
// NOT part of any workflow: the positions are committed in the data file,
// and this is run by hand when rows are added (it fills only rows without
// lat/lon, unless --refresh).
//
// Nominatim's usage policy (operations.osmfoundation.org/policies/nominatim/,
// read 2026-12-18), followed here: at most one request a second, one at a
// time (each waits WAIT_MS after the previous answer); a User-Agent naming
// the application (no e-mail address, nothing about the user); every answer
// cached on disk (--cache, by default data/shops-curated.nominatim/, kept
// with the data file: each row's <id>.json holds every answer its lookup
// read, also one first asked for another row, so it is the record of where
// the row's position came from), so no address is asked twice, even across
// runs; a small one-time job, never a periodic one; the data credited to
// OpenStreetMap (the file's ODbL credit). The run stops at the first answer
// that is not 200. Nothing deploys data/ (the workflows copy named folders).
//
// A row with `osm` (or "osm": "none") is skipped: the build gives it OSM's
// own position. For the others, at most two requests (queriesFor): the
// address without its postcode and without the building and floor
// ("北海道札幌市中央区南二条西2-11"); then the prefecture, city, town and chome
// alone ("北海道札幌市中央区南2条西2丁目"), only when the first found nothing
// acceptable, or only the town while the second names a chome.
//
// A result is accepted (refusal, precisionOf) only when its address has the
// row's prefecture (by name, or its code JP-nn: Tokyo's results name none;
// not checked when the row gives no prefecture) and the row's city and
// ward, and confirms part of the address below them: 'house' (the building
// the address names, or its block and house number), 'block' (in the
// row's chome) or 'neighbourhood' (in the row's town), which pos_src
// records. Refused: anything that confirms nothing below the city (a ward,
// city or prefecture centre, something in another town), anything in
// another chome of the row's town, a road drawn as a line (a node on a
// road, such as a traffic signal, counts like any other point), and a
// feature (not a place or boundary) whose address names a road, unless its
// own building name or house number makes it 'house': Nominatim gives such
// a feature its parent street's places, and a street can cross several
// chomes (晴れる屋 新潟店's "笹口一丁目" building lay 1.4 km from the chome's
// station-side streets). The feature's own name never counts as its town.
// Of the three results the
// most precise is kept; at equal precision the chome or town itself (a
// place or boundary) before something mapped inside it, then Nominatim's
// order. When the row names a station and the saved Overpass answer
// (--osm-json, the build's) has a station of that name within NAMESAKE_M
// (farther is another town's namesake: unchecked), a position more than
// STATION_MAX_M from it is refused as suspect.
//
//   node scripts/geocode-curated.mjs [--cache data/shops-curated.nominatim]
//        [--curated data/shops-curated.json]
//        [--osm-json <saved Overpass answer>] [--only id,id] [--refresh]
//        [--dry-run] [--no-write] [--max-requests N]
//
// --dry-run prints the queries and asks nothing; --no-write asks (or reads
// the cache) but leaves the data file as it is (the cache is still
// written); --refresh looks up rows that already have a position too, and
// takes out one no longer accepted; --max-requests 0 works from the cache
// alone. The rules (precisionOf, refusal) are exported for
// scripts/shops-data-check.mjs, which checks every position in the data
// file against its row's cached answer; importing this file runs nothing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { POS_SRC, metres, splitOverpass } from './shops-data.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(name);
const CURATED = path.resolve(ROOT, arg('--curated', 'data/shops-curated.json'));
/** Nominatim's answers, one file a row: kept with the data file, the record of where each position came from. */
export const CACHE_DIR = 'data/shops-curated.nominatim';
const CACHE = path.resolve(ROOT, arg('--cache', CACHE_DIR));
const OSM_JSON = arg('--osm-json', null);
const ONLY = arg('--only', null)?.split(',').filter(Boolean) ?? null;
const REFRESH = flag('--refresh');
const DRY = flag('--dry-run');
const NO_WRITE = flag('--no-write') || DRY;
const MAX_REQUESTS = Number(arg('--max-requests', '200'));

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const UA = 'stacksmith-site-shops/1.0 (+https://stacksmith-app.pages.dev)';
const WAIT_MS = 1100;
const STATION_MAX_M = 2000;
/** A station of the same name farther than this is another town's namesake (大宮 in Kyoto for 大宮 in Saitama): the row's station is then unchecked. */
const NAMESAKE_M = 20_000;

// ------------------------------------------------------------ the queries

const KANJI = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
/** 一 to 九十九 as a number, or null. */
function kanjiNumber(s) {
  const m = /^([一二三四五六七八九])?(十)?([一二三四五六七八九])?$/.exec(s);
  if (!m || !s) return null;
  if (!m[2]) return m[1] && !m[3] ? KANJI[m[1]] : null;
  return (m[1] ? KANJI[m[1]] : 1) * 10 + (m[3] ? KANJI[m[3]] : 0);
}
/** Kanji numbers before 条 and 丁目 as digits ("南二条西" -> "南2条西"). */
const digitsFor = (s) => s.replace(/([一二三四五六七八九十]+)(条|丁目)/g, (all, k, unit) => (kanjiNumber(k) === null ? all : `${kanjiNumber(k)}${unit}`));

/** NFKC, no spaces, kanji numbers before 条 and 丁目 as digits: the form two Japanese place names are compared in. */
const norm = (v) => digitsFor(String(v ?? '').normalize('NFKC').replace(/\s+/g, ''));

/**
 * The address split for the queries and the checks: { pref, city, town,
 * number, base, chome, tail, building }. NFKC, dashes as "-", no postcode,
 * the prefecture from `region`; `town` and `number` as written up to the
 * first run of address numbers; `base` the town alone (without Kyoto's way
 * in from the nearest crossing, "蛸薬師通り河原町西入る裏寺町" -> "裏寺町", and
 * without its chome), `chome` the chome number or null, `tail` the block
 * and house after it ("2-5"), `building` everything after (the building
 * and floor, which no query carries). Null when the address does not start
 * with the row's city.
 */
export function addressParts(row) {
  let a = (row.address ?? '')
    .normalize('NFKC')
    .replace(/[‐‑‒–—―−ｰ]/g, '-')
    .replace(/〒?\s*\d{3}-\d{4}/, '')
    .trim();
  const pref = row.region ?? null;
  const city = row.city ?? null;
  a = a.replace(/\s+/g, ' ');
  // The town part is what follows the city: drop the prefecture and the city as written.
  let rest = a;
  if (pref && rest.startsWith(pref)) rest = rest.slice(pref.length).trim();
  if (city && rest.replace(/\s+/g, '').startsWith(city)) {
    let n = 0;
    let i = 0;
    while (n < city.length && i < rest.length) {
      if (rest[i] !== ' ') n++;
      i++;
    }
    rest = rest.slice(i);
  } else return null;
  rest = rest.replace(/^\s+/, '');
  // The numbers: digits joined by 丁目, 番地, 番 or "-", maybe ending 丁目/番地/番/号 ("2丁目7番地14号", "1-2-4"); nothing after 号 or a space.
  const m = /^(\D*?)\s*(\d+(?:(?:丁目|番地|番|-)\d+)*(?:丁目|番地|番|号)?)/.exec(rest);
  if (!m) return null;
  const town = m[1].replace(/\s+/g, '');
  const number = m[2];
  const building = norm(rest.slice(m[0].length));
  let base = digitsFor(town.replace(/^.*通.*?(?:入る|入ル|入|上る|上ル|下る|下ル)/u, '')) || digitsFor(town);
  // The chome: in the town ("はまなす二丁目"), written in the numbers, the first of three numbers
  // (1-2-3 is chome, block, house), or in Sapporo's grid ("南二条西2-11") the first after the 条.
  let chome = null;
  let tail = number;
  const inTown = /^(.*?)(\d+)丁目$/.exec(base);
  const written = /^(\d+)丁目(.*)$/.exec(number);
  if (inTown) {
    base = inTown[1];
    chome = Number(inTown[2]);
  } else if (written) {
    chome = Number(written[1]);
    tail = written[2];
  } else if (/^\d+-\d+-\d+$/.test(number) || (/条[東西南北]$/u.test(base) && /^\d+-\d+$/.test(number))) {
    chome = Number(number.split('-')[0]);
    tail = number.slice(number.indexOf('-') + 1);
  }
  // The block and house as "12-7" ("12番7号", "7番地14号" -> "7-14").
  tail = tail.replace(/^-/, '').replace(/(番地|番|号)$/u, '').replace(/番地|番|号/gu, '-');
  return { pref, city, town, number, base, chome, tail, building };
}

/** The two queries for a row: the full one, then the town and chome alone (or null when it would be the same). */
export function queriesFor(row) {
  const p = addressParts(row);
  if (!p) return null;
  const head = `${p.pref ?? ''}${p.city}`;
  const first = `${head}${p.town}${p.number}`;
  const second = `${head}${p.base}${p.chome !== null ? `${p.chome}丁目` : ''}`;
  return [first, second === first ? null : second];
}

// ------------------------------------------------------------- the answers

/** Japan's prefectures in JIS order: the ISO 3166-2 code JP-01 to JP-47 (Tokyo's results name no prefecture, only JP-13). */
const PREFECTURES = '北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(' ');

/**
 * The text values of a result's address, normalized: the places it lies in.
 * A feature's own name is left out (a traffic signal called "高田" is not in
 * the town 高田), except for a place or boundary, which is the place itself
 * (the chome "外神田一丁目").
 */
function addressValues(r) {
  const own = r.category === 'place' || r.category === 'boundary' ? null : r.category;
  return [...new Set(Object.entries(r.address ?? {}).filter(([k]) => k !== own && !/^ISO3166|country_code|postcode/.test(k)).map(([, v]) => norm(v)))];
}

/** Can `s` be cut into a run of the values (the row's "札幌市中央区" as "札幌市" + "中央区")? */
function madeOf(s, values) {
  const ok = new Array(s.length + 1).fill(false);
  ok[0] = true;
  for (let i = 0; i < s.length; i++) {
    if (!ok[i]) continue;
    for (const v of values) if (v && s.startsWith(v, i)) ok[i + v.length] = true;
  }
  return ok[s.length];
}

/**
 * How precisely a result stands for the row's address, by what its own
 * address confirms of it:
 *  - 'house': the building the address names, in the confirmed chome or
 *    town, or with the address's house number (the city and ward checked
 *    by refusal); or the address's block and house number in its chome or
 *    town;
 *  - 'block': in the row's chome (the chome itself, or anything mapped
 *    inside it);
 *  - 'neighbourhood': in the row's town.
 * Null when it confirms nothing below the city (a ward, city or prefecture,
 * or something in another town), when it lies in another chome of the
 * row's town ("天神三丁目" for 天神2丁目), and for a road drawn as a line,
 * which can run for kilometres (a node on a road, a traffic signal or a
 * stop, is judged by its address like anything else). Where the address has
 * two numbers and no chome ("笹口1-10"), the first is taken as the chome
 * when the result lies in a chome of that number ("笹口一丁目").
 * A feature whose places are its street's (placedByStreet) is 'house' or
 * nothing: its chome and town do not say where it lies.
 */
export function precisionOf(row, r) {
  const p = ownPrecision(row, r);
  return p && p !== 'house' && placedByStreet(r) ? null : p;
}

/** The place itself (a chome or town, as a boundary or a place node) rather than something mapped inside it: preferred at equal precision. */
const isPlace = (r) => r.category === 'place' || r.category === 'boundary';

/**
 * A feature (not a place or boundary) whose address names a road: Nominatim
 * gives a point of interest or building its parent street's address, so
 * its chome and town are the street's, and a street may cross several
 * (the building 晴れる屋 新潟店's lookup found was labelled 笹口一丁目 after
 * 都市計画道路新潟駅東線, 1.4 km from that road's ways by the station, 1.3 km from 新潟駅).
 */
export const placedByStreet = (r) => !isPlace(r) && typeof r.address?.road === 'string' && r.address.road !== '';

/** precisionOf before the street rule: what the result's address says, whoever's places they are. */
function ownPrecision(row, r) {
  if (r.category === 'highway' && r.osm_type !== 'node') return null;
  const p = addressParts(row);
  if (!p) return null;
  const values = addressValues(r);
  const inChome = (n) => n !== null && (values.includes(`${p.base}${n}丁目`) || values.includes(`${p.base}${n}`));
  let tail = p.tail;
  let chome = p.chome;
  if (chome === null && /^\d+-\d+$/.test(p.tail) && inChome(Number(p.tail.split('-')[0]))) {
    chome = Number(p.tail.split('-')[0]);
    tail = p.tail.split('-')[1];
  }
  const chomeOk = inChome(chome);
  // Another chome of the same town contradicts the address.
  if (chome !== null && p.base !== '' && !chomeOk) {
    for (const v of values) {
      if (!v.startsWith(p.base)) continue;
      const m = /^(\d+)(?:丁目)?$/.exec(v.slice(p.base.length));
      if (m && Number(m[1]) !== chome) return null;
    }
  }
  const townOk = chomeOk || (p.base !== '' && values.includes(p.base));
  const placeOk = chomeOk || (townOk && p.chome === null);
  const building = norm(r.address?.building ?? (r.category === 'building' ? r.name : ''));
  const named = building.length >= 3 && p.building.includes(building);
  const house = norm([r.address?.block_number, r.address?.house_number].filter(Boolean).join('-')).replace(/番地|番|号/gu, '-').replace(/-$/, '');
  if (named && (placeOk || (house !== '' && house === tail.split('-').pop()))) return 'house';
  if (!townOk) return null;
  if (placeOk && tail && house === tail) return 'house';
  return chomeOk ? 'block' : 'neighbourhood';
}

/** Why a result does not do for the row, or null when it does. */
export function refusal(row, r) {
  const values = addressValues(r);
  if (row.region) {
    const code = `JP-${String(PREFECTURES.indexOf(row.region) + 1).padStart(2, '0')}`;
    if (!values.includes(norm(row.region)) && r.address?.['ISO3166-2-lvl4'] !== code) return `prefecture not ${row.region} (${values.join(' ')}; ${r.address?.['ISO3166-2-lvl4'] ?? 'no code'})`;
  }
  if (!madeOf(norm(row.city), values)) return `city not ${row.city} (${values.join(' ')})`;
  if (!ownPrecision(row, r)) return `confirms nothing below the city (${r.category}/${r.type}: ${values.join(' ')})`;
  if (!precisionOf(row, r)) return `its places are its street's (${r.address.road}), not its own, and no building name or house number confirms it (${r.category}/${r.type}: ${values.join(' ')})`;
  return null;
}

const PRECISION_ORDER = { house: 3, block: 2, neighbourhood: 1 };

// --------------------------------------------------------------- stations

const OPERATORS = /^(JR|ＪＲ|市営地下鉄|地下鉄|東京メトロ|都営|南海|近鉄|小田急|京急|京王|東急|西武|東武|阪急|阪神|京阪|名鉄|西鉄|アストラムライン|IRいしかわ鉄道|福岡市営空港線|福岡市地下鉄)\s*/u;
/** The names a row's station may have in OSM: as written without 駅, and without an operator in front. */
export function stationNames(station) {
  const raw = (Array.isArray(station) ? station[0] : station ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const bare = raw.replace(/駅$/u, '').trim();
  const names = new Set([bare.replace(/\s+/g, '')]);
  const off = bare.replace(OPERATORS, '').trim();
  if (off) names.add(off.replace(/\s+/g, ''));
  return [...names];
}

/**
 * The nearest station of one of those names to (lat, lon), or null when the
 * saved answer has none of them within NAMESAKE_M (the answer has only the
 * stations within 1 km of an OSM store, so the row's own may be missing and
 * a namesake far away present).
 */
function namedStation(names, lat, lon, stations) {
  let best = null;
  for (const s of stations) {
    const n = s.name.normalize('NFKC').replace(/駅$/u, '').replace(/\s+/g, '');
    if (!names.includes(n)) continue;
    const d = metres(lat, lon, s.lat, s.lon);
    if (d <= NAMESAKE_M && (!best || d < best.d)) best = { s, d };
  }
  return best;
}

// --------------------------------------------------------------- the cache

const cacheFile = (id) => path.join(CACHE, `${id}.json`);
function readCache(id) {
  try {
    return JSON.parse(fs.readFileSync(cacheFile(id), 'utf8'));
  } catch {
    return { id, asked: [] };
  }
}
function writeCache(entry) {
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(cacheFile(entry.id), `${JSON.stringify(entry, null, 1)}\n`);
}
/** Every query already answered, across rows (two stores may share an address). */
function cachedAnswers() {
  const byQuery = new Map();
  if (!fs.existsSync(CACHE)) return byQuery;
  for (const f of fs.readdirSync(CACHE)) {
    if (!f.endsWith('.json')) continue;
    try {
      for (const a of JSON.parse(fs.readFileSync(path.join(CACHE, f), 'utf8')).asked ?? []) if (a.status === 200) byQuery.set(a.q, a);
    } catch {
      // a broken cache file is asked again
    }
  }
  return byQuery;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let requests = 0;
let lastAnswer = 0;
async function ask(q) {
  if (requests >= MAX_REQUESTS) throw new Error(`--max-requests ${MAX_REQUESTS} reached`);
  const wait = lastAnswer + WAIT_MS - Date.now();
  if (wait > 0) await sleep(wait);
  const url = `${ENDPOINT}?${new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'jp', addressdetails: '1', limit: '3', 'accept-language': 'ja' })}`;
  requests++;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
    const text = await res.text();
    if (res.status !== 200) throw new Error(`Nominatim answered ${res.status} for "${q}": stopping (${text.slice(0, 200)})`);
    return { q, url, at: new Date().toISOString(), status: 200, results: JSON.parse(text) };
  } finally {
    lastAnswer = Date.now();
  }
}

// -------------------------------------------------------------- the file

/** The data file as written: the head pretty-printed, one row a line. */
function curatedText(json) {
  const { shops, ...head } = json;
  return `${JSON.stringify(head, null, 2).slice(0, -2)},\n  "shops": [\n${shops.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]\n}\n`;
}

/** The row with lat, lon and pos_src set (after `address`, or replaced where they were), or taken out when pos is null. */
function withPosition(row, pos) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'lat' || k === 'lon' || k === 'pos_src') continue;
    out[k] = v;
    if (k === 'address' && pos) Object.assign(out, pos);
  }
  if (pos && !('lat' in out)) Object.assign(out, pos);
  return out;
}

// --------------------------------------------------------------------- run

/** The run: looks up the rows, writes the cache and (unless --no-write) the data file. */
async function main() {
  const text = fs.readFileSync(CURATED, 'utf8');
  const json = JSON.parse(text);
  if (curatedText(json) !== text) {
    console.error(`${path.relative(ROOT, CURATED)} is not in the one-row-a-line form this script writes: nothing done.`);
    process.exit(1);
  }
  const stations = OSM_JSON ? splitOverpass(JSON.parse(fs.readFileSync(OSM_JSON, 'utf8'))).stations : [];
  const answered = cachedAnswers();
  const round5 = (x) => Math.round(x * 1e5) / 1e5;

  const tally = { rows: json.shops.length, pinned: 0, positioned: 0, looked: 0, accepted: { house: 0, block: 0, neighbourhood: 0 }, refused: [], unparsed: [], dropped: [], fromCache: 0 };
  const outcome = [];
  for (const [i, row] of json.shops.entries()) {
    if (ONLY && !ONLY.includes(row.id)) continue;
    if (row.osm) {
      tally.pinned++;
      continue;
    }
    if (row.lat !== undefined && !REFRESH) {
      tally.positioned++;
      continue;
    }
    const queries = queriesFor(row);
    if (!queries) {
      tally.unparsed.push(row.id);
      console.log(`${row.id}: the address could not be split ("${row.address}")`);
      continue;
    }
    if (DRY) {
      const p = addressParts(row);
      console.log(`${row.id.padEnd(36)} ${queries[0]}${queries[1] ? `  |  ${queries[1]}` : ''}  (town ${p.base}, chome ${p.chome}, block-house ${p.tail || '-'}, building ${p.building || '-'})`);
      continue;
    }
    tally.looked++;
    const entry = readCache(row.id);
    let chosen = null;
    const notes = [];
    for (const q of queries) {
      if (!q) continue;
      let a = entry.asked.find((x) => x.q === q && x.status === 200);
      if (a) tally.fromCache++;
      else if ((a = answered.get(q))) {
        // First asked for another row (two stores may share an address): kept in this row's file too, the record of what its lookup read.
        tally.fromCache++;
        entry.asked.push(a);
        writeCache(entry);
      } else {
        a = await ask(q);
        entry.asked.push(a);
        writeCache(entry);
        answered.set(q, a);
      }
      const candidates = [];
      for (const r of a.results) {
        const why = refusal(row, r);
        if (why) notes.push(`"${q}": ${r.osm_type}/${r.osm_id} ${r.name || r.display_name.split(',')[0]}: ${why}`);
        else candidates.push(r);
      }
      if (!a.results.length) notes.push(`"${q}": no result`);
      // The most precise acceptable one; on a tie, Nominatim's own order (and the first query's).
      candidates.sort((x, y) => PRECISION_ORDER[precisionOf(row, y)] - PRECISION_ORDER[precisionOf(row, x)] || Number(isPlace(y)) - Number(isPlace(x)));
      if (candidates.length && (!chosen || PRECISION_ORDER[precisionOf(row, candidates[0])] > PRECISION_ORDER[precisionOf(row, chosen.r)])) chosen = { r: candidates[0], q };
      // The second query only when the first found nothing, or only the town and the second names the chome.
      if (chosen && (precisionOf(row, chosen.r) !== 'neighbourhood' || addressParts(row).chome === null)) break;
    }
    if (!fs.existsSync(cacheFile(row.id))) writeCache(entry);
    // With --refresh, a row no longer placed loses the position it had.
    const drop = () => {
      if (row.lat === undefined) return;
      json.shops[i] = withPosition(row, null);
      tally.dropped.push(row.id);
    };
    if (!chosen) {
      tally.refused.push([row.id, notes.join(' ; ')]);
      outcome.push({ id: row.id, ok: false, why: notes });
      drop();
      continue;
    }
    const { r, q } = chosen;
    const lat = round5(Number(r.lat));
    const lon = round5(Number(r.lon));
    const precision = precisionOf(row, r);
    let station = null;
    if (row.station && stations.length) {
      const names = stationNames(row.station);
      const s = namedStation(names, lat, lon, stations);
      station = s ? { name: s.s.name, m: Math.round(s.d) } : { name: null, names };
      if (s && s.d > STATION_MAX_M) {
        const why = `${Math.round(s.d)} m from its station ${s.s.name} (over ${STATION_MAX_M} m): suspect, left out (${r.osm_type}/${r.osm_id} ${r.display_name})`;
        tally.refused.push([row.id, why]);
        outcome.push({ id: row.id, ok: false, why: [why] });
        drop();
        continue;
      }
    }
    const pos_src = `nominatim:${r.osm_type}/${r.osm_id}:${precision}`;
    if (!POS_SRC.test(pos_src)) throw new Error(`${row.id}: ${pos_src} is not a pos_src`);
    tally.accepted[precision]++;
    json.shops[i] = withPosition(row, { lat, lon, pos_src });
    outcome.push({ id: row.id, ok: true, q, lat, lon, pos_src, name: r.name, display: r.display_name, station });
  }

  if (DRY) process.exit(0);

  for (const o of outcome) {
    if (o.ok) {
      const st = o.station ? (o.station.name ? `, ${o.station.m} m from ${o.station.name}` : `, station ${o.station.names.join('/')} not in the saved answer`) : '';
      console.log(`ok   ${o.id.padEnd(36)} ${o.pos_src.padEnd(40)} ${o.lat}, ${o.lon}${st}  [${o.q}] ${o.display}`);
    } else console.log(`none ${o.id.padEnd(36)} ${o.why.join(' ; ')}`);
  }
  const accepted = Object.values(tally.accepted).reduce((a, b) => a + b, 0);
  console.log(
    [
      '',
      `Rows ${tally.rows}: ${tally.pinned} with an osm pin (placed by the build, not looked up), ${tally.positioned} already with a position, ${tally.looked} looked up.`,
      `Accepted ${accepted}: ${tally.accepted.house} house or building, ${tally.accepted.block} block or chome, ${tally.accepted.neighbourhood} neighbourhood.`,
      `Without a position: ${tally.refused.length + tally.unparsed.length}${tally.refused.length ? ` (${tally.refused.map(([id]) => id).join(', ')})` : ''}${tally.unparsed.length ? `; address not split: ${tally.unparsed.join(', ')}` : ''}.`,
      ...(tally.dropped.length ? [`Positions taken out (no longer accepted): ${tally.dropped.join(', ')}.`] : []),
      `Requests to Nominatim this run: ${requests} (answers from the cache: ${tally.fromCache}).`,
    ].join('\n'),
  );
  if (!NO_WRITE && (accepted || tally.dropped.length)) {
    fs.writeFileSync(CURATED, curatedText(json));
    console.log(`Wrote ${path.relative(ROOT, CURATED)}.`);
  }
}

// Run only when started as a script: scripts/shops-data-check.mjs imports the rules.
const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) await main();
