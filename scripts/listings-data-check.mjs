// Checks the shop listings (2026-12-18): hareruya-data.mjs and
// bigweb-data.mjs listingsOf (every listing of the documents the shop
// builds already read, beside the NM price cells, which stay as they
// were) and scripts/listings-data.mjs (the work file, the merge with the
// live files: `prev`, a shop not read kept, the layout). The listings are
// real ones, Visions at both shops on 2026-12-18, trimmed to the fields
// read (scripts/fixtures/history-listings/shops-visions-2026-12-18.json).
//
//   node scripts/listings-data-check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildScryfallIndex, listingsOf as hareruyaListings, matchSingle, parseSingleName, pickPrices } from './hareruya-data.mjs';
import { listingsOf as bigwebListings, matchBigwebSingle, parseBigwebListing, parseBigwebSingle } from './bigweb-data.mjs';
import { COLS, FINISHES, SHOPS, isFresh, listingsIndexBody, listingsSetBody, mergeListings, scrapedOf, setRows, workBody, workRows } from './listings-data.mjs';

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log(`ok ${passed} ${name}`);
};

const fixture = JSON.parse(readFileSync(new URL('./fixtures/history-listings/shops-visions-2026-12-18.json', import.meta.url), 'utf8'));
const index = buildScryfallIndex(fixture.printings);
const idOf = (name) => fixture.printings.find((p) => p.name === name).id;
const setOf = new Map(fixture.printings.map((p) => [p.id, p.set]));

// Hareruya's documents as the build holds them: parsed and matched.
const hareruyaDocs = fixture.hareruya.map((d) => {
  const doc = { ...d, parsed: parseSingleName(d.product_name) };
  doc.id = matchSingle(doc.parsed, doc.card_name, index, '').id;
  return doc;
});

check('Hareruya: a listing per printing, product and language; stock only in or out', () => {
  const l = hareruyaListings(hareruyaDocs);
  assert.equal(l.length, 4);
  const rats = l.filter((x) => x.id === idOf('Crypt Rats')).sort((a, b) => (a.lang < b.lang ? -1 : 1));
  assert.deepEqual(rats, [
    { id: idOf('Crypt Rats'), lang: 'en', cond: 'NM', finish: 'nonfoil', price: 250, stock: 1, product: 53667 },
    { id: idOf('Crypt Rats'), lang: 'ja', cond: 'NM', finish: 'nonfoil', price: 300, stock: 1, product: 53667 },
  ]);
  assert.ok(l.every((x) => x.stock === 0 || x.stock === 1), 'Hareruya stock 231 is published as 1');
});

check('Hareruya: NM only, any language it names, unmatched left out; the cheapest in stock of two', () => {
  const doc = (o) => ({ ...hareruyaDocs[0], ...o });
  assert.equal(hareruyaListings([doc({ card_condition: '2' })]).length, 0, 'a grade no one has read is not guessed');
  assert.deepEqual(hareruyaListings([doc({ language: '6' })]).map((x) => x.lang), ['de']);
  assert.equal(hareruyaListings([doc({ language: '99' })]).length, 0);
  assert.equal(hareruyaListings([doc({ id: null })]).length, 0);
  assert.equal(hareruyaListings([doc({ price: '0' })]).length, 0);
  const two = hareruyaListings([doc({ price: '200', stock: '0' }), doc({ price: '400', stock: '3' }), doc({ price: '300', stock: '1' })]);
  assert.deepEqual(two.map((x) => [x.price, x.stock]), [[300, 1]]);
});

check('Hareruya: listingsOf leaves the documents and the NM price cells as they were', () => {
  const before = JSON.stringify(hareruyaDocs);
  const cells = JSON.stringify([...pickPrices(hareruyaDocs)]);
  hareruyaListings(hareruyaDocs);
  assert.equal(JSON.stringify(hareruyaDocs), before);
  assert.equal(JSON.stringify([...pickPrices(hareruyaDocs)]), cells);
});

