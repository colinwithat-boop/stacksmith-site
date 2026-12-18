// The pure part of the card price history build (scripts/build-history.mjs):
// how MTGJSON's AllPrices file is read one card at a time, which of its
// price lists become the history's series, how a series is packed small,
// and the files' layout. No network, no files: checked by
// scripts/history-data-check.mjs. The yen history (scripts/jp-history-data.mjs)
// packs its series the same way (encodeSeries, decodeSeries).
//
// MTGJSON's AllPrices (https://mtgjson.com/api/v5/AllPrices.json.gz, MIT,
// ~150 MB gzipped, ~1.3 GB unpacked, rebuilt nightly around 06:15 UTC) is
//   {"meta": {"date", "version"}, "data": {<MTGJSON uuid>: {"paper": {<provider>:
//     {"currency": "USD", "retail": {"normal" | "foil" | "etched": {"2026-12-17": 4.64, ...}},
//      "buylist": {...}}}, "mtgo": {...}}}}
// with about 90 days of dates (a day MTGJSON did not build is missing for
// every card). The history keeps seven retail series per printing:
// TCGplayer normal, foil and etched (dollars), Cardmarket normal and foil
// (euros) and Card Kingdom normal and foil (dollars), in cents. Other
// providers (cardsphere, manapool, ...) and the buylists are left out.

/** The files' layout version. */
export const FORMAT = 1;

/**
 * MTGJSON's notice, which its MIT licence asks to go with every copy of its
 * data (https://mtgjson.com/license/, read 2026-12-18): in each file's head
 * as `credit`, `credit_url` and `license`, as shops/latest.json carries
 * OpenStreetMap's. The app shows it with the trend.
 */
export const MTGJSON_CREDIT = 'Prices from MTGJSON (https://mtgjson.com). Copyright © 2018 – Present, Zach Halpern. MIT License.';
export const MTGJSON_CREDIT_URL = 'https://mtgjson.com/license/';
const CREDIT_HEAD = `"credit":${JSON.stringify(MTGJSON_CREDIT)},"credit_url":${JSON.stringify(MTGJSON_CREDIT_URL)},"license":"MIT"`;

/** The series, in the rows' order: [name, MTGJSON provider, finish, currency]. */
export const SERIES = [
  ['tcg', 'tcgplayer', 'normal', 'USD'],
  ['tcg_foil', 'tcgplayer', 'foil', 'USD'],
  ['tcg_etched', 'tcgplayer', 'etched', 'USD'],
  ['cm', 'cardmarket', 'normal', 'EUR'],
  ['cm_foil', 'cardmarket', 'foil', 'EUR'],
  ['ck', 'cardkingdom', 'normal', 'USD'],
  ['ck_foil', 'cardkingdom', 'foil', 'USD'],
];

/** The calendar days the history covers, ending on MTGJSON's date (its ~90 days, both ends in). */
export const WINDOW_DAYS = 91;

const DAY_MS = 86_400_000;

