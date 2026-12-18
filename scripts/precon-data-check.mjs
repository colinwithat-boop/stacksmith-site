// Checks scripts/precon-data.mjs, the pure part of the precon build, on the
// fixtures in scripts/fixtures/precons/: excerpts of MTGJSON 5.3.0+20261217
// (SetList.json with real decks whose boards are cut short, the identifiers
// and csv/cards.csv rows they name; a cards.csv text field runs over lines
// and holds doubled quotes) and a made-up set ZZZ for the edge cases. Checks
// the CSV record joiner, colors, which decks are paper, boards, commanders,
// counts, the `updated` carry-over, and the rendered files against
// scripts/fixtures/precons/expected/ byte for byte.
//
//   node scripts/precon-data-check.mjs [--write-expected]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PRECON_CREDIT,
  boardTuples,
  buildPrecons,
  csvRecordJoiner,
  deckCount,
  deckIdentity,
  identityLetters,
  identityReader,
  identityUuids,
  isPaperDeck,
  renderPrecons,
  stampFile,
} from './precon-data.mjs';
import { parseCsv } from './sealed-data.mjs';

const FIXTURES = fileURLToPath(new URL('./fixtures/precons/', import.meta.url));
const EXPECTED = path.join(FIXTURES, 'expected');

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log(`ok ${passed} ${name}`);
};

check('color identity letters in WUBRG order', () => {
  assert.equal(identityLetters('B, G'), 'BG');
  assert.equal(identityLetters('G,W'), 'WG');
  assert.equal(identityLetters('R, U, W'), 'WUR');
  assert.equal(identityLetters(''), '');
  assert.equal(identityLetters(undefined), '');
});

check('CSV records: a quoted field over lines, doubled quotes, CRLF, blank lines between', () => {
  const j = csvRecordJoiner();
  const lines = ['a,b\r', '"x', 'y ""q"" z",1\r', '', 'plain,2', '"open'];
  const out = lines.map((l) => j.push(l));
  assert.deepEqual(out, ['a,b', null, '"x\ny ""q"" z",1', null, 'plain,2', null]);
  assert.throws(() => j.end(), /unterminated/);
  const k = csvRecordJoiner();
  k.push('a,b');
  assert.equal(k.end(), null);
});

check('cards.csv reader: only the wanted uuids, a short record refused', () => {
  const r = identityReader(new Set(['u1']));
  r.take('name,colorIdentity,uuid');
  r.take('"Card, One","B, G",u1');
  r.take('Two,W,u2');
  r.take(null);
  assert.deepEqual([...r.out], [['u1', 'BG']]);
  assert.throws(() => r.take('Short,u3'), /fields/);
  assert.throws(() => identityReader(new Set()).take('name,uuid'), /colorIdentity/);
});

check('paper decks: online sets and types out, a paper product keeps an Arena-named kit', () => {
  const sub = (u) => ({ p1: 'two_player_starter', p2: 'mtgo_redemption' })[u];
  const paper = { isOnlineOnly: false };
  assert.equal(isPaperDeck({ isOnlineOnly: true }, { type: 'Theme Deck' }, sub), false);
  for (const type of ['MTGO Redemption', 'Arena Starter Deck', 'Arena Promotional Deck', 'Historic Brawl Precon Deck', 'MTGO Theme Deck', 'Shandalar Enemy Deck'])
    assert.equal(isPaperDeck(paper, { type, sealedProductUuids: ['p1'] }, sub), false, type);
  assert.equal(isPaperDeck(paper, { type: 'Arena Starter Kit', sealedProductUuids: ['p1'] }, sub), true);
  assert.equal(isPaperDeck(paper, { type: 'Arena Something Kit', sealedProductUuids: [] }, sub), false, 'a new online-named type with no product');
  assert.equal(isPaperDeck(paper, { type: 'Arena Something Kit', sealedProductUuids: ['p2'] }, sub), false, 'only a redemption product');
  assert.equal(isPaperDeck(paper, { type: 'Arena Something Kit', sealedProductUuids: ['unknown'] }, sub), false, 'a product not listed');
  for (const type of ['Commander Deck', 'Secret Lair Drop', 'Jumpstart', 'Duel Of The Planeswalkers Deck', 'Bundle Land Pack'])
    assert.equal(isPaperDeck(paper, { type }, sub), true, type);
});

