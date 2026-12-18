// The pure part of the shop listings build (scripts/build-listings.mjs):
// every copy the Japanese shops list for a printing (shop, language,
// condition, finish, yen, stock, product id) with the price at the shop's
// previous build, per Scryfall set, for the app's card page (its Stores
// tab: each shop's copies, the drop since the last read). No network, no
// files: checked by scripts/listings-data-check.mjs.
//
// The shop builds (scripts/build-hareruya.mjs, build-bigweb.mjs) write a
// work file beside the site when they really read the shop (never when
// they publish the live files again): the documents they already
// downloaded, no request more (hareruya-data.mjs and bigweb-data.mjs
// listingsOf). The listings build merges those with the live listings
// files: a shop read this run gives its rows anew, each with `prev`, the
// price the live file had for the same listing; a shop not read this run
// keeps its live rows as they are.

/** The files' layout version. */
export const FORMAT = 1;

/** The shops, in the files' order (a listing's first cell is its place here), and what their stock cell is. */
export const SHOPS = ['hareruya', 'bigweb'];
export const STOCK = { hareruya: 'flag', bigweb: 'count' };
/** The finishes (a listing's fourth cell is its place here). */
export const FINISHES = ['nonfoil', 'foil', 'etched'];
/** A listing's cells. */
export const COLS = ['shop', 'lang', 'cond', 'finish', 'price', 'stock', 'product', 'prev'];

// ---- The work file (not published): one shop's listings from its build.

/**
 * A shop's listings as the work file's rows, sorted:
 * [scryfall id, set, lang, cond, finish, price, stock, product]. `setOf`
 * maps a Scryfall id to its set; a listing of a printing with no set is
 * left out.
 */
export function workRows(listings, setOf) {
  const rows = [];
  for (const l of listings) {
    const set = setOf.get(l.id);
    if (!set) continue;
    rows.push([l.id, set, l.lang, l.cond, l.finish, l.price, l.stock, l.product]);
  }
  return rows.sort(compareWork);
}

function compareWork(a, b) {
  for (const i of [0, 2, 4, 3, 5, 7]) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}

/** The work file's text. `scraped` is the shop read's time, the same as the shop's cards.json carries. */
export function workBody({ shop, scraped, built, rows }) {
  return `{"v":${FORMAT},"shop":"${shop}","stock":"${STOCK[shop]}","scraped":"${scraped}","built":"${built}","count":${rows.length},"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
}

/**
 * Whether a work file belongs to the shop files this run publishes: its
 * shop and its read time are the cards file's (a work file from another
 * run, or a build that stopped before its cards file, is not).
 */
export function isFresh(work, cards, shop) {
  return Boolean(work && cards && work.shop === shop && cards.source === shop && typeof work.scraped === 'string' && work.scraped === cards.scraped && Array.isArray(work.rows));
}

// ---- The merge.

const keyOf = (id, shop, product, lang, cond, finish) => `${id}|${shop}|${product}|${lang}|${cond}|${finish}`;

/**
 * The new listings. `live` maps a set code to its parsed live file (or is
 * empty on a first run); `fresh` maps a shop read this run to its work
 * file ({scraped, rows}). Returns {sets: Map(set -> Map(id -> listings)),
 * counts: {shop: listings}, changed: listings whose price moved}. A fresh
 * shop's listing has `prev` = the live price of the same listing (same
 * printing, shop, product, language, condition and finish), else null;
 * a shop not read this run keeps the live listings as they were.
 */
export function mergeListings({ live, fresh }) {
  const sets = new Map();
  const prevOf = new Map();
  const counts = Object.fromEntries(SHOPS.map((s) => [s, 0]));
  let changed = 0;
  const add = (set, id, listing) => {
    let cards = sets.get(set);
    if (!cards) sets.set(set, (cards = new Map()));
    let list = cards.get(id);
    if (!list) cards.set(id, (list = []));
    list.push(listing);
    counts[SHOPS[listing[0]]]++;
  };
  for (const [set, file] of live) {
    const shops = Array.isArray(file.shops) ? file.shops.map((s) => (typeof s === 'string' ? s : s.name)) : SHOPS;
    for (const row of file.rows ?? []) {
      const id = row[0];
      for (const l of row.slice(1)) {
        const shop = shops[l[0]];
        const at = SHOPS.indexOf(shop);
        if (at < 0) continue;
        if (fresh[shop]) prevOf.set(keyOf(id, shop, l[6], l[1], l[2], l[3]), l[4]);
        else add(set, id, [at, l[1], l[2], l[3], l[4], l[5], l[6], l[7] ?? null]);
      }
    }
  }
  for (const shop of SHOPS) {
    const work = fresh[shop];
    if (!work) continue;
    const at = SHOPS.indexOf(shop);
    for (const [id, set, lang, cond, finish, price, stock, product] of work.rows) {
      const f = FINISHES.indexOf(finish);
      if (f < 0) continue;
      const prev = prevOf.get(keyOf(id, shop, product, lang, cond, f));
      if (prev !== undefined && prev !== price) changed++;
      add(set, id, [at, lang, cond, f, price, stock, product, prev ?? null]);
    }
  }
  return { sets, counts, changed };
}

function compareListing(a, b) {
  for (let i = 0; i < 7; i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}

/** A set's rows, sorted: [scryfall id, listing, listing, ...], each listing as COLS. */
export function setRows(cards) {
  return [...cards]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([id, list]) => [id, ...[...list].sort(compareListing)]);
}

/** The header's shops: name, what the stock cell is, and when the shop was read. */
export function shopsHeader(scraped) {
  return SHOPS.map((name) => ({ name, stock: STOCK[name], scraped: scraped[name] ?? null }));
}

/** A set's listings file's text: one printing a line. */
export function listingsSetBody({ set, updated, scraped, rows }) {
  const listings = rows.reduce((n, r) => n + r.length - 1, 0);
  return `{"v":${FORMAT},"set":${JSON.stringify(set)},"updated":"${updated}","currency":"JPY","shops":${JSON.stringify(shopsHeader(scraped))},"cols":${JSON.stringify(COLS)},"finishes":${JSON.stringify(FINISHES)},"count":${rows.length},"listings":${listings},"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
}

/** The index's text: [set, printings, listings, bytes] per set file. */
export function listingsIndexBody({ updated, scraped, sets }) {
  const sorted = [...sets].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const printings = sorted.reduce((n, s) => n + s[1], 0);
  const listings = sorted.reduce((n, s) => n + s[2], 0);
  return `{"v":${FORMAT},"updated":"${updated}","currency":"JPY","shops":${JSON.stringify(shopsHeader(scraped))},"cols":${JSON.stringify(COLS)},"finishes":${JSON.stringify(FINISHES)},"count":${printings},"listings":${listings},"sets":[\n${sorted.map((s) => JSON.stringify(s)).join(',\n')}\n]}\n`;
}

/** When each shop was read, from the live index (for a shop not read this run). */
export function scrapedOf(index) {
  const out = {};
  for (const s of (index && index.shops) || []) if (s && typeof s.name === 'string') out[s.name] = s.scraped ?? null;
  return out;
}
