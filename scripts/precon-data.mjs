// Every paper preconstructed deck, for the Stacksmith app's Precons browser
// (the Decks tab): the pure part of the precon build in
// scripts/build-sealed.mjs, checked by scripts/precon-data-check.mjs on the
// fixtures in scripts/fixtures/precons/. Everything here works on MTGJSON's
// data (https://mtgjson.com, MIT): SetList.json's decks (each with its
// boards of { uuid, count, isFoil, isEtched }), the card and token
// identifiers (uuid -> Scryfall id) and csv/cards.csv's colorIdentity.
//
// The files (README, precons/):
//   precons/index.json         every deck, newest first, and every set with decks
//   precons/sets/set-<CODE>.json  one set's decks, board by board
// A card is [scryfallId, count, finish] (finish 0 nonfoil, 1 foil, 2 etched,
// as the sealed files). No prices and no build time: `updated` is the
// MTGJSON date of the last build that changed the file's content, carried
// over otherwise (stampFile), so the files change only when MTGJSON's decks
// do, and the sealed workflow commits them only then.

import { contentHash, deckKey, finishCode, parseCsvLine } from './sealed-data.mjs';

export const PRECON_FORMAT = 1;

/**
 * MTGJSON's notice, which its MIT licence asks to go with every copy of its
 * data (https://mtgjson.com/license/, read 2026-12-18): in the index's and
 * each set file's head as `credit`, `credit_url` and `license`, as
 * shops/latest.json carries OpenStreetMap's. The app shows it in the Precons
 * browser.
 */
export const PRECON_CREDIT = 'Deck lists from MTGJSON (https://mtgjson.com). Copyright © 2018 – Present, Zach Halpern. MIT License.';
export const PRECON_CREDIT_URL = 'https://mtgjson.com/license/';
const CREDIT = { credit: PRECON_CREDIT, credit_url: PRECON_CREDIT_URL, license: 'MIT' };

/** The boards a deck file can carry, in the order they are written. */
export const PRECON_BOARDS = ['commander', 'mainBoard', 'sideBoard', 'planes', 'schemes', 'displayCommander', 'tokens'];

/**
 * The boards a player plays with. A card of one of these that does not
 * resolve to a Scryfall id leaves the whole deck out (a saved precon is
 * never a card short); one of the others (a token, the oversized display
 * commander) is only dropped.
 */
const PLAYED_BOARDS = ['commander', 'mainBoard', 'sideBoard', 'planes', 'schemes'];

/**
 * MTGJSON deck types that exist only online, though most sit in paper sets
 * (checked 2026-12-18 on MTGJSON 5.3.0+20261217): the MTGO redemption lists
 * (a whole set's cards, sold as the box_set/mtgo_redemption product), Arena's
 * starter, promotional and Historic Brawl decks (no sealed product, and
 * cards printed only on Arena among them), MTGO's theme, commander and duel
 * decks and the Shandalar enemy decks. "Arena Starter Kit" is not here: it
 * is a paper product (multiple_decks/two_player_starter) with two decks.
 */
export const ONLINE_DECK_TYPES = new Set([
  'MTGO Redemption',
  'MTGO Theme Deck',
  'MTGO Commander Deck',
  'MTGO Duel Deck',
  'Arena Starter Deck',
  'Arena Promotional Deck',
  'Historic Brawl Precon Deck',
  'Shandalar Enemy Deck',
]);

/**
 * Whether a deck is a paper one. Online: a deck of an online-only set, a
 * type above, or a new type that names an online game (MTGO, Arena,
 * Historic Brawl, Shandalar) unless a paper sealed product holds it (as
 * the Arena Starter Kit's decks are). `productSubtype(uuid)` gives a
 * product's MTGJSON subtype, or undefined when it is not listed.
 */
export function isPaperDeck(set, deck, productSubtype) {
  if (set.isOnlineOnly) return false;
  const type = String(deck.type ?? '');
  if (ONLINE_DECK_TYPES.has(type)) return false;
  if (/\b(MTGO|Arena|Historic Brawl|Shandalar)\b/.test(type)) {
    return (deck.sealedProductUuids ?? []).some((u) => {
      const sub = productSubtype(u);
      return sub !== undefined && sub !== 'mtgo_redemption';
    });
  }
  return true;
}

