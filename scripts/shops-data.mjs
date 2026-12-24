// Game stores for the Stacksmith app's Home tab ("Game stores"): the pure
// part of scripts/build-shops.mjs, checked by scripts/shops-data-check.mjs.
// Nothing here touches the network or the disk.
//
// The file the app reads, shops/latest.json:
//   {
//     "v": 1, "updated": "YYYY-MM-DD",
//     "credit": OSM_CREDIT, "license": "ODbL-1.0", "credit_url": ...,
//     "tz_credit": TZ_CREDIT,
//     "fields": FIELDS, "formats": FORMATS,
//     "shops": [[...one array per store, in FIELDS order...], ...]
//   }
// A row's trailing empty cells are left off (row[i] ?? null reads them).
// Rows are sorted by id, and `updated` moves only when a row changed
// (sameShops), so the weekly build commits only when a store did.
//
// Sources:
//  - OpenStreetMap (ODbL 1.0, the credit at file level is required near
//    the data in the app too): ONE Overpass query a run (overpassQuery),
//    every shop=games, the trading card shops (shop=trading_cards and the
//    like, shop=collector with collector=*card*), club=card_games, and
//    anything with a games=* tag naming trading cards; plus the railway
//    stations within 1 km of the stores in the Japan box, for the nearest
//    station. A club is kept only when something says trading cards
//    (club=card_games is mostly bridge and poker).
//  - data/shops-curated.json: the hand-checked starter list (the schema is
//    validateCurated's). A curated row wins over the OSM object it names
//    (`osm`) or that sits near it under its name (NEAR_M), keeps its own
//    id, and takes from OSM only the fields it leaves out. Its positions
//    (lat/lon) are OpenStreetMap's (ODbL), found once through Nominatim by
//    scripts/geocode-curated.mjs and recorded in `pos_src`; never Google
//    Maps (the stores' pages embed Google's maps).
//  - The time zone from the store's coordinates (timezone-boundary-builder,
//    ODbL, the TZ_CREDIT) and the country from the zone (IANA's zone.tab,
//    public domain): see tzLookup.
//
// Ids: OSM rows "osm-n<id>", "osm-w<id>", "osm-r<id>" (node, way,
// relation); curated rows their own lowercase slug, a chain's stores
// "<chain>-<store slug>" (Hareruya's are "hareruya-<slug>", the slug of
// the store's page on Hareruya's site: HARERUYA_SHOPS).
//
// Hours: `hours` is opening_hours normalized, an array of 8 entries, Monday
// first: [mo, tu, we, th, fr, sa, su, ph]. Each weekday is a list of
// [open, close] in minutes after that day's midnight in the store's time
// zone, `tz`; [] is closed. A span past midnight keeps going on the day it
// opened: Saturday 18:00 to 02:00 is Saturday's [1080, 1560] (close above
// 1440 means the next day). `ph` (public holidays) is null when the string
// says nothing about them (the weekday's hours hold), else a list like the
// others ([] closed). `hours` is null when the string uses anything outside
// the forms parseOpeningHours reads (months, dates, week numbers, sunrise,
// school holidays, comments, open ends, fallbacks): a part-read string
// would give wrong open and closed answers, so the app then shows the raw
// `opening_hours` string only.

export const SHOPS_FORMAT = 1;
export const OSM_CREDIT = 'Map data © OpenStreetMap contributors, available under the Open Database License (ODbL 1.0)';
export const OSM_CREDIT_URL = 'https://www.openstreetmap.org/copyright';
export const TZ_CREDIT = 'Time zones: timezone-boundary-builder (https://github.com/evansiroky/timezone-boundary-builder), ODbL 1.0, from OpenStreetMap data; country by IANA tz database zone.tab (public domain)';

/** The columns of a row, in order. */
export const FIELDS = [
  'id', // 'osm-n123' or a curated slug
  'source', // 'osm' or 'curated'
  'osm', // the OSM object, 'node/123', 'way/45', 'relation/6', or null
  'name', // as on the sign, in the local script (OSM name plus branch)
  'name_en', // in English or Latin letters when known, else null
  'kind', // 'shop' or 'club'
  'tcg', // 1 when something says trading card games, else 0
  'lat',
  'lon',
  'country', // ISO 3166-1 alpha-2, from the time zone
  'tz', // IANA time zone, e.g. 'Asia/Tokyo'
  'region', // state, province or prefecture, when tagged
  'city', // city, ward or town, when tagged
  'address', // one line, the country's own order
  'station', // [name, name_en or null, metres or null]: the nearest station (Japan)
  'hours', // see above
  'opening_hours', // the raw string
  'phone',
  'website', // https only
  'x', // https://x.com/<handle>
  'instagram', // https://www.instagram.com/<handle>/
  'formats', // ['commander', 'draft', ...] (FORMATS), curated only
  'wpn', // Wizards' store locator page, a link a person looked up (never read)
  'events_url', // the store's own events page (curated)
  'entrance', // {en: '...', ja: '...'}: how to find the door (curated)
  'seats', // number of play seats (curated)
  'mtg_stock', // 'new' (new sealed Magic only) or 'all' (singles too), when the store's own site says (curated)
];
export const COL = Object.fromEntries(FIELDS.map((f, i) => [f, i]));

/** Format codes a curated row may use: Scryfall's legality keys plus the limited formats. */
export const FORMATS = [
  'standard', 'pioneer', 'modern', 'legacy', 'vintage', 'pauper', 'premodern', 'middleschool', 'oldschool', 'timeless',
  'commander', 'paupercommander', 'duelcommander', 'oathbreaker', 'brawl', 'standardbrawl', 'predh',
  'draft', 'sealed', 'cube', 'prerelease', 'twoheadedgiant', 'league', 'learn',
];

/**
 * A curated row that does not name its OSM object is matched within NEAR_M
 * to the nearest OSM object with the same name (matchName), else to the
 * one OSM object whose name holds its name or is held by it (a chain's
 * plain "Hareruya" or "晴れる屋" for "晴れる屋 広島店"), only when there is
 * just one such object there; when there are several, nothing is matched
 * and the build warns (give the row `osm`). Store pages' own map pins sit
 * 100 to 270 m off OSM's (Hareruya's stores, 2026-12-18), hence the radius.
 */