const items = fixture.bigweb;
const item = (id) => items.find((x) => x.id === id);

check('Bigweb: a listing in any condition and language, with its grade and real count', () => {
  const pld = parseBigwebListing(item(11966));
  assert.equal(pld.cond, 'PLD');
  assert.equal(pld.lang, 'en');
  assert.equal(pld.count, 4);
  assert.equal(pld.finish, 'nonfoil');
  assert.equal(parseBigwebListing(item(94908)).cond, 'HPLD');
  assert.equal(parseBigwebListing(item(11789)).lang, 'cn', 'Chinese of no stated script keeps its tag');
  assert.equal(parseBigwebListing(item(75142)).lang, 'ko', 'KR is the app\'s ko');
  assert.equal(parseBigwebListing(item(11965)).count, 0, 'sold out: no copies');
  assert.equal(parseBigwebListing(item(269412)).count, 0, 'sold out though a count is left');
  assert.equal(parseBigwebListing(item(125)), null, 'a sealed product');
  assert.equal(parseBigwebListing({ ...item(11785), is_hidden_price: true }), null);
  assert.equal(parseBigwebListing({ ...item(11785), condition: { web: '\r\n', name: '' } }), null, 'a supply');
  assert.equal(parseBigwebListing({ ...item(11785), is_preorder_item: true }).count, 0);
  assert.equal(parseBigwebListing({ ...item(11785), condition: { web: 'FOILプレイド', name: 'PLD' } }).finish, 'foil');
});

check('Bigweb: parseBigwebSingle still reads NM in Japanese and English only, the same object as before', () => {
  for (const it of items) {
    const single = parseBigwebSingle(it);
    const listing = parseBigwebListing(it);
    const nm = listing && listing.cond === 'NM' && (listing.lang === 'ja' || listing.lang === 'en');
    assert.equal(Boolean(single), Boolean(nm), `listing ${it.id}`);
    if (single) {
      const { cond, count, ...rest } = listing;
      assert.deepEqual(rest, single, `listing ${it.id}: the shared reading`);
    }
  }
});

check('Bigweb: matched listings, one per printing, listing, language, condition and finish', () => {
  const parsed = items.map(parseBigwebListing).filter(Boolean);
  for (const p of parsed) p.id = matchBigwebSingle(p, index).id;
  assert.ok(parsed.every((p) => p.id), 'every Visions single matches');
  const l = bigwebListings(parsed);
  assert.equal(l.length, 20);
  const paradise = l.filter((x) => x.id === idOf('Undiscovered Paradise')).map((x) => [x.lang, x.cond, x.price, x.stock, x.product]);
  assert.deepEqual(paradise.sort(), [
    ['en', 'HPLD', 2500, 3, 94908],
    ['en', 'NM', 4500, 0, 12057],
    ['en', 'PLD', 3500, 4, 12058],
    ['ja', 'NM', 4500, 0, 12059],
    ['ja', 'PLD', 3500, 4, 12060],
    ['ko', 'PLD', 7500, 1, 75142],
  ]);
  const dup = bigwebListings([{ ...parsed[0], price: 90, count: 0 }, { ...parsed[0], price: 120, count: 2 }, { ...parsed[0], price: 100, count: 1 }]);
  assert.deepEqual(dup.map((x) => [x.price, x.stock]), [[100, 1]], 'the cheapest in stock of the same listing');
});

// ---- The work file and the merge.
const hareruyaWork = { shop: 'hareruya', scraped: '2026-12-18T10:30:00.000Z', rows: workRows(hareruyaListings(hareruyaDocs), setOf) };
const bigwebParsed = items.map(parseBigwebListing).filter(Boolean);
for (const p of bigwebParsed) p.id = matchBigwebSingle(p, index).id;
const bigwebWork = { shop: 'bigweb', scraped: '2026-12-18T10:50:00.000Z', rows: workRows(bigwebListings(bigwebParsed), setOf) };