/** WUBRG letters from MTGJSON's colorIdentity field ("B, G", "G,W", ''): 'BG', 'WG', ''. */
export function identityLetters(field) {
  const have = new Set(String(field ?? '').toUpperCase().split(/[^A-Z]+/).filter(Boolean));
  return ['W', 'U', 'B', 'R', 'G'].filter((c) => have.has(c)).join('');
}

/**
 * A CSV record joiner for files whose quoted fields hold line breaks
 * (csv/cards.csv: a card's text runs over several lines, 286,503 lines for
 * 116,167 cards). push(line) takes one physical line (its \r taken off) and
 * returns the record once its quotes balance, else null; a doubled quote
 * inside a field keeps the count even. end() returns what is left (null
 * when nothing), and throws on an unterminated record.
 */
export function csvRecordJoiner() {
  let pending = null;
  let quotes = 0;
  return {
    push(line) {
      const l = line.replace(/\r$/, '');
      if (pending === null && l === '') return null;
      pending = pending === null ? l : `${pending}\n${l}`;
      for (let k = l.indexOf('"'); k >= 0; k = l.indexOf('"', k + 1)) quotes++;
      if (quotes % 2) return null;
      const out = pending;
      pending = null;
      quotes = 0;
      return out;
    },
    end() {
      if (pending !== null && quotes % 2) throw new Error(`unterminated quote at the end: ${pending.slice(0, 80)}`);
      const out = pending;
      pending = null;
      return out;
    },
  };
}

/**
 * Reads csv/cards.csv's records (from csvRecordJoiner) into uuid -> WUBRG
 * identity, for the uuids in `wanted` only. A record whose field count is
 * not the header's throws: a mis-joined record would give wrong colors.
 */
export function identityReader(wanted) {
  let header = null;
  let uuidAt = -1;
  let identityAt = -1;
  const out = new Map();
  return {
    out,
    take(record) {
      if (record === null) return;
      const fields = parseCsvLine(record);
      if (!header) {
        header = fields;
        uuidAt = header.indexOf('uuid');
        identityAt = header.indexOf('colorIdentity');
        if (uuidAt < 0 || identityAt < 0) throw new Error('cards.csv: no uuid or colorIdentity column');
        return;
      }
      if (fields.length !== header.length) throw new Error(`cards.csv: ${fields.length} fields, header has ${header.length}: ${record.slice(0, 80)}`);
      if (wanted.has(fields[uuidAt])) out.set(fields[uuidAt], identityLetters(fields[identityAt]));
    },
  };
}

/** A lookup of a sealed product's MTGJSON subtype by its uuid, over the set list (undefined: not listed). */
export function productSubtypes(setList) {
  const subtypes = new Map();
  for (const set of setList) for (const p of set.sealedProduct ?? []) subtypes.set(p.uuid, p.subtype ?? null);
  return (uuid) => subtypes.get(uuid);
}

/** The uuids whose color identity a deck row needs: the commanders' and the main deck's, of paper decks. */
export function identityUuids(setList) {
  const productSubtype = productSubtypes(setList);
  const out = new Set();
  for (const set of setList)
    for (const deck of set.decks ?? []) {
      if (!isPaperDeck(set, deck, productSubtype)) continue;
      for (const board of ['commander', 'mainBoard']) for (const card of deck[board] ?? []) out.add(card.uuid);
    }
  return out;
}

/**
 * One board as [[scryfallId, count, finish], ...], merged by card and
 * finish and sorted by id then finish (stable across MTGJSON's reorderings).
 * Returns { cards, missing } with the count of entries that did not resolve.
 */
export function boardTuples(entries, idOf) {
  const totals = new Map();
  let missing = 0;
  for (const card of entries ?? []) {
    const id = idOf(card.uuid);
    if (!id) {
      missing++;
      continue;
    }
    const key = `${id}|${finishCode(card)}`;
    totals.set(key, (totals.get(key) ?? 0) + Number(card.count ?? 1));
  }
  const cards = [...totals.entries()]
    .map(([key, n]) => {
      const [id, f] = key.split('|');
      return [id, n, Number(f)];
    })
    .sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[2] - y[2]));
  return { cards, missing };
}

/**
 * A deck's boards as written in its set file: only the boards that hold a
 * card, in PRECON_BOARDS order, then `sealed`, the MTGJSON uuids of the
 * sealed products that hold it (the sealed set files' product ids), when
 * any. `sealedIds`, when given, is the set of product ids the sealed set
 * files carry (their products and refs): a product the sealed build leaves
 * out (a Japanese-language Duel Deck, a product it cannot value) is not
 * named, so every id in `sealed` resolves in sealed/. Returns { deck,
 * dropped, unlisted } or { skip: 'unresolved' | 'empty' }: a played card
 * that does not resolve, or no played card at all (a Secret Lair drop of
 * tokens only).
 */
