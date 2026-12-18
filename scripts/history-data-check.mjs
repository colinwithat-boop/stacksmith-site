// Checks scripts/history-data.mjs, the pure part of the card price history
// build: the AllPrices scanner (any piece size, strings with braces and
// escapes, a file that stops early), the series kept (retail only, the
// window, cents, currency, unknown providers), several MTGJSON uuids for
// one printing, the packed series and the files. The sample is shaped as
// MTGJSON's AllPrices.json (checked against the real file 2026-12-18):
// scripts/fixtures/history-listings/allprices-sample.json.
//
//   node scripts/history-data-check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  MTGJSON_CREDIT,
  SERIES,
  WINDOW_DAYS,
  dayDate,
  dayNumber,
  decodeSeries,
  encodeSeries,
  entryScanner,
  historyIndexBody,
  historySetBody,
  mergeSeries,
  metaOf,
  pointsOf,
  seriesOf,
  setHistory,
} from './history-data.mjs';

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log(`ok ${passed} ${name}`);
};

const sample = readFileSync(new URL('./fixtures/history-listings/allprices-sample.json', import.meta.url), 'utf8');
const scan = (text, size) => {
  const got = [];
  const s = entryScanner((key, entry) => got.push([key, entry]));
  for (let i = 0; i < text.length; i += size) s.push(text.slice(i, i + size));
  assert.equal(s.end(), got.length);
  return got;
};

check('the scanner gives each card under "data" as its own JSON, whatever the piece size', () => {
  const whole = scan(sample, sample.length);
  assert.deepEqual(
    whole.map(([k]) => k),
    ['a', 'b', 'c', 'd', 'e'].map((x) => `00000000-0000-5000-8000-00000000000${x}`),
  );
  const parsed = JSON.parse(sample).data;
  for (const [k, text] of whole) assert.deepEqual(JSON.parse(text), parsed[k]);
  for (const size of [1, 2, 3, 7, 64, 1000]) assert.deepEqual(scan(sample, size), whole, `pieces of ${size}`);
});

check('the scanner: braces and escaped quotes inside strings, meta skipped, a cut file refused', () => {
  const text = '{"meta":{"date":"x","note":"{\\"}"},"data":{"k\\"1":{"s":"} { ]\\\\","n":[1,{"a":2}]},"k2":{}}}';
  const got = scan(text, 1);
  assert.deepEqual(got.map(([k, v]) => [k, JSON.parse(v)]), [['k"1', { s: '} { ]\\', n: [1, { a: 2 }] }], ['k2', {}]]);
  const s = entryScanner(() => {});
  s.push(sample.slice(0, 500));
  assert.throws(() => s.end(), /ended early/);
});

check("the file's own meta: its date ends the window", () => {
  assert.deepEqual(metaOf(sample.slice(0, 80)), { date: '2026-12-17', version: '5.3.0+20261217' });
  assert.equal(metaOf('{"data":{}}'), null);
  assert.equal(dayDate(dayNumber('2026-12-17')), '2026-12-17');
  assert.equal(dayNumber('2026-12-17') - dayNumber('2026-09-18'), WINDOW_DAYS - 1, 'the window is MTGJSON 90 days, both ends in');
});

const to = dayNumber('2026-12-17');
const from = to - (WINDOW_DAYS - 1);
const entries = Object.fromEntries(scan(sample, sample.length).map(([k, v]) => [k.slice(-1), JSON.parse(v)]));
const at = (date) => dayNumber(date) - from;

check('the series kept: retail only, in the window, in cents; other providers and the buylists left out', () => {
  assert.deepEqual(SERIES.map((s) => s[0]), ['tcg', 'tcg_foil', 'tcg_etched', 'cm', 'cm_foil', 'ck', 'ck_foil']);
  const s = seriesOf(entries.a, from, WINDOW_DAYS);
  assert.equal(s.length, 7);
  const tcg = s[0];
  assert.equal(pointsOf(tcg), 4, '2026-09-16 is before the window');
  assert.equal(tcg[at('2026-09-18')], 150);
  assert.equal(tcg[at('2026-11-19')], 862, '8.620000000000001 dollars are 862 cents');
  assert.equal(tcg[at('2026-12-17')], 200);
  assert.equal(tcg[at('2026-10-01')], -1);
  assert.equal(s[1], null, 'no TCGplayer foil');
  assert.equal(s[3][at('2026-10-15')], 25);
  assert.equal(s[4][at('2026-12-17')], 464);
  assert.equal(s[5][at('2026-12-16')], 149, 'Card Kingdom retail, not its buylist');
  assert.equal(pointsOf(s[5]), 2);
  assert.equal(s[6], null);
  assert.equal(seriesOf(entries.e, from, WINDOW_DAYS).every((c) => c === null), true, 'MTGO only');
});

check('a price list in another currency than the series expects is left out and counted; zero is no price', () => {
  const stats = {};
  const s = seriesOf(entries.c, from, WINDOW_DAYS, stats);
  assert.equal(s[3], null);
  assert.equal(stats.currency, 1);
  assert.equal(pointsOf(s[1]), 2, 'a zero price is dropped');
});