export const NEAR_M = 300;
export const FAR_MATCH_M = 300;
/** The nearest station is looked for within this many metres. */
export const STATION_M = 1000;
/** The stations are asked for around the stores inside this box (south, west, north, east): Japan and its neighbours; only Japanese stores use them. */
export const STATION_BOX = [20, 122, 46, 154];
export const STATION_COUNTRIES = new Set(['JP']);

// ---------------------------------------------------------------- Overpass

/**
 * The one Overpass query a run makes. Every statement is a plain tag match
 * (no area and no name search: both timed out on the public instances,
 * 2026-12-18); the stations are asked only around the stores in
 * STATION_BOX.
 */
export function overpassQuery() {
  const [s, w, n, e] = STATION_BOX;
  return [
    '[out:json][timeout:240];',
    '(',
    '  nwr["shop"="games"];',
    '  nwr["shop"~"^(trading_cards?|tcg)$"];',
    '  nwr["shop"="collector"]["collector"~"card|tcg",i];',
    '  nwr["club"="card_games"];',
    '  nwr["games"~"tcg|magic|trading|card",i];',
    ')->.shops;',
    '.shops out tags center qt;',
    `nwr.shops(${s},${w},${n},${e})->.east;`,
    `node(around.east:${STATION_M})["railway"="station"];`,
    'out qt;',
  ].join('\n');
}

/**
 * Why an Overpass answer is not data, or null when it is. Overpass answers
 * 200 with an HTML page for a runtime error and puts a timeout or an
 * out-of-memory into the JSON's `remark`, both of which would otherwise
 * read as "no stores".
 */