export function deckBoards(deck, idOf, sealedIds = null) {
  const out = {};
  let dropped = 0;
  let played = 0;
  for (const board of PRECON_BOARDS) {
    const { cards, missing } = boardTuples(deck[board], idOf);
    if (missing) {
      if (PLAYED_BOARDS.includes(board)) return { skip: 'unresolved' };
      dropped += missing;
    }
    if (!cards.length) continue;
    out[board] = cards;
    if (PLAYED_BOARDS.includes(board)) played += cards.length;
  }
  if (!played) return { skip: 'empty' };
  const named = [...new Set(deck.sealedProductUuids ?? [])];
  const sealed = (sealedIds ? named.filter((u) => sealedIds.has(u)) : named).sort();
  if (sealed.length) out.sealed = sealed;
  return { deck: out, dropped, unlisted: named.length - sealed.length };
}

/** Cards a player gets as the deck: the commanders' and the main deck's counts. */
export function deckCount(boards) {
  let n = 0;
  for (const board of ['commander', 'mainBoard']) for (const [, count] of boards[board] ?? []) n += count;
  return n;
}

/**
 * A deck's color identity as WUBRG letters: its commanders' (a partner or a
 * background in the command zone counts), else the union over its main deck
 * (basic lands count, as Scryfall and MTGJSON give a Forest G). null when no
 * card's identity is known. `identityOf(uuid)` gives letters or undefined.
 */
export function deckIdentity(deck, identityOf) {
  const cards = deck.commander?.length ? deck.commander : deck.mainBoard ?? [];
  const have = new Set();
  let known = 0;
  for (const card of cards) {
    const letters = identityOf(card.uuid);
    if (letters === undefined || letters === null) continue;
    known++;
    for (const c of letters) have.add(c);
  }
  if (!known) return null;
  return ['W', 'U', 'B', 'R', 'G'].filter((c) => have.has(c)).join('');
}