/** A "YYYY-MM-DD" date as a day number (days since 1970-01-01, UTC), or NaN. */
export function dayNumber(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

/** A day number as "YYYY-MM-DD". */
export function dayDate(day) {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/**
 * A scanner for one JSON document of the shape {..., "data": {<key>:
 * {...}, ...}}, fed text in pieces of any size: `onEntry(key, text)` is
 * called with each entry under "data" as its own JSON text, so a file of a
 * gigabyte is never held whole. Strings (and the escapes in them) are
 * respected; any other top-level key ("meta") is skipped. `end()` throws
 * when the document stopped early.
 */
export function entryScanner(onEntry) {
  let buf = '';
  let i = 0;
  let depth = 0;
  let inString = false;
  let escape = false;
  let strStart = -1;
  let lastString = null;
  let inData = false;
  let entryStart = -1;
  let entryKey = null;
  let entries = 0;
  const scan = () => {
    const n = buf.length;
    for (; i < n; i++) {
      const c = buf.charCodeAt(i);
      if (inString) {
        if (escape) escape = false;
        else if (c === 92) escape = true;
        else if (c === 34) {
          inString = false;
          // Keys (and values) outside an entry: "meta", "data", an entry's key.
          if (entryStart < 0) lastString = JSON.parse(buf.slice(strStart, i + 1));
        }
        continue;
      }
      if (c === 34) {
        inString = true;
        strStart = i;
      } else if (c === 123 || c === 91) {
        depth++;
        if (depth === 2 && c === 123 && lastString === 'data') inData = true;
        else if (depth === 3 && inData && c === 123) {
          entryStart = i;
          entryKey = lastString;
        }
      } else if (c === 125 || c === 93) {
        if (depth === 3 && entryStart >= 0) {
          onEntry(entryKey, buf.slice(entryStart, i + 1));
          entries++;
          entryStart = -1;
        }
        if (depth === 2 && inData) inData = false;
        depth--;
        if (depth < 0) throw new Error('unbalanced JSON');
      }
    }
    // Keep only what is still needed: the entry being read, or the string
    // being read (a key that runs over the piece's end).
    const keep = entryStart >= 0 ? entryStart : inString ? strStart : i;
    if (keep > 0) {
      buf = buf.slice(keep);
      i -= keep;
      if (entryStart >= 0) entryStart -= keep;
      strStart -= keep;
    }
  };
  return {
    push(text) {
      buf += text;
      scan();
    },
    end() {
      if (depth !== 0 || inString) throw new Error('the JSON ended early');
      return entries;
    },
  };
}

/** The "meta" object's date and version from the start of an AllPrices text, or null. */
export function metaOf(head) {
  const m = String(head).match(/"meta"\s*:\s*\{\s*"date"\s*:\s*"([^"]+)"\s*,\s*"version"\s*:\s*"([^"]+)"/);
  return m ? { date: m[1], version: m[2] } : null;
}

/**
 * One card's series from its AllPrices entry: an array of SERIES.length
 * cells, each null or an Int32Array of `days` cents (-1 where there is no
 * price), day 0 being `fromDay`. A provider whose currency is not the one
 * the series expects is left out and counted in `stats.currency`.
 */
export function seriesOf(entry, fromDay, days, stats = null) {
  const out = new Array(SERIES.length).fill(null);
  const paper = entry && entry.paper;
  if (!paper || typeof paper !== 'object') return out;
  for (let s = 0; s < SERIES.length; s++) {
    const [, provider, finish, currency] = SERIES[s];
    const list = paper[provider];
    if (!list || typeof list !== 'object') continue;
    const points = list.retail && list.retail[finish];
    if (!points || typeof points !== 'object') continue;
    if (list.currency !== currency) {
      if (stats) stats.currency = (stats.currency ?? 0) + 1;
      continue;
    }
    let cells = null;
    for (const [date, value] of Object.entries(points)) {
      const d = dayNumber(date) - fromDay;
      if (!(d >= 0 && d < days)) continue;
      const cents = Math.round(Number(value) * 100);
      if (!Number.isFinite(cents) || cents <= 0) continue;
      if (!cells) cells = new Int32Array(days).fill(-1);
      cells[d] = cents;
    }
    out[s] = cells;
  }
  return out;
}

/** How many days of a series carry a price. */
export function pointsOf(cells) {
  if (!cells) return 0;
  let n = 0;
  for (const v of cells) if (v >= 0) n++;
  return n;
}

/**
 * Merges a card's series into what is held for its Scryfall printing:
 * several MTGJSON uuids can name one printing (a double-faced card's
 * faces, a meld pair). Per series the one with more days priced wins, a
 * tie the smaller uuid, so the result never depends on the file's order.
 * `held` is {uuids: [uuid per series], cells: [cells per series]} or null.
 */
export function mergeSeries(held, uuid, cells) {
  const out = held ?? { uuids: new Array(SERIES.length).fill(null), cells: new Array(SERIES.length).fill(null) };
  for (let s = 0; s < cells.length; s++) {
    const c = cells[s];
    if (!c) continue;
    const have = out.cells[s];
    const n = pointsOf(c);
    const m = pointsOf(have);
    if (!have || n > m || (n === m && uuid < out.uuids[s])) {
      out.cells[s] = c;
      out.uuids[s] = uuid;
    }
  }
  return out;
}

/**
 * A series packed small: [first, value, delta, delta, ...] where `first`
 * is the position on the file's date axis of the first price, `value`
 * that price, and each later position the change from the last price
 * given, or null for no price that day; trailing nulls are dropped. Null
 * when there is no price at all. `values` holds numbers or null per
 * position.
 */
export function encodeSeries(values) {
  let first = -1;
  for (let k = 0; k < values.length; k++) {
    if (values[k] !== null && values[k] !== undefined) {
      first = k;
      break;
    }
  }
  if (first < 0) return null;
  const out = [first, values[first]];
  let last = values[first];
  for (let k = first + 1; k < values.length; k++) {
    const v = values[k];
    if (v === null || v === undefined) out.push(null);
    else {
      out.push(v - last);
      last = v;
    }
  }
  while (out.length > 2 && out[out.length - 1] === null) out.pop();
  return out;
}

/** A packed series back as `length` numbers or nulls (encodeSeries' opposite). */
export function decodeSeries(cell, length) {
  const out = new Array(length).fill(null);
  if (!Array.isArray(cell) || cell.length < 2) return out;
  const first = Number(cell[0]);
  let last = Number(cell[1]);
  if (!(first >= 0 && first < length)) return out;
  out[first] = last;
  for (let k = 2; k < cell.length; k++) {
    const p = first + k - 1;
    if (p >= length) break;
    if (cell[k] === null) continue;
    last += Number(cell[k]);
    out[p] = last;
  }
  return out;
}

/**
 * One set's history file from its printings: `cards` maps a Scryfall id
 * to its cells (Int32Array per series or null, day 0 = fromDay). The date
 * axis is every day any of the set's printings has a price on, so a day
 * MTGJSON skipped costs nothing; each row is [scryfall id, series...].
 */
export function setHistory(cards, fromDay) {
  const used = new Set();
  for (const series of cards.values()) for (const c of series) if (c) for (let d = 0; d < c.length; d++) if (c[d] >= 0) used.add(d);
  const axis = [...used].sort((a, b) => a - b);
  const rows = [];
  for (const [id, series] of cards) {
    const row = [id];
    let any = false;
    for (const c of series) {
      const packed = c ? encodeSeries(axis.map((d) => (c[d] >= 0 ? c[d] : null))) : null;
      if (packed) any = true;
      row.push(packed);
    }
    if (any) rows.push(row);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { dates: axis.map((d) => dayDate(fromDay + d)), rows };
}

/** A set's history file's text: one row a line. */
export function historySetBody({ set, updated, dates, rows }) {
  const head = `{"v":${FORMAT},"set":${JSON.stringify(set)},"updated":"${updated}","source":"mtgjson",${CREDIT_HEAD},"series":${JSON.stringify(SERIES.map((s) => s[0]))},"currency":${JSON.stringify(SERIES.map((s) => s[3]))},"unit":"cents","dates":${JSON.stringify(dates)},"count":${rows.length},"rows":[`;
  return `${head}\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
}

/** The history index's text: [set, printings, bytes] per set file, by set code. */
export function historyIndexBody({ updated, version, from, to, sets }) {
  const sorted = [...sets].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const count = sorted.reduce((n, s) => n + s[1], 0);
  return `{"v":${FORMAT},"updated":"${updated}","source":"mtgjson",${CREDIT_HEAD},"mtgjson":${JSON.stringify(version)},"from":"${from}","to":"${to}","series":${JSON.stringify(SERIES.map((s) => s[0]))},"currency":${JSON.stringify(SERIES.map((s) => s[3]))},"count":${count},"sets":[\n${sorted.map((s) => JSON.stringify(s)).join(',\n')}\n]}\n`;
}