check('a board: merged by card and finish, sorted, finishes 0/1/2, unresolved counted', () => {
  const ids = new Map([['a', 'S-A'], ['a2', 'S-A'], ['b', 'S-B']]);
  const idOf = (u) => ids.get(u) ?? null;
  const { cards, missing } = boardTuples(
    [{ uuid: 'b', count: 1 }, { uuid: 'a', count: 1, isFoil: true }, { uuid: 'a2', count: 2, isFoil: true }, { uuid: 'a', count: 1 }, { uuid: 'b', isEtched: true }, { uuid: 'x', count: 1 }],
    idOf,
  );
  assert.deepEqual(cards, [['S-A', 1, 0], ['S-A', 3, 1], ['S-B', 1, 0], ['S-B', 1, 2]]);
  assert.equal(missing, 1);
});

check("a deck's count and color identity", () => {
  assert.equal(deckCount({ commander: [['c', 1, 1]], mainBoard: [['a', 98, 0], ['b', 1, 0]], sideBoard: [['s', 15, 0]], tokens: [['t', 4, 0]] }), 100);
  const colors = new Map([['cmd1', 'UG'], ['cmd2', 'W'], ['m1', 'R'], ['m2', ''], ['tok', undefined]]);
  const of = (u) => colors.get(u);
  assert.equal(deckIdentity({ commander: [{ uuid: 'cmd1' }, { uuid: 'cmd2' }], mainBoard: [{ uuid: 'm1' }] }, of), 'WUG', 'commanders only');
  assert.equal(deckIdentity({ commander: [], mainBoard: [{ uuid: 'm1' }, { uuid: 'm2' }] }, of), 'R', 'the main deck when no commander');
  assert.equal(deckIdentity({ mainBoard: [{ uuid: 'm2' }] }, of), '', 'colorless');
  assert.equal(deckIdentity({ mainBoard: [{ uuid: 'tok' }] }, of), null, 'nothing known');
});

check('`updated` carried over while the content is the same', () => {
  const first = stampFile({ code: 'X', decks: { a: 1 } }, null, '2026-12-17');
  assert.deepEqual(Object.keys(first), ['v', 'updated', 'code', 'decks', 'h']);
  assert.equal(first.updated, '2026-12-17');
  assert.match(first.h, /^[0-9a-f]{12}$/);
  const same = stampFile({ code: 'X', decks: { a: 1 } }, JSON.stringify(first), '2026-12-18');
  assert.deepEqual(same, first);
  const changed = stampFile({ code: 'X', decks: { a: 2 } }, JSON.stringify(first), '2026-12-18');
  assert.equal(changed.updated, '2026-12-18');
  assert.notEqual(changed.h, first.h);
  assert.equal(stampFile({ code: 'X' }, 'not json', '2026-12-18').updated, '2026-12-18');
});

// The fixtures, read as the build reads MTGJSON's files.
const setListAll = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'SetList.json'), 'utf8')).data;
const setList = setListAll.filter((s) => !s.isOnlineOnly);
const ids = new Map(parseCsv(fs.readFileSync(path.join(FIXTURES, 'identifiers.csv'), 'utf8')).map((r) => [r.uuid, r.scryfallId]));
const idOf = (u) => ids.get(u) ?? null;
const wanted = identityUuids(setList);
const joiner = csvRecordJoiner();
const reader = identityReader(wanted);
for (const line of fs.readFileSync(path.join(FIXTURES, 'cards.csv'), 'utf8').split('\n')) reader.take(joiner.push(line));
reader.take(joiner.end());
const identityOf = (u) => reader.out.get(u);
const built = buildPrecons(setList, idOf, identityOf);
const row = (id) => built.rows.find((r) => r[0] === id);
const deck = (id) => built.sets.get(id.split('/')[0])?.decks[id];

check('fixtures: cards.csv read whole, every wanted card with its colors', () => {
  // All but three: the two tokens in the Challenge Deck's main deck (tokens
  // are not in cards.csv) and ZZZ's made-up card.
  const missing = [...wanted].filter((u) => !reader.out.has(u));
  assert.equal(missing.length, 3, missing.join(' '));
  assert.equal(missing.filter((u) => u.startsWith('ffffffff')).length, 1);
  assert.equal(reader.out.size, wanted.size - 3);
  assert.equal(reader.out.size, 30);
});