/** The commanders' Scryfall ids, in the deck's order, each once. */
export function commanderIds(deck, idOf) {
  const out = [];
  for (const card of deck.commander ?? []) {
    const id = idOf(card.uuid);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Newest first, then set code, then name. */
export function compareRows(a, b) {
  const [da, db] = [a[4] ?? '', b[4] ?? ''];
  if (da !== db) return da < db ? 1 : -1;
  if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1;
  return a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0;
}

/**
 * Every paper deck of `setList` (MTGJSON's SetList data): returns
 *   rows: index rows [id, set, name, type, date, commanders, identity, count],
 *         newest first;
 *   sets: Map code -> { code, name, released, decks: { id: boards } } (by code);
 *   counts: { kept, online, empty, unresolved, duplicate, dropped, noIdentity, unlisted, byType }.
 * The id is the sealed files' deck key, 'SET/Deck name' (deckKey). A second
 * deck of one key in a set is left out, as the sealed build does.
 * `sealedIds`: the product ids the sealed set files carry (deckBoards);
 * `unlisted` counts the product ids left out of `sealed` for it.
 */
export function buildPrecons(setList, idOf, identityOf, { sealedIds = null } = {}) {
  const productSubtype = productSubtypes(setList);
  const counts = { kept: 0, online: 0, empty: 0, unresolved: 0, duplicate: 0, dropped: 0, noIdentity: 0, unlisted: 0, byType: {} };
  const skipped = { empty: [], unresolved: [] };
  const rows = [];
  const sets = new Map();
  for (const set of setList) {
    const code = String(set.code).toUpperCase();
    for (const deck of set.decks ?? []) {
      if (!isPaperDeck(set, deck, productSubtype)) {
        counts.online++;
        continue;
      }
      const id = deckKey(code, deck.name);
      const entry = sets.get(code);
      if (entry?.decks[id]) {
        counts.duplicate++;
        continue;
      }
      const built = deckBoards(deck, idOf, sealedIds);
      if (built.skip) {
        counts[built.skip]++;
        skipped[built.skip].push(id);
        continue;
      }
      counts.dropped += built.dropped;
      counts.unlisted += built.unlisted;
      const identity = deckIdentity(deck, identityOf);
      if (identity === null) counts.noIdentity++;
      const type = deck.type ?? null;
      counts.byType[type] = (counts.byType[type] ?? 0) + 1;
      counts.kept++;
      rows.push([id, code, deck.name, type, deck.releaseDate ?? set.releaseDate ?? null, commanderIds(deck, idOf), identity, deckCount(built.deck)]);
      if (!entry) sets.set(code, { code, name: set.name, released: set.releaseDate ?? null, decks: { [id]: built.deck } });
      else entry.decks[id] = built.deck;
    }
  }
  rows.sort(compareRows);
  for (const entry of sets.values()) {
    const sorted = {};
    for (const id of Object.keys(entry.decks).sort()) sorted[id] = entry.decks[id];
    entry.decks = sorted;
  }
  return { rows, sets: new Map([...sets.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))), counts, skipped };
}

/**
 * A file's content stamped for writing: { v, updated, ...content, h }, `h`
 * the contentHash of { v, ...content }. `updated` is the previous file's
 * when its `h` is the same (nothing changed), else `date` (MTGJSON's build
 * date, never the clock), so an unchanged file is written byte for byte as
 * it was. `previousBody` is the file's text on disk, or null.
 */
export function stampFile(content, previousBody, date) {
  const h = contentHash({ v: PRECON_FORMAT, ...content });
  let updated = date;
  if (previousBody) {
    try {
      const prev = JSON.parse(previousBody);
      if (prev?.h === h && typeof prev.updated === 'string') updated = prev.updated;
    } catch {
      // An unreadable file is replaced.
    }
  }
  return { v: PRECON_FORMAT, updated, ...content, h };
}

/** A set file's name: set-CON.json, never CON.json (a device name Windows will not make a file of). */
export const preconFileName = (code) => `set-${code}.json`;

/** A set file's content (unstamped). */
export function preconSetContent(entry) {
  return { ...CREDIT, code: entry.code, name: entry.name, released: entry.released, decks: entry.decks };
}

/**
 * The index's content (unstamped): sets [code, name, released, decks, h]
 * newest deck first, and the deck rows. `hashes` maps a code to its set
 * file's h.
 */
export function preconIndexContent(rows, sets, hashes) {
  const newest = new Map();
  for (const r of rows) if (!newest.has(r[1])) newest.set(r[1], r[4] ?? '');
  const setRows = [...sets.values()]
    .map((s) => [s.code, s.name, s.released, Object.keys(s.decks).length, hashes.get(s.code)])
    .sort((a, b) => {
      const [na, nb] = [newest.get(a[0]) ?? '', newest.get(b[0]) ?? ''];
      if (na !== nb) return na < nb ? 1 : -1;
      return a[0] < b[0] ? -1 : 1;
    });
  return { ...CREDIT, sets: setRows, decks: rows };
}

/** The index's text: one set or deck per line, so a day's change reads as a short diff. */
export function preconIndexBody(stamped) {
  const { v, updated, credit, credit_url, license, sets, decks, h } = stamped;
  return (
    `{"v":${JSON.stringify(v)},"updated":${JSON.stringify(updated)},` +
    `"credit":${JSON.stringify(credit)},"credit_url":${JSON.stringify(credit_url)},"license":${JSON.stringify(license)},"sets":[\n` +
    sets.map((s) => JSON.stringify(s)).join(',\n') +
    `\n],"decks":[\n` +
    decks.map((d) => JSON.stringify(d)).join(',\n') +
    `\n],"h":${JSON.stringify(h)}}\n`
  );
}

/** A set file's text: one line. */
export const preconSetBody = (stamped) => JSON.stringify(stamped) + '\n';

/**
 * Every precon file's text by its path under precons/ ('sets/set-DSC.json',
 * ..., then 'index.json'), from buildPrecons' result. `previous(path)` gives
 * that file's text as it is now (null when there is none), whose `updated`
 * an unchanged file keeps; `date` is MTGJSON's build date (Meta.json).
 */
export function renderPrecons({ rows, sets }, previous, date) {
  const files = new Map();
  const hashes = new Map();
  for (const entry of sets.values()) {
    const file = `sets/${preconFileName(entry.code)}`;
    const stamped = stampFile(preconSetContent(entry), previous(file), date);
    files.set(file, preconSetBody(stamped));
    hashes.set(entry.code, stamped.h);
  }
  files.set('index.json', preconIndexBody(stampFile(preconIndexContent(rows, sets, hashes), previous('index.json'), date)));
  return files;
}