export function overpassProblem(text, contentType = '', now = null) {
  if (!/json/i.test(contentType) && !/^\s*\{/.test(text)) {
    const err = /<strong[^>]*>Error<\/strong>:\s*([^<]*)/i.exec(text);
    return `not JSON (${contentType || 'no content type'})${err ? `: ${err[1].trim()}` : ''}`;
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return `unreadable JSON: ${e instanceof Error ? e.message : e}`;
  }
  if (typeof json.remark === 'string' && /error|timed out|out of memory|runtime/i.test(json.remark)) return `remark: ${json.remark}`;
  if (!Array.isArray(json.elements)) return 'no elements';
  const base = Date.parse(json.osm3s?.timestamp_osm_base ?? '');
  if (now !== null && !(now - base <= MAX_AGE_DAYS * 86_400_000)) return `old data (${json.osm3s?.timestamp_osm_base ?? 'no date'})`;
  return null;
}

/** An Overpass copy of the map may be this old. On 2026-12-24 a mirror answered from one months behind. */
const MAX_AGE_DAYS = 14;

/** The share of the last file's OSM stores the map no longer has: about 0.4% in a normal week, 15% from the old copy. */
export function lostShare(previousOsm, osmNow) {
  const now = new Set(osmNow);
  return previousOsm.length ? previousOsm.filter((x) => !now.has(x)).length / previousOsm.length : 0;
}

/** An Overpass answer split into the stores' elements and the stations. */
export function splitOverpass(json) {
  const shops = [];
  const stations = [];
  const seen = new Set();
  for (const el of json.elements ?? []) {
    const tags = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;
    if (tags.railway === 'station' && !tags.shop && !tags.club) {
      if (tags.name) stations.push({ name: tags.name, en: tags['name:en'] || null, lat, lon });
      continue;
    }
    const key = `${el.type}/${el.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    shops.push({ type: el.type, id: el.id, lat, lon, tags });
  }
  return { shops, stations };
}

// ------------------------------------------------------------- what to keep

const TCG_NAME = /トレカ|トレーディングカード|カードショップ|カードゲーム|ｔｃｇ|tcg|\bmtg\b|magic: the gathering|magic the gathering|晴れる屋|hareruya|big ?magic|ビッグマジック|カードキングダム|ドラゴンスター|dragon star|カードラッシュ|card ?rush|yu-?gi-?oh|pok[eé]mon|pokemon|ポケモンカード|trading cards?|card game|cartas|kartenspiel|sammelkarten|jeux de cartes/i;
const NOT_GAMES = /麻雀|雀荘|mahjong|mah-jong|pachinko|パチンコ|pachislot|casino|billiard|billar|snooker|\bpool\b|ビリヤード|darts|bowling|arcade|lotto|lottery|loterie|bingo|poker|bridge club|club de bridge/i;

/** 1 when the tags say trading card games (a games=* value, a collector=*card* shop, or the name). */
export function tcgHint(tags) {
  if (/tcg|magic|trading|\bcard(s)?\b|pokemon|yugioh/i.test(tags.games ?? '')) return 1;
  if (/card|tcg/i.test(tags.collector ?? '')) return 1;
  if (/^(trading_cards?|tcg)$/.test(tags.shop ?? '')) return 1;
  const names = [tags.name, tags['name:en'], tags['name:ja'], tags.brand, tags['brand:en'], tags.description].filter(Boolean).join(' ');
  return TCG_NAME.test(names) ? 1 : 0;
}

/** 'shop', 'club' or null (left out): see the file's head. */
export function kindOf(tags) {
  const names = [tags.name, tags['name:en'], tags.description].filter(Boolean).join(' ');
  const games = tags.games ?? '';
  // A games=* that names only other games (mahjong, billiards, a casino) and no cards.
  if (games && !/tcg|magic|trading|card|board|tabletop|miniature|war|rpg|role|dungeons|d&d|puzzle|yes/i.test(games)) return null;
  if (!tcgHint(tags) && NOT_GAMES.test(names)) return null;
  if (tags.shop) return 'shop';
  if (tags.club) return tcgHint(tags) ? 'club' : null;
  return null;
}

// ------------------------------------------------------------ opening_hours

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function tokenize(text) {
  const s = text
    .normalize('NFKC')
    .replace(/[–—〜~]/g, '-')
    .trim();
  const out = [];
  let i = 0;
  while (i < s.length) {
    const rest = s.slice(i);
    let m;
    if ((m = /^\s+/.exec(rest))) {
      i += m[0].length;
      continue;
    }
    if ((m = /^24\/7/.exec(rest))) out.push({ t: '247' });
    else if ((m = /^(\d{1,2}):(\d{2})/.exec(rest))) {
      const h = Number(m[1]);
      const min = Number(m[2]);
      if (h > 48 || min > 59) return null;
      out.push({ t: 'time', v: h * 60 + min });
    } else if ((m = /^(mo|tu|we|th|fr|sa|su)(?![a-z])/i.exec(rest))) out.push({ t: 'day', v: DAYS.findIndex((d) => d.toLowerCase() === m[1].toLowerCase()) });
    else if ((m = /^PH(?![a-z])/i.exec(rest))) out.push({ t: 'ph' });
    else if ((m = /^(off|closed)(?![a-z])/i.exec(rest))) out.push({ t: 'off' });
    else if ((m = /^[-,;:]/.exec(rest))) out.push({ t: m[0] });
    else return null; // anything else (months, dates, SH, sunrise, "comments", "+", "||", "[1]") is outside the grammar
    i += m[0].length;
  }
  return out;
}

/**
 * opening_hours as per-weekday spans (the file's head), or null when the
 * string uses anything outside these forms: "24/7"; rules split by ";"
 * (a later rule replaces the days it names) or by ", " before a weekday
 * (an additional rule, adding to them); each rule an optional weekday
 * selector (Mo, Mo-Fr, wrapping Fr-Mo, lists, PH) with an optional colon,
 * then "off"/"closed", "24/7" or time spans HH:MM-HH:MM (",", past
 * midnight, up to 48:00). A rule with no weekday applies to every day.
 */
export function parseOpeningHours(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const tokens = tokenize(text);
  if (!tokens || !tokens.length) return null;
  const week = DAYS.map(() => []);
  let ph = null;
  let i = 0;
  let additional = false;
  const peek = (k = 0) => tokens[i + k];
  while (i < tokens.length) {
    // The selector.
    const days = new Set();
    let hasPh = false;
    let selector = false;
    while (peek() && (peek().t === 'day' || peek().t === 'ph')) {
      selector = true;
      const tok = tokens[i++];
      if (tok.t === 'ph') hasPh = true;
      else if (peek()?.t === '-' && peek(1)?.t === 'day') {
        const to = tokens[i + 1].v;
        i += 2;
        for (let d = tok.v; ; d = (d + 1) % 7) {
          days.add(d);
          if (d === to) break;
        }
      } else days.add(tok.v);
      if (peek()?.t === ',' && (peek(1)?.t === 'day' || peek(1)?.t === 'ph')) i++;
      else break;
    }
    if (selector && peek()?.t === ':') i++;
    if (!selector) for (let d = 0; d < 7; d++) days.add(d);
    // The body.
    let spans;
    const tok = peek();
    if (!tok) return null;
    if (tok.t === 'off') {
      spans = [];
      i++;
    } else if (tok.t === '247') {
      spans = [[0, 1440]];
      i++;
    } else if (tok.t === 'time') {
      spans = [];
      for (;;) {
        if (peek()?.t !== 'time' || peek(1)?.t !== '-' || peek(2)?.t !== 'time') return null;
        const open = tokens[i].v;
        let close = tokens[i + 2].v;
        i += 3;
        if (open >= 1440) return null;
        if (close <= open) close += 1440;
        if (close > 2880) return null;
        spans.push([open, close]);
        if (peek()?.t === ',' && peek(1)?.t === 'time') i++;
        else break;
      }
    } else return null;
    // Applied.
    for (const d of days) week[d] = additional && spans.length ? week[d].concat(spans) : spans.slice();
    if (hasPh) ph = additional && spans.length ? (ph ?? []).concat(spans) : spans.slice();
    // The separator.
    const sep = peek();
    if (!sep) break;
    if (sep.t === ';') {
      additional = false;
      i++;
    } else if (sep.t === ',' && (peek(1)?.t === 'day' || peek(1)?.t === 'ph')) {
      additional = true;
      i++;
    } else return null;
    if (!peek()) break; // a trailing ";"
  }
  const tidy = (list) => {
    const sorted = list.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = [];
    for (const s of sorted) {
      const last = out[out.length - 1];
      if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
      else out.push([s[0], s[1]]);
    }
    return out;
  };
  return [...week.map(tidy), ph === null ? null : tidy(ph)];
}

// -------------------------------------------------------------- links etc.

/** An https URL, or null. "http://" is raised to https (the app opens https only); a bare domain gets "https://". */
export function httpsUrl(value) {
  if (typeof value !== 'string') return null;
  let v = value.split(';')[0].trim();
  if (!v) return null;
  if (/^http:\/\//i.test(v)) v = 'https://' + v.slice(7);
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) {
    if (!/^[\w-]+(\.[\w-]+)+(\/|$)/.test(v)) return null;
    v = 'https://' + v;
  }
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' || !u.hostname.includes('.')) return null;
    return u.href;
  } catch {
    return null;
  }
}

function handleOf(value, hosts) {
  if (typeof value !== 'string') return null;
  let v = value.split(';')[0].trim();
  if (!v) return null;
  const url = /^(?:https?:\/\/)?(?:www\.|m\.|mobile\.)?([a-z.]+)\/(?:#!\/)?@?([A-Za-z0-9_.]+)/i.exec(v);
  if (url) {
    if (!hosts.includes(url[1].toLowerCase())) return null;
    v = url[2];
  }
  v = v.replace(/^@/, '');
  return /^[A-Za-z0-9_.]{1,30}$/.test(v) ? v : null;
}

/** contact:twitter / twitter as https://x.com/<handle>, or null. */
export function xUrl(value) {
  const h = handleOf(value, ['twitter.com', 'x.com']);
  return h && !/\./.test(h) ? `https://x.com/${h}` : null;
}

/** contact:instagram / instagram as https://www.instagram.com/<handle>/, or null. */
export function instagramUrl(value) {
  const h = handleOf(value, ['instagram.com']);
  return h ? `https://www.instagram.com/${h}/` : null;
}

/** The first phone number, spaces tidied. */
export function phoneOf(tags) {
  const v = (tags.phone || tags['contact:phone'] || '').split(';')[0].trim().replace(/\s+/g, ' ');
  return v || null;
}

// Countries that write the house number after the street ("Hauptstraße 87, 53340 Meckenheim").
const NUMBER_AFTER = new Set(['DE', 'AT', 'CH', 'NL', 'BE', 'LU', 'IT', 'ES', 'PT', 'PL', 'CZ', 'SK', 'HU', 'SI', 'HR', 'RS', 'BA', 'DK', 'NO', 'SE', 'FI', 'IS', 'EE', 'LV', 'LT', 'BR', 'AR', 'CL', 'CO', 'MX', 'PE', 'UY', 'VE', 'RO', 'BG', 'GR', 'TR', 'RU', 'UA', 'BY']);
// Countries written from the largest part down, with no commas.
const BIG_FIRST = new Set(['JP', 'CN', 'TW', 'KR']);

/** One address line in the country's order from addr:* (addr:full when given), or null. */
export function addressOf(tags, country) {
  const a = (k) => (tags[`addr:${k}`] ?? '').trim();
  if (a('full')) return a('full');
  const city = a('city') || a('town') || a('village') || a('municipality');
  if (BIG_FIRST.has(country)) {
    // 〒870-0021 大分県大分市府内町2丁目5-40
    const block = [a('block_number'), a('housenumber')].filter(Boolean).join('-');
    const body = [a('province') || a('state'), city, a('suburb'), a('quarter'), a('neighbourhood'), a('street'), block].filter(Boolean).join('');
    if (!body) return null;
    const floor = a('floor') ? (country === 'JP' ? ` ${a('floor')}F` : ` ${a('floor')}`) : '';
    const flats = a('flats') || a('housename');
    return [a('postcode') && country === 'JP' ? `〒${a('postcode')}` : a('postcode'), body + (flats ? ` ${flats}` : '') + floor].filter(Boolean).join(' ');
  }
  const street = a('street') || a('place');
  if (!street && !city) return null;
  const line = NUMBER_AFTER.has(country) ? [street, a('housenumber')].filter(Boolean).join(' ') : [a('housenumber'), street].filter(Boolean).join(' ');
  const unit = a('unit') ? (NUMBER_AFTER.has(country) ? ` ${a('unit')}` : `, ${a('unit')}`) : '';
  const place = NUMBER_AFTER.has(country) ? [a('postcode'), city].filter(Boolean).join(' ') : [city, [a('state'), a('postcode')].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return [line + unit, place].filter(Boolean).join(', ') || null;
}

/** The name on the sign: OSM name, with branch when the name does not already hold it. */
export function namesOf(tags) {
  const base = (tags.name || tags.brand || '').trim();
  const branch = (tags.branch || '').trim();
  const name = base && branch && !base.includes(branch) ? `${base} ${branch}` : base;
  const enBase = (tags['name:en'] || tags['name:ja-Latn'] || tags['name:ja_rm'] || tags['brand:en'] || '').trim();
  const enBranch = (tags['branch:en'] || '').trim();
  let en = enBase && enBranch && !enBase.includes(enBranch) ? `${enBase} ${enBranch}` : enBase;
  if (en === name) en = '';
  return { name: name || null, name_en: en || null };
}

// ---------------------------------------------------------- time zones

/** zone.tab (or zone1970.tab, first country) as zone -> country, and country -> its zones. */
export function parseZoneTab(text) {
  const country = new Map();
  const zones = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const [codes, , zone] = line.split('\t');
    if (!codes || !zone) continue;
    const cc = codes.split(',')[0];
    country.set(zone, cc);
    for (const c of codes.split(',')) {
      if (!zones.has(c)) zones.set(c, []);
      zones.get(c).push(zone);
    }
  }
  return { country, zones };
}

function ringBox(ring) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * (lat, lon) -> IANA zone from a time zone GeoJSON (timezone-boundary-builder's
 * timezones.geojson: every zone in zone.tab, each with its land and
 * territorial waters), or null outside every polygon.
 */
export function tzLookup(geojson) {
  const polys = [];
  for (const f of geojson.features ?? []) {
    const tzid = f.properties?.tzid;
    const g = f.geometry;
    if (!tzid || !g) continue;
    const list = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const rings of list) polys.push({ tzid, box: ringBox(rings[0]), rings });
  }
  return (lat, lon) => {
    for (const p of polys) {
      const [minX, minY, maxX, maxY] = p.box;
      if (lon < minX || lon > maxX || lat < minY || lat > maxY) continue;
      if (!inRing(p.rings[0], lon, lat)) continue;
      if (p.rings.slice(1).some((hole) => inRing(hole, lon, lat))) continue;
      return p.tzid;
    }
    return null;
  };
}

/** Is this an IANA zone the runtime knows? */
export function knownZone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// --------------------------------------------------------------- stations

/** Great-circle distance in metres. */
export function metres(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** The nearest station within STATION_M as [name, name_en, metres], or null. */
export function nearestStation(lat, lon, stations, max = STATION_M) {
  let best = null;
  for (const s of stations) {
    if (Math.abs(s.lat - lat) > 0.02 || Math.abs(s.lon - lon) > 0.03) continue;
    const d = metres(lat, lon, s.lat, s.lon);
    if (d <= max && (!best || d < best.d)) best = { s, d };
  }
  return best ? [best.s.name, best.s.en ?? null, Math.round(best.d / 10) * 10] : null;
}

// ------------------------------------------------------------------- rows

const round = (x) => Math.round(x * 1e5) / 1e5;
const OSM_LETTER = { node: 'n', way: 'w', relation: 'r' };

/** An OSM element (splitOverpass) as a row object, or null when left out. ctx: { tzOf(lat, lon), countryOf(tz), stations }. */
export function osmRow(el, ctx) {
  const t = el.tags;
  const kind = kindOf(t);
  if (!kind) return null;
  const { name, name_en } = namesOf(t);
  if (!name) return null;
  const tz = ctx.tzOf(el.lat, el.lon);
  const country = (tz && ctx.countryOf(tz)) || (/^[A-Z]{2}$/.test(t['addr:country'] ?? '') ? t['addr:country'] : null);
  const opening = (t.opening_hours ?? '').trim() || null;
  return {
    id: `osm-${OSM_LETTER[el.type]}${el.id}`,
    source: 'osm',
    osm: `${el.type}/${el.id}`,
    name,
    name_en,
    kind,
    tcg: tcgHint(t),
    lat: round(el.lat),
    lon: round(el.lon),
    country,
    tz,
    region: (t['addr:state'] || t['addr:province'] || '').trim() || null,
    city: (t['addr:city'] || t['addr:town'] || t['addr:village'] || t['addr:municipality'] || '').trim() || null,
    address: addressOf(t, country),
    station: STATION_COUNTRIES.has(country) ? nearestStation(el.lat, el.lon, ctx.stations) : null,
    hours: parseOpeningHours(opening),
    opening_hours: opening,
    phone: phoneOf(t),
    website: httpsUrl(t.website || t['contact:website'] || t.url),
    x: xUrl(t['contact:twitter'] || t.twitter || t['contact:x']),
    instagram: instagramUrl(t['contact:instagram'] || t.instagram),
    formats: null,
    wpn: null,
    events_url: null,
    entrance: null,
    seats: null,
  };
}

// ---------------------------------------------------------------- curated

/**
 * Hareruya's (晴れる屋) stores: the slug of each store's page on Hareruya's
 * site (user_data/shop_<slug>), which makes its id here, "hareruya-<slug>",
 * and the store's number there (`?shop=N` on that page and its event
 * calendar), per Hareruya's store list (hareruyamtg.com/ja/user_data/store_menu,
 * read 2026-12-18). A fixed table, so an id never moves. validateCurated ties
 * a hareruya-* row to its number: its events_url is the store's calendar,
 * https://www.hareruyamtg.com/ja/events/?shop=N, published as a link only.
 * Hareruya's site terms forbid republishing its content without permission,
 * so nothing here or in the build reads its events (owner, 2026-12-18).
 */
export const HARERUYA_SHOPS = {
  tctokyo: 1, fukuoka: 3, sapporo: 4, tcosaka: 5, nagoya: 6, shizuoka: 7, akihabara: 8, sendai: 9, yokohama: 10, takamatsu: 11,
  omiya: 13, utsunomiya: 14, hiroshima: 15, koriyama: 16, kichijoji: 17, osu: 18, sannomiya: 19, kofu: 20, kawasaki: 21, mito: 22,
  nipponbashi: 23, niigata: 24, kanazawa: 25, chiba: 26, shibuya: 27, takasaki: 28, kyoto: 29, machida: 30, nagano: 31, okayama: 32,
  yokkaichi: 33, aomori: 34,
};
/**
 * Store numbers Hareruya's calendar still offered on 2026-12-18 for stores
 * that have closed: 2 成田店 (Narita; hidden in the store list "閉店につき
 * 非表示化") and 12 TCG BAR 飲める屋 (NOMERUYA; closed 2024-02-18). No row
 * may use them.
 */
export const HARERUYA_CLOSED = [2, 12];
const HARERUYA_EVENTS = /^https:\/\/www\.hareruyamtg\.com\/(?:ja|en)\/events\/\?shop=(\d+)$/;

/** Where a curated row's lat/lon came from: an OSM object found through Nominatim, and how precisely it stands for the store's address. */
export const POS_SRC = /^nominatim:(node|way|relation)\/(\d+):(house|block|neighbourhood)$/;

const CURATED_KEYS = new Set([
  'id', 'name', 'name_en', 'kind', 'tcg', 'country', 'region', 'city', 'address', 'lat', 'lon', 'pos_src', 'tz', 'station',
  'opening_hours', 'hours_text', 'phone', 'website', 'x', 'instagram', 'wpn', 'formats', 'events_url', 'entrance', 'seats', 'mtg_stock',
  'osm', 'checked', 'checked_by', 'source_url', 'note',
]);
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Checks data/shops-curated.json and turns its rows into row objects
 * (ctx: { tzOf, countryOf, zonesOf, stations }).
 * The schema (one object per store in `shops`; * required):
 *   id*        lowercase slug, unique, not starting "osm-"; a chain's
 *              stores "<chain>-<store>", Hareruya's "hareruya-<slug>"
 *              with a slug of HARERUYA_SHOPS
 *   name*      as on the sign, local script ("晴れる屋 秋葉原店")
 *   name_en    English or Latin letters ("Hareruya Akihabara")
 *   kind       "shop" (default) or "club"
 *   country*   ISO 3166-1 alpha-2 ("JP")
 *   region, city, address   one line each, the country's own order
 *   lat, lon   both or neither; without them the store gets no nearest
 *              station and its country must have one time zone. Only
 *              from an ODbL source (OpenStreetMap), never Google Maps
 *   pos_src    where lat/lon came from, "nominatim:<osm type>/<osm id>:<precision>"
 *              (precision house, block or neighbourhood: POS_SRC), written by
 *              scripts/geocode-curated.mjs; required with lat/lon, and only
 *              with them; not published
 *   tz         IANA zone; else from lat/lon, else the country's only zone,
 *              else the zone of the OSM object it names
 *   station    "秋葉原" or ["秋葉原", "Akihabara"]
 *   opening_hours  OSM syntax that parseOpeningHours reads fully
 *   hours_text     human-readable hours when they cannot be parsed for Open now
 *   phone; website, x, instagram, events_url: https links; a Hareruya
 *              store's events_url is required, its calendar on
 *              hareruyamtg.com, /ja/events/?shop=N with its own
 *              HARERUYA_SHOPS number (a link only: Hareruya's events are
 *              never read)
 *   wpn        https://locator.wizards.com/... found by hand (never read)
 *   formats    codes from FORMATS
 *   entrance   {"en": "...", "ja": "..."}; seats: a whole number
 *   mtg_stock  "new" (new sealed Magic only) or "all" (singles too), only
 *              when the store's own site says
 *   osm        the OSM object this row stands for ("node/123"), or "none"
 *              when no OSM object may be matched to it
 *   checked*   the day a person last checked the row (YYYY-MM-DD)
 *   checked_by, source_url, note: for the people keeping the list; not published
 * Returns { rows, errors, warnings }; any error stops the build.
 */
export function validateCurated(json, ctx) {
  const errors = [];
  const warnings = [];
  const rows = [];
  if (!json || json.v !== 1 || !Array.isArray(json.shops)) return { rows, errors: ['the file needs "v": 1 and a "shops" list'], warnings };
  const ids = new Set();
  json.shops.forEach((c, n) => {
    const at = `shops[${n}]${c && typeof c.id === 'string' ? ` (${c.id})` : ''}`;
    let bad = 0;
    const err = (m) => {
      bad++;
      errors.push(`${at}: ${m}`);
    };
    if (!c || typeof c !== 'object') return err('not an object');
    for (const k of Object.keys(c)) if (!CURATED_KEYS.has(k)) err(`unknown field "${k}"`);
    if (typeof c.id !== 'string' || !ID.test(c.id) || c.id.startsWith('osm-')) err('id must be a lowercase slug (a-z, 0-9, hyphens), not starting "osm-"');
    else if (ids.has(c.id)) err('id used twice');
    else ids.add(c.id);
    if (typeof c.name !== 'string' || !c.name.trim()) err('name is required');
    if (c.kind !== undefined && c.kind !== 'shop' && c.kind !== 'club') err('kind must be "shop" or "club"');
    if (typeof c.country !== 'string' || !/^[A-Z]{2}$/.test(c.country)) err('country must be ISO 3166-1 alpha-2, e.g. "JP"');
    if (typeof c.checked !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(c.checked)) err('checked (YYYY-MM-DD) is required');
    for (const k of ['name_en', 'region', 'city', 'address', 'phone', 'opening_hours', 'checked_by', 'source_url', 'note']) if (c[k] !== undefined && typeof c[k] !== 'string') err(`${k} must be text`);
    const hasLat = c.lat !== undefined;
    const hasLon = c.lon !== undefined;
    if (hasLat !== hasLon) err('lat and lon go together');
    if (hasLat && (typeof c.lat !== 'number' || c.lat < -90 || c.lat > 90 || typeof c.lon !== 'number' || c.lon < -180 || c.lon > 180)) err('lat/lon out of range');
    for (const k of ['website', 'x', 'instagram', 'events_url', 'wpn']) {
      if (c[k] === undefined) continue;
      if (typeof c[k] !== 'string' || !/^https:\/\//.test(c[k]) || httpsUrl(c[k]) === null) err(`${k} must be an https link`);
    }
    if (typeof c.wpn === 'string' && !/^https:\/\/locator\.wizards\.com\//.test(c.wpn)) err('wpn must be a https://locator.wizards.com/ link');
    if (typeof c.id === 'string' && c.id.startsWith('hareruya-') && !Object.hasOwn(HARERUYA_SHOPS, c.id.slice(9))) err('a hareruya- id needs a slug of HARERUYA_SHOPS');
    if (typeof c.events_url === 'string' && /^https:\/\/([\w-]+\.)*hareruyamtg\.com\//i.test(c.events_url)) {
      const n = Number(HARERUYA_EVENTS.exec(c.events_url)?.[1] ?? NaN);
      const own = typeof c.id === 'string' && c.id.startsWith('hareruya-') ? HARERUYA_SHOPS[c.id.slice(9)] : undefined;
      if (HARERUYA_CLOSED.includes(n)) err(`events_url names Hareruya store ${n}, which has closed`);
      else if (own === undefined) err("events_url on hareruyamtg.com belongs only on a Hareruya store's row");
      else if (n !== own) err(`events_url must be https://www.hareruyamtg.com/ja/events/?shop=${own}, the store's own calendar`);
    }
    if (typeof c.id === 'string' && c.id.startsWith('hareruya-') && Object.hasOwn(HARERUYA_SHOPS, c.id.slice(9)) && c.events_url === undefined) err(`a Hareruya store's row needs its calendar, events_url https://www.hareruyamtg.com/ja/events/?shop=${HARERUYA_SHOPS[c.id.slice(9)]}`);
    if (c.pos_src !== undefined) {
      if (typeof c.pos_src !== 'string' || !POS_SRC.test(c.pos_src)) err('pos_src must be "nominatim:<node|way|relation>/<id>:<house|block|neighbourhood>"');
      else if (!hasLat) err('pos_src needs lat and lon');
    } else if (hasLat && hasLon) err('lat/lon need pos_src: a position comes only from OpenStreetMap, through scripts/geocode-curated.mjs (or name the OSM object in osm)');
    if (c.formats !== undefined && (!Array.isArray(c.formats) || c.formats.some((f) => !FORMATS.includes(f)))) err(`formats must be a list of ${FORMATS.join(', ')}`);
    if (c.entrance !== undefined && (typeof c.entrance !== 'object' || c.entrance === null || Array.isArray(c.entrance) || Object.values(c.entrance).some((v) => typeof v !== 'string'))) err('entrance must be {"en": "...", "ja": "..."}');
    if (c.mtg_stock !== undefined && c.mtg_stock !== 'new' && c.mtg_stock !== 'all') err('mtg_stock must be "new" or "all"');
    if (c.seats !== undefined && (!Number.isInteger(c.seats) || c.seats < 0)) err('seats must be a whole number');
    if (c.station !== undefined && typeof c.station !== 'string' && !(Array.isArray(c.station) && c.station.length === 2 && typeof c.station[0] === 'string' && (c.station[1] === null || typeof c.station[1] === 'string'))) err('station must be "name" or ["name", "English name"]');
    if (c.osm !== undefined && !(c.osm === 'none' || /^(node|way|relation)\/\d+$/.test(c.osm))) err('osm must be "node/123", "way/123", "relation/123" or "none"');
    if (c.tcg !== undefined && c.tcg !== 0 && c.tcg !== 1) err('tcg must be 0 or 1');
    let hours = null;
    if (c.hours_text !== undefined && (typeof c.hours_text !== 'string' || c.opening_hours !== undefined)) err('hours_text must be text and cannot accompany opening_hours');
    if (typeof c.opening_hours === 'string') {
      hours = parseOpeningHours(c.opening_hours);
      if (!hours) err(`opening_hours "${c.opening_hours}" is not in the forms the build reads (see parseOpeningHours)`);
    }
    // The time zone.
    let tz = null;
    if (c.tz !== undefined) {
      if (typeof c.tz !== 'string' || !knownZone(c.tz)) err(`tz "${c.tz}" is not an IANA zone`);
      else tz = c.tz;
    }
    if (hasLat && typeof c.lat === 'number' && typeof c.lon === 'number') {
      const found = ctx.tzOf(c.lat, c.lon);
      if (tz && found && found !== tz) warnings.push(`${at}: tz ${tz}, but its coordinates are in ${found}`);
      tz ??= found;
      const cc = found ? ctx.countryOf(found) : null;
      if (cc && typeof c.country === 'string' && cc !== c.country) err(`its coordinates are in ${cc}, not ${c.country}`);
    }
    if (!tz && typeof c.country === 'string') {
      const zones = ctx.zonesOf(c.country);
      if (zones.length === 1) tz = zones[0];
      // A row that names its OSM object takes that object's zone in the merge (the build refuses it if the object is gone).
      else if (!(typeof c.osm === 'string' && c.osm !== 'none')) err(`no time zone: give tz or lat/lon (${c.country} has ${zones.length} zones)`);
    }
    if (bad) return;
    const station =
      typeof c.station === 'string'
        ? [c.station, null, null]
        : Array.isArray(c.station)
          ? [c.station[0], c.station[1], null]
          : hasLat && STATION_COUNTRIES.has(c.country)
            ? nearestStation(c.lat, c.lon, ctx.stations ?? [])
            : null;
    rows.push({
      id: c.id,
      source: 'curated',
      osm: c.osm && c.osm !== 'none' ? c.osm : null,
      noOsm: c.osm === 'none',
      name: c.name.trim(),
      name_en: c.name_en?.trim() || null,
      kind: c.kind ?? 'shop',
      tcg: c.tcg ?? 1,
      lat: hasLat ? round(c.lat) : null,
      lon: hasLat ? round(c.lon) : null,
      country: c.country,
      tz,
      region: c.region?.trim() || null,
      city: c.city?.trim() || null,
      address: c.address?.trim() || null,
      station,
      hours,
      opening_hours: c.opening_hours?.trim() || c.hours_text?.trim() || null,
      phone: c.phone?.trim() || null,
      website: c.website ? httpsUrl(c.website) : null,
      x: c.x ? httpsUrl(c.x) : null,
      instagram: c.instagram ? httpsUrl(c.instagram) : null,
      formats: c.formats?.length ? c.formats.slice() : null,
      wpn: c.wpn ?? null,
      events_url: c.events_url ?? null,
      entrance: c.entrance && Object.keys(c.entrance).length ? c.entrance : null,
      seats: c.seats ?? null,
      mtg_stock: c.mtg_stock ?? null,
    });
  });
  return { rows, errors, warnings };
}

/** A name for matching: NFKC, lower case, letters and digits only, without "店" / "store" / "shop" endings. */
export function matchName(s) {
  return (s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/(店|ショップ|shop|store)$/u, '');
}

/** 'same' when a curated and an OSM row share a name, 'holds' when one name holds the other, else null. */
function nameRelation(cur, osm) {
  const a = [cur.name, cur.name_en].map(matchName).filter((s) => s.length >= 3);
  const b = [osm.name, osm.name_en].map(matchName).filter((s) => s.length >= 3);
  if (a.some((x) => b.includes(x))) return 'same';
  if (a.some((x) => b.some((y) => x.includes(y) || y.includes(x)))) return 'holds';
  return null;
}

/**
 * Where only curated stores are listed (the owner, 2026-12-24: "Hide anything
 * that doesnt have magic product"). OpenStreetMap does not say which card
 * shops carry Magic, and these countries' stores were checked by hand.
 */
export const CHECKED_COUNTRIES = new Set(['JP']);
export const isListed = (row) => row.source === 'curated' || !CHECKED_COUNTRIES.has(row.country);

/**
 * The curated rows over the OSM rows. A curated row replaces the OSM row it
 * names (`osm`), else the OSM row near it under its name (NEAR_M); it keeps its id and its own fields and takes the ones it lacks
 * from that OSM row. Returns { rows (sorted by id), matches, warnings }.
 */
export function mergeShops(osmRows, curatedRows) {
  const byOsm = new Map(osmRows.map((r) => [r.osm, r]));
  const used = new Set();
  const matches = [];
  const warnings = [];
  const out = [];
  for (const c of curatedRows) {
    let o = null;
    if (c.osm) {
      o = byOsm.get(c.osm) ?? null;
      if (!o) warnings.push(`${c.id}: ${c.osm} is not among the OSM stores this week`);
      else if (c.lat !== null && metres(c.lat, c.lon, o.lat, o.lon) > FAR_MATCH_M) warnings.push(`${c.id}: ${c.osm} is ${Math.round(metres(c.lat, c.lon, o.lat, o.lon))} m away`);
    } else if (!c.noOsm && c.lat !== null) {
      const near = [];
      for (const r of osmRows) {
        if (used.has(r.osm) || Math.abs(r.lat - c.lat) > 0.003 || Math.abs(r.lon - c.lon) > 0.004) continue;
        const d = metres(c.lat, c.lon, r.lat, r.lon);
        const rel = d <= NEAR_M ? nameRelation(c, r) : null;
        if (rel) near.push({ r, d, rel });
      }
      near.sort((x, y) => x.d - y.d);
      const same = near.find((x) => x.rel === 'same');
      if (same) o = same.r;
      else if (near.length === 1) o = near[0].r;
      else if (near.length > 1) warnings.push(`${c.id}: several OSM stores near it could be it (${near.map((x) => `${x.r.osm} "${x.r.name}" ${Math.round(x.d)} m`).join(', ')}): give it osm`);
    }
    if (o && used.has(o.osm)) {
      warnings.push(`${c.id}: ${o.osm} is matched by another curated row too`);
      o = null;
    }
    const row = { ...c };
    delete row.noOsm;
    if (o) {
      used.add(o.osm);
      matches.push([c.id, o.osm]);
      row.osm = o.osm;
      for (const k of FIELDS) if (row[k] === null || row[k] === undefined) row[k] = o[k];
      if (row.hours === null && row.opening_hours === o.opening_hours) row.hours = o.hours;
    }
    out.push(row);
  }
  for (const r of osmRows) if (!used.has(r.osm)) out.push(r);
  out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { rows: out, matches, warnings };
}

// ------------------------------------------------------------------- file

// Official store calendars checked against the branch addresses on 2026-12-20.
// Keep the directory's OSM ids so favorites, notes and approved events stay
// associated with the same place. Publish only the link. The build never
// downloads a calendar and never imports a store's event listings.
export const STORE_CALENDARS = [
  { id: 'osm-n2138389827', country: 'US', name: 'Mox Boarding House', address: '5105 Leary Avenue Northwest, Seattle, 98107', url: 'https://www.moxboardinghouse.com/pages/seattle-events' },
  { id: 'osm-n5235739217', country: 'US', name: 'Mox Boarding House', address: '13310 Bellevue-Redmond Road, Bellevue, WA 98005', url: 'https://www.moxboardinghouse.com/pages/bellevue-events' },
  { id: 'osm-n9934647782', country: 'US', name: 'Mox Boarding House', address: '1938 West Burnside Street, Portland, OR 97209', url: 'https://www.moxboardinghouse.com/pages/portland-events' },
  { id: 'osm-w517511105', country: 'US', name: 'Mox Boarding House', address: '1371 North Alma School Road, Chandler, AZ 85224', url: 'https://www.moxboardinghouse.com/pages/chandler-events' },
  { id: 'osm-n13439168711', country: 'US', name: 'Meeples Games', address: '3727 California Avenue Southwest, Seattle, WA', url: 'https://meeplesgames.com/events/' },
  { id: 'osm-n5941203113', country: 'US', name: 'Atomic Empire', address: '3400 Westgate Drive, 14B, Durham, NC 27707', url: 'https://www.atomicempire.com/Store/Events' },
  { id: 'osm-n6536207584', country: 'CA', name: '401 Games', address: '7700 Keele Street, 6B, Concord, L4K 2A1', url: 'https://store.401games.ca/collections/vaughan-events' },
  { id: 'osm-w1222603813', country: 'GB', name: 'Patriot Games', address: '97 Mary Street, Sheffield, S1 4RT', url: 'https://www.patriotgames.uk/99/Event-Calendar/' },
  { id: 'osm-n7972556754', country: 'FR', name: 'Playin Paris BNF', address: '131 Avenue de France, Paris, 75013', url: 'https://www.play-in.com/fr/evenements/1/paris-bnf' },
  { id: 'osm-n10561855437', country: 'FR', name: 'Playin Paris Rivoli', address: '59 Rue de Rivoli, Paris, 75001', url: 'https://www.play-in.com/fr/evenements/3/paris-rivoli' },
  { id: 'osm-n4996785696', country: 'FR', name: 'Playin Annecy', address: '39 Rue Sommeiller, Annecy, 74000', url: 'https://www.play-in.com/fr/evenements/2/annecy' },
  { id: 'osm-n10673476853', country: 'AU', name: 'Good Games', address: '21 Liege Street, WA 6107', url: 'https://events.goodgames.com.au/venue/good-games-cannington/' },
  { id: 'osm-n6479663742', country: 'AU', name: 'Good Games', address: '3 Goddard Street, 4a, WA 6168', url: 'https://events.goodgames.com.au/venue/good-games-rockingham/' },
];
const calendarByStore = new Map(STORE_CALENDARS.map((entry) => [entry.id, entry]));

/** Fail closed if a branch moves or changes hands. An approved calendar wins. */
function withStoreCalendar(row) {
  if (row.source !== 'osm' || row.events_url) return row;
  const match = calendarByStore.get(row.id);
  if (!match || match.name !== row.name || match.address !== row.address || match.country !== row.country) return row;
  return { ...row, events_url: match.url };
}

/** A row object as the file's array, trailing nulls left off. */
export function rowArray(row) {
  const a = FIELDS.map((f) => (row[f] === undefined ? null : row[f]));
  while (a.length && a[a.length - 1] === null) a.pop();
  return a;
}

/**
 * The file. `previous` is the file the site has (or null): when its rows
 * and everything else but `updated` are the same, its `updated` is kept,
 * so the file is byte for byte the same and the workflow commits nothing.
 */
export function shopsFile(rows, today, previous = null) {
  const body = {
    v: SHOPS_FORMAT,
    updated: today,
    credit: OSM_CREDIT,
    credit_url: OSM_CREDIT_URL,
    license: 'ODbL-1.0',
    tz_credit: TZ_CREDIT,
    fields: FIELDS,
    formats: FORMATS,
    shops: rows.map((row) => rowArray(withStoreCalendar(row))),
  };
  if (previous && previous.v === SHOPS_FORMAT && typeof previous.updated === 'string' && sameShops(previous, body)) body.updated = previous.updated;
  return body;
}

/** The same file apart from `updated`? */
export function sameShops(a, b) {
  return JSON.stringify({ ...a, updated: null }) === JSON.stringify({ ...b, updated: null });
}

/** The file as written: one row a line, so a weekly diff shows the stores that changed. */
export function shopsText(file) {
  const { shops, ...head } = file;
  const headText = JSON.stringify(head);
  return `${headText.slice(0, -1)},"shops":[\n${shops.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
}

/** Stores per country, most first ("JP" 160 ...), for the run's log. */
export function countByCountry(rows) {
  const n = new Map();
  for (const r of rows) n.set(r.country ?? '??', (n.get(r.country ?? '??') ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

// -------------------------------------------------------------------- zip

/** One file out of a zip archive (stored or deflated, no zip64), as a Buffer. inflateRaw is node:zlib's inflateRawSync. */
export function readZipEntry(buf, name, inflateRaw) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const names = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip directory');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const entry = buf.toString('utf8', p + 46, p + 46 + nameLen);
    names.push(entry);
    if (entry === name || (name === null && !entry.endsWith('/'))) {
      if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error('bad zip entry');
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return inflateRaw(data);
      throw new Error(`zip method ${method}`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`${name} is not in the zip (${names.join(', ')})`);
}