check('fixtures: paper decks kept, the rest left out and counted', () => {
  // Left out: AFR's Arena Starter Deck, 10E's MTGO Redemption list, ZZZ's
  // Future Online and Future Redemption (online), ANB's deck (an online-only
  // set, filtered before as the build does), the token-only Secret Lair drop,
  // ZZZ's Unresolved Card and the second ZZZ/Twice.
  assert.deepEqual(built.rows.map((r) => r[0]).sort(), [
    "10E/Arcanis's Guile",
    '40K/Forces of the Imperium',
    'AFR/Rough and Tumble',
    'CON/Bant on the March',
    'DSC/Death Toll',
    'PC2/Chaos Reigns',
    "SLD/Crocodile Jackson's Monstrous Menagerie Foil Etched Edition",
    'TBTH/Battle the Horde',
    'WHO/Blast from the Past',
    'ZZZ/Colorless',
    'ZZZ/Future Paper Kit',
    'ZZZ/Twice',
    'ZZZ/Unresolved Token',
  ].sort());
  const { online, empty, unresolved, duplicate, dropped, noIdentity, kept } = built.counts;
  assert.deepEqual({ online, empty, unresolved, duplicate, dropped, noIdentity, kept }, { online: 4, empty: 1, unresolved: 1, duplicate: 1, dropped: 1, noIdentity: 1, kept: 13 });
  assert.deepEqual(built.skipped, { empty: ['SLD/Oishii! Tokens オイシイ！ トークン'], unresolved: ['ZZZ/Unresolved Card'] });
  // An online-only set is left out even when the list was not filtered first.
  assert.deepEqual(buildPrecons(setListAll, idOf, identityOf).rows, built.rows);
});

check('fixtures: rows [id, set, name, type, date, commanders, identity, count], newest first', () => {
  for (const r of built.rows) assert.equal(r.length, 8);
  assert.deepEqual(built.rows.map((r) => r[4]), [...built.rows.map((r) => r[4])].sort().reverse());
  const who = row('WHO/Blast from the Past');
  assert.deepEqual(who.slice(1, 5), ['WHO', 'Blast from the Past', 'Commander Deck', '2023-10-13']);
  assert.equal(who[5].length, 2, 'two commanders');
  assert.equal(who[6], 'WUG');
  assert.equal(who[7], 5, 'two commanders and three main deck cards (the fixture cuts it)');
  assert.deepEqual(row('DSC/Death Toll').slice(5, 7), [[deck('DSC/Death Toll').commander[0][0]], 'BG']);
  assert.equal(row('TBTH/Battle the Horde')[6], null, 'tokens only: no identity');
  assert.equal(row('ZZZ/Colorless')[6], '', 'colorless');
  assert.equal(row('ZZZ/Twice')[7], 1, 'the first of two decks of one name');
  assert.deepEqual(row('AFR/Rough and Tumble')[5], [], 'no commander');
});

check('fixtures: boards as written, finishes, tokens merged, display commander, planes, schemes, products', () => {
  const dsc = deck('DSC/Death Toll');
  assert.deepEqual(Object.keys(dsc), ['commander', 'mainBoard', 'schemes', 'tokens', 'sealed']);
  assert.equal(dsc.commander[0][2], 1, 'a foil commander');
  assert.deepEqual(dsc.tokens.map((t) => t[1]), [2], 'one token listed twice, merged');
  assert.equal(dsc.sealed.length, 1);
  assert.ok(deck('40K/Forces of the Imperium').displayCommander);
  assert.ok(deck('PC2/Chaos Reigns').planes);
  assert.ok(deck("SLD/Crocodile Jackson's Monstrous Menagerie Foil Etched Edition").mainBoard.some((c) => c[2] === 2), 'an etched card');
  assert.deepEqual(Object.keys(deck('ZZZ/Colorless')), ['mainBoard', 'sideBoard']);
  assert.deepEqual(deck('ZZZ/Colorless').sideBoard[0].slice(1), [1, 1]);
  assert.equal(deck('ZZZ/Unresolved Token').tokens, undefined, 'the token that does not resolve is dropped');
});

