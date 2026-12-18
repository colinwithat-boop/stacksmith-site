// Checks scripts/jp-history-data.mjs, the pure part of the yen price
// history: the in-stock cells of a japan/cards.json row, a first run, the
// next day's point added to the live file, a second read the same day,
// a printing sold out, the 90 days rolling, a printing re-filed under
// another set, and the files. The rows are real (Wilds of Eldraine on the
// live site, 2026-12-17), with the file a first run made of them:
// scripts/fixtures/history-listings/jp-history-sample.json.
//
//   node scripts/jp-history-data-check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { dayDate, dayNumber, decodeSeries } from './history-data.mjs';
import { CELLS, WINDOW_DAYS, appendDay, inStockCells, jpIndexBody, jpSetBody } from './jp-history-data.mjs';

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log(`ok ${passed} ${name}`);
};

const fixture = JSON.parse(readFileSync(new URL('./fixtures/history-listings/jp-history-sample.json', import.meta.url), 'utf8'));
const setOf = new Map(Object.entries(fixture.sets));
const [A, B, C, D] = fixture.japan.rows;
const todayOf = (rows) => new Map(rows.map((r) => [r[0], inStockCells(r)]).filter(([, c]) => c.some((v) => v !== null)));
const decoded = (file, id) => {
  const row = file.rows.find((r) => r[0] === id);
  return row ? CELLS.map((_, i) => decodeSeries(row[1 + i], file.dates.length)) : null;
};
const fileOf = (out, set, scraped = 'x') => JSON.parse(jpSetBody({ set, updated: out.dates[out.dates.length - 1], scraped, dates: out.dates, rows: out.sets.get(set) ?? [] }));

check('the in-stock cells of a Japan row, by its stock mask', () => {
  assert.deepEqual(inStockCells(A), [30, 30, null, 30, 30, null], 'mask 27');
  assert.deepEqual(inStockCells(B), [9000, 9000, null, 8000, null, null], 'mask 11: English foil sold out');
  assert.deepEqual(inStockCells(C), [null, null, null, null, null, null], 'sold out everywhere');
  assert.deepEqual(inStockCells(D), [null, 200, null, null, null, null]);
  assert.deepEqual(inStockCells(['id', 5, null, null, null, null, null, null, null, 0, '1.00']), new Array(6).fill(null), 'a row of the day dollars alone');
});

check('a first run: one day, a printing in stock nowhere left out; the same as the published file', () => {
  const out = appendDay({ live: new Map(), today: todayOf(fixture.japan.rows), date: '2026-12-17', setOf });
  assert.deepEqual(out.dates, ['2026-12-17']);
  const file = fileOf(out, 'woe', fixture.japan.scraped);
  assert.deepEqual(file.rows, fixture.live.rows);
  assert.equal(file.rows.find((r) => r[0] === C[0]), undefined);
  assert.deepEqual(file.series, CELLS);
  assert.equal(file.currency, 'JPY');
});

const live = new Map([['woe', fixture.live]]);

check('the next day: a point added to each printing, a price that moved, one sold out, one back in stock', () => {
  const b2 = [...B];
  b2[1] = 8500;
  const a2 = [...A];
  a2[9] = 0;
  const c2 = [...C];
  c2[9] = 1;
  const out = appendDay({ live, today: todayOf([a2, b2, c2, D]), date: '2026-12-18', setOf });
  assert.deepEqual(out.dates, ['2026-12-17', '2026-12-18']);
  const file = fileOf(out, 'woe');
  assert.deepEqual(decoded(file, B[0])[0], [9000, 8500]);
  assert.deepEqual(file.rows.find((r) => r[0] === B[0])[1], [0, 9000, -500]);
  assert.deepEqual(decoded(file, A[0])[0], [30, null], 'sold out today: no point, yesterday kept');
  assert.deepEqual(decoded(file, C[0])[0], [null, 1000], 'in stock from today');
  assert.deepEqual(decoded(file, D[0])[1], [200, 200]);
});

check('a second read the same day replaces that day, and nothing else', () => {
  const b2 = [...B];
  b2[1] = 8500;
  const day1 = fileOf(appendDay({ live, today: todayOf([A, b2, D]), date: '2026-12-18', setOf }), 'woe');
  const b3 = [...B];
  b3[1] = 8800;
  const again = appendDay({ live: new Map([['woe', day1]]), today: todayOf([A, b3]), date: '2026-12-18', setOf });
  const file = fileOf(again, 'woe');
  assert.deepEqual(file.dates, ['2026-12-17', '2026-12-18']);
  assert.deepEqual(decoded(file, B[0])[0], [9000, 8800]);
  assert.deepEqual(decoded(file, D[0])[1], [200, null], 'not in the later read: no point that day');
});

check('the same live files and day give the same bytes', () => {
  const a = jpSetBody({ set: 'woe', updated: 'u', scraped: 's', ...(({ dates, sets }) => ({ dates, rows: sets.get('woe') }))(appendDay({ live, today: todayOf([A, B, D]), date: '2026-12-18', setOf })) });
  const b = jpSetBody({ set: 'woe', updated: 'u', scraped: 's', ...(({ dates, sets }) => ({ dates, rows: sets.get('woe') }))(appendDay({ live, today: todayOf([D, B, A]), date: '2026-12-18', setOf })) });
  assert.equal(a, b);
});

check('90 days roll: the oldest day goes, and a printing with no point left goes with it', () => {
  const start = dayNumber('2026-12-17');
  const last = dayDate(start + WINDOW_DAYS);
  const out = appendDay({ live, today: todayOf([B]), date: last, setOf });
  assert.deepEqual(out.dates, [last], `${last} is ${WINDOW_DAYS} days after the first point`);
  assert.deepEqual(out.sets.get('woe').map((r) => r[0]), [B[0]]);
  const within = appendDay({ live, today: todayOf([B]), date: dayDate(start + WINDOW_DAYS - 1), setOf });
  assert.equal(within.dates.length, 2);
  assert.throws(() => appendDay({ live: new Map([['woe', fileOf(out, 'woe')]]), today: todayOf([B]), date: '2026-12-17', setOf }), /older than/);
});

check("a printing follows today's Scryfall set; one no set names is left out unless the live files have it", () => {
  const moved = new Map(setOf);
  moved.set(B[0], 'pwoe');
  moved.delete(A[0]);
  const out = appendDay({ live, today: todayOf([A, B, ['new-id', 500, null, null, null, null, null, 1, 'bigweb', 1]]), date: '2026-12-18', setOf: moved });
  assert.deepEqual(out.sets.get('pwoe').map((r) => r[0]), [B[0]]);
  assert.deepEqual(decoded(fileOf(out, 'pwoe'), B[0])[0], [9000, 9000], 'its history moves with it');
  assert.ok(out.sets.get('woe').some((r) => r[0] === A[0]), 'kept under its live set');
  assert.ok(![...out.sets.values()].flat().some((r) => r[0] === 'new-id'));
});

check('the index', () => {
  const index = JSON.parse(jpIndexBody({ updated: '2026-12-18', scraped: 's', dates: ['2026-12-17', '2026-12-18'], sets: [['woe', 3, 900], ['10e', 2, 500]] }));
  assert.deepEqual(index.sets, [['10e', 2, 500], ['woe', 3, 900]]);
  assert.equal(index.days, 2);
  assert.equal(index.from, '2026-12-17');
  assert.equal(index.to, '2026-12-18');
  assert.equal(index.count, 5);
});

console.log(`${passed} checks passed`);