check('work rows: sorted, with the set; a printing with no set left out; the text parses', () => {
  assert.equal(bigwebWork.rows.length, 20);
  assert.deepEqual(bigwebWork.rows[0].slice(1, 5), ['vis', 'en', 'NM', 'nonfoil']);
  const sorted = [...bigwebWork.rows].sort((a, b) => (JSON.stringify([a[0], a[2], a[4], a[3], a[5], a[7]]) < JSON.stringify([b[0], b[2], b[4], b[3], b[5], b[7]]) ? -1 : 1));
  assert.deepEqual(bigwebWork.rows.map((r) => r[0]), sorted.map((r) => r[0]));
  assert.equal(workRows([{ id: 'nowhere', lang: 'en', cond: 'NM', finish: 'foil', price: 1, stock: 1, product: 1 }], setOf).length, 0);
  const text = workBody({ ...bigwebWork, built: '2026-12-18T10:51:00.000Z' });
  const parsed = JSON.parse(text);
  assert.equal(parsed.stock, 'count');
  assert.equal(parsed.count, 20);
});

check('a work file counts only beside the cards file it was written with', () => {
  const work = JSON.parse(workBody({ ...hareruyaWork, built: 'x' }));
  assert.equal(isFresh(work, { source: 'hareruya', scraped: hareruyaWork.scraped }, 'hareruya'), true);
  assert.equal(isFresh(work, { source: 'hareruya', scraped: '2026-12-17T10:30:00.000Z' }, 'hareruya'), false, 'the cards file is the live one, republished');
  assert.equal(isFresh(work, null, 'hareruya'), false, 'the shop build failed');
  assert.equal(isFresh(null, { source: 'hareruya', scraped: hareruyaWork.scraped }, 'hareruya'), false);
  assert.equal(isFresh(work, { source: 'bigweb', scraped: hareruyaWork.scraped }, 'bigweb'), false);
});

const first = mergeListings({ live: new Map(), fresh: { hareruya: hareruyaWork, bigweb: bigwebWork } });
const firstFile = JSON.parse(
  listingsSetBody({ set: 'vis', updated: '2026-12-18', scraped: { hareruya: hareruyaWork.scraped, bigweb: bigwebWork.scraped }, rows: setRows(first.sets.get('vis')) }),
);

check('a first run: every listing, prev unknown; the set file', () => {
  assert.deepEqual(first.counts, { hareruya: 4, bigweb: 20 });
  assert.equal(firstFile.count, 6);
  assert.equal(firstFile.listings, 24);
  assert.deepEqual(firstFile.cols, COLS);
  assert.deepEqual(firstFile.finishes, FINISHES);
  assert.deepEqual(firstFile.shops.map((s) => [s.name, s.stock]), [['hareruya', 'flag'], ['bigweb', 'count']]);
  const rats = firstFile.rows.find((r) => r[0] === idOf('Crypt Rats'));
  assert.deepEqual(rats, [idOf('Crypt Rats'), [0, 'en', 'NM', 0, 250, 1, 53667, null], [0, 'ja', 'NM', 0, 300, 1, 53667, null]]);
  assert.ok(firstFile.rows.flatMap((r) => r.slice(1)).every((l) => l[7] === null));
});