check('a product the sealed files do not carry is not named in a deck\'s sealed (the ids the sealed build wrote)', () => {
  const dscProducts = setList.find((s) => s.code === 'DSC').decks.find((d) => d.name === 'Death Toll').sealedProductUuids;
  assert.equal(dscProducts.length, 1);
  assert.equal(built.counts.unlisted, 0, 'no id set given: every product named, as before');
  const none = buildPrecons(setList, idOf, identityOf, { sealedIds: new Set() });
  assert.equal(none.sets.get('DSC').decks['DSC/Death Toll'].sealed, undefined, 'no listed product: no sealed field');
  assert.ok(none.counts.unlisted >= 1);
  assert.deepEqual(none.rows, built.rows, 'the deck itself stays');
  const listed = buildPrecons(setList, idOf, identityOf, { sealedIds: new Set(dscProducts) });
  assert.deepEqual(listed.sets.get('DSC').decks['DSC/Death Toll'].sealed, dscProducts);
  assert.equal(listed.counts.unlisted, none.counts.unlisted - 1);
  // A deck sold in two products, one of which the sealed build leaves out (as DD2's Japanese box).
  const two = structuredClone(setList.filter((s) => s.code === 'DSC'));
  two[0].decks.find((d) => d.name === 'Death Toll').sealedProductUuids = [dscProducts[0], 'ffffffff-0000-0000-0000-00000000jjjj'];
  const kept = buildPrecons(two, idOf, identityOf, { sealedIds: new Set(dscProducts) });
  assert.deepEqual(kept.sets.get('DSC').decks['DSC/Death Toll'].sealed, dscProducts);
  assert.equal(kept.counts.unlisted, 1);
});

const DATE = '2026-12-17';
const none = () => null;
const files = renderPrecons(built, none, DATE);

if (process.argv.includes('--write-expected')) {
  fs.rmSync(EXPECTED, { recursive: true, force: true });
  fs.mkdirSync(path.join(EXPECTED, 'sets'), { recursive: true });
  for (const [file, body] of files) fs.writeFileSync(path.join(EXPECTED, file), body);
  console.log(`wrote ${files.size} expected files`);
}

check('fixtures: the rendered files are the expected ones, byte for byte', () => {
  const expected = new Map([['index.json', fs.readFileSync(path.join(EXPECTED, 'index.json'), 'utf8')]]);
  for (const f of fs.readdirSync(path.join(EXPECTED, 'sets'))) expected.set(`sets/${f}`, fs.readFileSync(path.join(EXPECTED, 'sets', f), 'utf8'));
  assert.deepEqual([...files.keys()].sort(), [...expected.keys()].sort());
  for (const [file, body] of files) assert.equal(body, expected.get(file).replace(/\r\n/g, '\n'), file);
  assert.ok(files.has('sets/set-CON.json'), 'set-CON.json, not CON.json');
  const index = JSON.parse(files.get('index.json'));
  assert.deepEqual(Object.keys(index), ['v', 'updated', 'credit', 'credit_url', 'license', 'sets', 'decks', 'h']);
  assert.equal(index.v, 1);
  assert.equal(index.updated, DATE);
  // MTGJSON's notice (its MIT licence) in every file's head.
  assert.match(PRECON_CREDIT, /MTGJSON.*Copyright © 2018 – Present, Zach Halpern/);
  assert.deepEqual([index.credit, index.credit_url, index.license], [PRECON_CREDIT, 'https://mtgjson.com/license/', 'MIT']);
  for (const [code, , , n, h] of index.sets) {
    const set = JSON.parse(files.get(`sets/set-${code}.json`));
    assert.deepEqual([set.h, Object.keys(set.decks).length], [h, n], code);
    assert.deepEqual(Object.keys(set), ['v', 'updated', 'credit', 'credit_url', 'license', 'code', 'name', 'released', 'decks', 'h'], code);
    assert.equal(set.credit, PRECON_CREDIT, code);
  }
});

check('fixtures: a rebuild a day later with nothing changed writes the same bytes; a changed set moves its own date and the index', () => {
  const previous = (file) => files.get(file) ?? null;
  const again = renderPrecons(built, previous, '2026-12-18');
  assert.deepEqual([...again], [...files]);
  const changed = structuredClone({ rows: built.rows, sets: [...built.sets] });
  const sets = new Map(changed.sets);
  sets.get('WHO').decks['WHO/Blast from the Past'].mainBoard[0][1] = 2;
  const next = renderPrecons({ rows: changed.rows, sets }, previous, '2026-12-18');
  for (const [file, body] of next) {
    const moved = file === 'sets/set-WHO.json' || file === 'index.json';
    assert.equal(JSON.parse(body).updated, moved ? '2026-12-18' : DATE, file);
    if (!moved) assert.equal(body, files.get(file), file);
  }
});

console.log(`${passed} checks passed`);
