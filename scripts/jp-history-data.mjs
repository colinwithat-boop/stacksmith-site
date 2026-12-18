// The pure part of the yen price history build (scripts/build-jp-history.mjs):
// a rolling 90-day history of what each printing sells for in Japan, one
// point per shop read, kept by reading the published files back and adding
// the day's prices from japan/cards.json (stateless: it starts empty and
// grows a day at a time). No network, no files: checked by
// scripts/jp-history-data-check.mjs.
//
// A point is the cheapest NM price IN STOCK across the Japanese shops
// (japan/cards.json, scripts/japan-data.mjs), per language and finish, so
// six cells per printing: ja, ja_foil, ja_etched, en, en_foil, en_etched;
// a cell out of stock (or not listed) that day has no point. The day is
// the date (UTC) of japan/cards.json's `scraped`, the newest shop read, so
// a run that publishes the same shop files again adds nothing.

import { dayDate, dayNumber, decodeSeries, encodeSeries } from './history-data.mjs';

/** The files' layout version. */
export const FORMAT = 1;
/** The cells, in the rows' order (japan/cards.json's cells 1 to 6). */
export const CELLS = ['ja', 'ja_foil', 'ja_etched', 'en', 'en_foil', 'en_etched'];
/** The calendar days kept, ending on the newest point. */
export const WINDOW_DAYS = 90;

/**
 * A japan/cards.json row's in-stock yen per cell: an array of CELLS.length
 * prices or nulls. The row is [id, ja, ja_foil, ja_etched, en, en_foil,
 * en_etched, product, shop, stock, ...], `stock` the in-stock bitmask.
 */
export function inStockCells(row) {
  const mask = Number(row[9]);
  const out = new Array(CELLS.length).fill(null);
  if (!Number.isFinite(mask)) return out;
  for (let i = 0; i < CELLS.length; i++) {
    const price = row[1 + i];
    if ((mask & (1 << i)) !== 0 && typeof price === 'number' && price > 0) out[i] = price;
  }
  return out;
}

/**
 * The new history. `live` maps a set code to its parsed live file (empty
 * on a first run); `today` maps a Scryfall id to its in-stock cells
 * (inStockCells) for `date` ("YYYY-MM-DD"); `setOf` maps a Scryfall id to
 * its set today (a printing keeps the set its live file had when it is
 * not there). The day's points replace any the live files have for the
 * same date (a second shop read that day); a printing the live files have
 * and today has not gets no point today. Days older than WINDOW_DAYS
 * before the newest are dropped, and so is a printing left with no point.
 * Returns {dates, sets: Map(set -> rows)}, a row [scryfall id, cell x 6]
 * with each cell null or packed (history-data.mjs encodeSeries) over
 * `dates`.
 */
export function appendDay({ live, today, date, setOf }) {
  const day = dayNumber(date);
  if (!Number.isFinite(day)) throw new Error(`${date} is not a date`);
  const days = new Set([day]);
  for (const file of live.values()) for (const d of file.dates ?? []) if (Number.isFinite(dayNumber(d))) days.add(dayNumber(d));
  const newest = Math.max(...days);
  const axis = [...days].filter((d) => d > newest - WINDOW_DAYS).sort((a, b) => a - b);
  const at = new Map(axis.map((d, k) => [d, k]));
  const cards = new Map();
  const card = (id, set) => {
    let c = cards.get(id);
    if (!c) cards.set(id, (c = { set, cells: CELLS.map(() => new Array(axis.length).fill(null)) }));
    return c;
  };
  for (const [set, file] of live) {
    const positions = (file.dates ?? []).map((d) => at.get(dayNumber(d)));
    for (const row of file.rows ?? []) {
      const c = card(row[0], set);
      for (let i = 0; i < CELLS.length; i++) {
        const values = decodeSeries(row[1 + i], positions.length);
        for (let k = 0; k < values.length; k++) if (values[k] !== null && positions[k] !== undefined) c.cells[i][positions[k]] = values[k];
      }
    }
  }
  const slot = at.get(day);
  if (slot === undefined) throw new Error(`${date} is older than the ${WINDOW_DAYS} days the history keeps`);
  for (const c of cards.values()) for (const cell of c.cells) cell[slot] = null;
  for (const [id, cells] of today) {
    const c = card(id, setOf.get(id) ?? null);
    for (let i = 0; i < CELLS.length; i++) c.cells[i][slot] = cells[i];
  }
  const sets = new Map();
  for (const [id, c] of cards) {
    const set = setOf.get(id) ?? c.set;
    if (!set) continue;
    const packed = c.cells.map(encodeSeries);
    if (!packed.some(Boolean)) continue;
    let rows = sets.get(set);
    if (!rows) sets.set(set, (rows = []));
    rows.push([id, ...packed]);
  }
  for (const rows of sets.values()) rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { dates: axis.map(dayDate), sets };
}

/** A set's yen history file's text: one printing a line. */
export function jpSetBody({ set, updated, scraped, dates, rows }) {
  return `{"v":${FORMAT},"set":${JSON.stringify(set)},"updated":"${updated}","source":"japan","currency":"JPY","scraped":"${scraped}","series":${JSON.stringify(CELLS)},"dates":${JSON.stringify(dates)},"count":${rows.length},"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
}

/** The yen history index's text: [set, printings, bytes] per set file. */
export function jpIndexBody({ updated, scraped, dates, sets }) {
  const sorted = [...sets].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const count = sorted.reduce((n, s) => n + s[1], 0);
  return `{"v":${FORMAT},"updated":"${updated}","source":"japan","currency":"JPY","scraped":"${scraped}","series":${JSON.stringify(CELLS)},"from":"${dates[0]}","to":"${dates[dates.length - 1]}","days":${dates.length},"count":${count},"sets":[\n${sorted.map((s) => JSON.stringify(s)).join(',\n')}\n]}\n`;
}