check('the next day, Bigweb read again: prev is the live price; Hareruya, not read, kept as it was', () => {
  const live = new Map([['vis', firstFile]]);
  const rows = bigwebWork.rows.map((r) => [...r]);
  const order = rows.findIndex((r) => r[7] === 11965);
  rows[order][5] = 5000; // Natural Order, English NM: 6,000 -> 5,000
  rows.splice(rows.findIndex((r) => r[7] === 206060), 1); // Desertion's HPLD copy sold
  rows.push([idOf('Desertion'), 'vis', 'ja', 'NM', 'foil', 800, 1, 999999]); // a new listing
  const next = mergeListings({ live, fresh: { bigweb: { ...bigwebWork, scraped: '2026-12-19T10:50:00.000Z', rows } } });
  assert.equal(next.changed, 1);
  const cards = next.sets.get('vis');
  const order2 = cards.get(idOf('Natural Order')).find((l) => l[0] === 1 && l[6] === 11965);
  assert.deepEqual(order2, [1, 'en', 'NM', 0, 5000, 0, 11965, 6000], 'a drop of 1,000 yen');
  const same = cards.get(idOf('Natural Order')).find((l) => l[0] === 1 && l[6] === 11968);
  assert.equal(same[7], 6000, 'unchanged: prev is the same price');
  assert.equal(cards.get(idOf('Desertion')).find((l) => l[6] === 206060), undefined, 'a listing gone is gone');
  assert.equal(cards.get(idOf('Desertion')).find((l) => l[6] === 999999)[7], null, 'a new listing has no prev');
  assert.deepEqual(cards.get(idOf('Crypt Rats')), [[0, 'en', 'NM', 0, 250, 1, 53667, null], [0, 'ja', 'NM', 0, 300, 1, 53667, null]], 'Hareruya carried as it was');
  assert.deepEqual(next.counts, { hareruya: 4, bigweb: 20 });
});

check('prev matches the same listing only: another product, language or condition is not it', () => {
  const live = new Map([['vis', firstFile]]);
  const rows = bigwebWork.rows.filter((r) => r[7] === 11966).map((r) => [...r]);
  rows.push([rows[0][0], 'vis', 'en', 'PLD', 'nonfoil', 5500, 4, 11967]); // same card and grade, another product
  rows.push([rows[0][0], 'vis', 'ja', 'PLD', 'nonfoil', 5500, 4, 11966]); // same product number, another language
  const next = mergeListings({ live, fresh: { bigweb: { ...bigwebWork, rows } } });
  const got = next.sets.get('vis').get(rows[0][0]).filter((l) => l[0] === 1);
  assert.deepEqual(got.map((l) => [l[1], l[6], l[7]]).sort(), [['en', 11966, 5500], ['en', 11967, null], ['ja', 11966, null]]);
});

check('a printing Scryfall files under another set moves with its rows; a set with none left has no file', () => {
  const live = new Map([['vis', firstFile]]);
  const moved = bigwebWork.rows.map((r) => [r[0], 'pvis', ...r.slice(2)]);
  const next = mergeListings({ live, fresh: { hareruya: { ...hareruyaWork, rows: [] }, bigweb: { ...bigwebWork, rows: moved } } });
  assert.equal(next.sets.has('vis'), false);
  assert.equal(next.sets.get('pvis').size, 4);
  assert.equal(next.changed, 0, 'prev follows the printing, not the set');
  assert.ok([...next.sets.get('pvis').values()].flat().every((l) => l[7] === l[4]));
});

check('the same input gives the same bytes; the index', () => {
  const a = setRows(first.sets.get('vis'));
  const b = setRows(mergeListings({ live: new Map(), fresh: { bigweb: bigwebWork, hareruya: hareruyaWork } }).sets.get('vis'));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  const scraped = { hareruya: hareruyaWork.scraped, bigweb: bigwebWork.scraped };
  const index = JSON.parse(listingsIndexBody({ updated: '2026-12-18', scraped, sets: [['vis', 6, 24, 1234], ['10e', 1, 2, 99]] }));
  assert.deepEqual(index.sets, [['10e', 1, 2, 99], ['vis', 6, 24, 1234]]);
  assert.equal(index.count, 7);
  assert.equal(index.listings, 26);
  assert.deepEqual(scrapedOf(index), scraped);
  assert.deepEqual(SHOPS, ['hareruya', 'bigweb']);
});

console.log(`${passed} checks passed`);