check('several uuids for one printing: per series the one with more days, a tie the smaller uuid, in any order', () => {
  const a = seriesOf(entries.a, from, WINDOW_DAYS);
  const b = seriesOf(entries.b, from, WINDOW_DAYS);
  const ab = mergeSeries(mergeSeries(null, 'u-a', a), 'u-b', b);
  const ba = mergeSeries(mergeSeries(null, 'u-b', b), 'u-a', a);
  assert.deepEqual(ab, ba);
  assert.equal(ab.uuids[0], 'u-a', '4 days beat 2');
  assert.equal(ab.uuids[2], 'u-b', 'the etched series only u-b has');
  assert.equal(ab.uuids[3], 'u-a');
  const tie = (u1, u2) => mergeSeries(mergeSeries(null, u1, [Int32Array.of(5, -1)]), u2, [Int32Array.of(-1, 6)]);
  assert.deepEqual([...tie('u-b', 'u-a').cells[0]], [-1, 6]);
  assert.deepEqual([...tie('u-a', 'u-b').cells[0]], [5, -1]);
});

check('a packed series: first position, first value, then changes or null; back again', () => {
  assert.equal(encodeSeries([null, null]), null);
  assert.deepEqual(encodeSeries([null, 100, 100, null, 90, 120, null, null]), [1, 100, 0, null, -10, 30]);
  assert.deepEqual(decodeSeries([1, 100, 0, null, -10, 30], 8), [null, 100, 100, null, 90, 120, null, null]);
  for (const values of [[5], [null, 7], [1, 2, 3, 2, 1], [null, null, 3, null, null, 4], [862, 150, null, null, 200]]) assert.deepEqual(decodeSeries(encodeSeries(values), values.length), values);
  assert.deepEqual(decodeSeries(null, 3), [null, null, null]);
});

check("a set's file: the days any of its printings is priced on, one row a printing, sorted", () => {
  const cards = new Map([
    ['S2', mergeSeries(null, 'u-c', seriesOf(entries.c, from, WINDOW_DAYS)).cells],
    ['S1', mergeSeries(mergeSeries(null, 'u-a', seriesOf(entries.a, from, WINDOW_DAYS)), 'u-b', seriesOf(entries.b, from, WINDOW_DAYS)).cells],
    ['S0', new Array(7).fill(null)],
  ]);
  const { dates, rows } = setHistory(cards, from);
  assert.deepEqual(dates, ['2026-09-18', '2026-09-19', '2026-10-13', '2026-10-15', '2026-11-19', '2026-12-15', '2026-12-16', '2026-12-17']);
  assert.deepEqual(rows.map((r) => r[0]), ['S1', 'S2'], 'a printing with no price has no row');
  const s1 = rows[0];
  assert.deepEqual(s1[1], [0, 150, 0, null, null, 712, null, null, -662]);
  assert.deepEqual(decodeSeries(s1[1], dates.length), [150, 150, null, null, 862, null, null, 200]);
  assert.deepEqual(decodeSeries(s1[3], dates.length), [null, null, null, null, null, 1250, 1250, 1175]);
  assert.deepEqual(rows[1][2], [2, 500, 50]);
  const body = historySetBody({ set: 'aaa', updated: '2026-12-17', dates, rows });
  const file = JSON.parse(body);
  assert.equal(file.v, 1);
  assert.equal(file.set, 'aaa');
  assert.equal(file.updated, '2026-12-17');
  assert.deepEqual(file.series, SERIES.map((s) => s[0]));
  assert.deepEqual(file.currency, ['USD', 'USD', 'USD', 'EUR', 'EUR', 'USD', 'USD']);
  assert.equal(file.unit, 'cents');
  assert.match(file.credit, /MTGJSON.*Copyright © 2018 – Present, Zach Halpern/, "MTGJSON's notice, as its MIT licence asks");
  assert.equal(file.license, 'MIT');
  assert.equal(file.credit_url, 'https://mtgjson.com/license/');
  assert.equal(file.count, 2);
  assert.deepEqual(file.rows, rows);
  assert.equal(body.split('\n').length, 2 + rows.length + 1, 'one printing a line');
});

check('the index: sets by code, with printings and bytes, and the MTGJSON version it was built from', () => {
  const index = JSON.parse(historyIndexBody({ updated: '2026-12-17', version: '5.3.0+20261217', from: '2026-09-18', to: '2026-12-17', sets: [['woe', 381, 477305], ['10e', 508, 502755]] }));
  assert.deepEqual(index.sets, [['10e', 508, 502755], ['woe', 381, 477305]]);
  assert.equal(index.count, 889);
  assert.equal(index.mtgjson, '5.3.0+20261217');
  assert.equal(index.from, '2026-09-18');
  assert.equal(index.credit, MTGJSON_CREDIT);
  assert.equal(index.license, 'MIT');
});

console.log(`${passed} checks passed`);
