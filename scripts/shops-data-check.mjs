// Checks scripts/shops-data.mjs without the network, on the fixtures in
// scripts/fixtures/shops/: a few elements of a real Overpass answer
// (ODbL), made-up time zone boxes, an excerpt of zone.tab and curated rows
// (good ones and ones the build must refuse). Covers opening_hours (the
// overnight span, "off" after a range, 24/7, public holidays, additional
// rules, wrapping ranges, and every form the parser must refuse), links,
// addresses, names, what is left out, time zones with a hole, the nearest
// station, the curated schema (Hareruya's calendar links, where a position
// came from), the merge, and the file (unchanged `updated` when nothing
// changed, ids unique and sorted, the text round trip), and the rules
// scripts/geocode-curated.mjs places a store by (a feature whose places are
// its street's). Also reads the real data/shops-curated.json: it must pass
// the schema, every Hareruya store links its own calendar (no closed
// store), and every position names its source, an answer kept in the row's
// own file in data/shops-curated.nominatim/ that the rules still accept.
//
//   node scripts/shops-data-check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { deflateRawSync, inflateRawSync, crc32 } from 'node:zlib';

import { CACHE_DIR, placedByStreet, precisionOf, refusal } from './geocode-curated.mjs';

import {
  COL,
  FIELDS,
  isListed,
  lostShare,
  HARERUYA_CLOSED,
  HARERUYA_SHOPS,
  OSM_CREDIT,
  POS_SRC,
  SHOPS_FORMAT,
  STORE_CALENDARS,
  addressOf,
  countByCountry,
  httpsUrl,
  instagramUrl,
  kindOf,
  matchName,
  mergeShops,
  namesOf,
  nearestStation,
  osmRow,
  overpassProblem,
  overpassQuery,
  parseOpeningHours,
  parseZoneTab,
  readZipEntry,
  rowArray,
  sameShops,
  shopsFile,
  shopsText,
  splitOverpass,
  tcgHint,
  tzLookup,
  validateCurated,
  xUrl,
} from './shops-data.mjs';

const FIX = new URL('./fixtures/shops/', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, FIX), 'utf8');

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log(`ok ${passed} ${name}`);
};

// ------------------------------------------------------------ opening_hours
const W = (spans) => [spans, spans, spans, spans, spans, spans, spans];
const h = parseOpeningHours;

check('hours: a range, then one day of it off', () => {
  const day = [[660, 1320]];
  assert.deepEqual(h('Mo-Fr 11:00-22:00; Tu off'), [day, [], day, day, day, [], [], null]);
});
check('hours: 24/7', () => {
  assert.deepEqual(h('24/7'), [...W([[0, 1440]]), null]);
  assert.deepEqual(h(' 24/7 '), [...W([[0, 1440]]), null]);
});
check('hours: past midnight stays on the opening day', () => {
  assert.deepEqual(h('Sa 18:00-02:00'), [[], [], [], [], [], [[1080, 1560]], [], null]);
  assert.deepEqual(h('Mo-Su 10:00-01:00')[0], [[600, 1500]]);
  assert.deepEqual(h('Fr 18:00-26:00')[4], [[1080, 1560]], 'the Japanese 26:00');
  assert.deepEqual(h('Mo 00:00-24:00')[0], [[0, 1440]]);
});
check('hours: public holidays', () => {
  assert.deepEqual(h('Mo-Fr 10:00-20:00; PH off')[7], []);
  assert.deepEqual(h('Mo-Fr 14:00-21:00; Sa 10:00-21:00; Su,PH 12:00-21:00'), [
    [[840, 1260]], [[840, 1260]], [[840, 1260]], [[840, 1260]], [[840, 1260]], [[600, 1260]], [[720, 1260]], [[720, 1260]],
  ]);
  assert.equal(h('Mo-Fr 10:00-20:00')[7], null, 'not stated: the weekday holds');
  assert.deepEqual(h('PH 11:00-17:00; Mo-Fr 10:00-20:00')[7], [[660, 1020]]);
});
check('hours: additional rules after ", " add; ";" replaces', () => {
  assert.deepEqual(h('Mo-Fr 15:00-23:30, Sa-Su 10:00-23:00'), [...Array(5).fill([[900, 1410]]), [[600, 1380]], [[600, 1380]], null]);
  assert.deepEqual(h('Mo-Fr 08:00-12:00, We 14:00-18:00')[2], [[480, 720], [840, 1080]]);
  assert.deepEqual(h('Mo-Fr 08:00-12:00; We 14:00-18:00')[2], [[840, 1080]]);
  assert.deepEqual(h('Mo-Fr 08:00-12:00, We off')[2], []);
});
check('hours: lists, wrapping ranges, split days, a colon, no weekday, lower case, a trailing ";"', () => {
  assert.deepEqual(h('Mo,Th-Su 12:00-17:00'), [[[720, 1020]], [], [], [[720, 1020]], [[720, 1020]], [[720, 1020]], [[720, 1020]], null]);
  assert.deepEqual(h('Fr-Mo 12:00-20:00').map((d) => d?.length ?? null), [1, 0, 0, 0, 1, 1, 1, null]);
  assert.deepEqual(h('Tu-Sa 10:00-13:00,14:00-19:00')[1], [[600, 780], [840, 1140]]);
  assert.deepEqual(h('Mo-Fr: 10:00-18:00')[0], [[600, 1080]]);
  assert.deepEqual(h('12:00-21:00'), [...W([[720, 1260]]), null]);
  assert.deepEqual(h('mo-fr 10:00-18:00'), h('Mo-Fr 10:00-18:00'));
  assert.deepEqual(h('Mo-Fr 10:00-18:00;'), h('Mo-Fr 10:00-18:00'));
  assert.deepEqual(h('Mo-Su 00:00-01:00,12:00-24:00')[3], [[0, 60], [720, 1440]]);
  assert.deepEqual(h('Mo 10:00-14:00,12:00-18:00')[0], [[600, 1080]], 'overlaps merged');
  assert.deepEqual(h('Mo－Fr １０：００－１８：００')[0], [[600, 1080]], 'full-width forms');
});
check('hours: anything outside the grammar is null, never half read', () => {
  for (const s of [
    '',
    'Jan-Mar Mo 10:00-12:00',
    'Mo-Fr 12:00-21:00; Sa-Su 10:00-21:00; Dec 25 off',
    'Mo-Fr 10:00+',
    'Mo-Fr 08:00-15:00 || "nach Vereinbarung"',
    'Mo-Fr 10:00-18:00 "by appointment"',
    'SH off',
    'Mo-Fr sunrise-sunset',
    'Su[1] 12:00-17:00',
    'easter off',
    'Mo-Sat 11:00-18:00',
    'Пн-Вс 10:00-19:00',
    'Mo-Th 11:00-22:00; Fr-Sa 11:00-23:00; PH',
    'Mo-Sa; Su closed',
    'Mo-Fr 11:00-19:00, Sa 10:00-19:00; Mo,Th 13:00-14:00 closed',
    'week 01-10 Mo 10:00-12:00',
    '2026 Mo 10:00-12:00',
    'Mo 25:00-26:00',
    'Mo 10:00-60:00',
    'open',
    null,
  ])
    assert.equal(h(s), null, String(s));
});

// -------------------------------------------------------------- the pieces
check('links: https only, raised from http, handles to profile links', () => {
  assert.equal(httpsUrl('https://saikorodo.com/'), 'https://saikorodo.com/');
  assert.equal(httpsUrl('http://example.com/shop'), 'https://example.com/shop');
  assert.equal(httpsUrl('www.example.com'), 'https://www.example.com/');
  assert.equal(httpsUrl('https://a.example/;https://b.example/'), 'https://a.example/');
  assert.equal(httpsUrl('javascript:alert(1)'), null);
  assert.equal(httpsUrl('mailto:a@b.c'), null);
  assert.equal(httpsUrl('not a site'), null);
  assert.equal(xUrl('saikorodo'), 'https://x.com/saikorodo');
  assert.equal(xUrl('@saikorodo_SS'), 'https://x.com/saikorodo_SS');
  assert.equal(xUrl('https://x.com/athokayama'), 'https://x.com/athokayama');
  assert.equal(xUrl('https://twitter.com/#!/oldstyle'), 'https://x.com/oldstyle');
  assert.equal(xUrl('https://example.com/someone'), null);
  assert.equal(instagramUrl('saikorodoseaside'), 'https://www.instagram.com/saikorodoseaside/');
  assert.equal(instagramUrl('https://www.instagram.com/some.shop/?hl=ja'), 'https://www.instagram.com/some.shop/');
});
check('addresses: Japan large to small, the street number before or after by country', () => {
  const oita = { 'addr:block_number': '5', 'addr:city': '大分市', 'addr:flats': '盛文堂ビル', 'addr:floor': '4', 'addr:housenumber': '40', 'addr:neighbourhood': '2丁目', 'addr:postcode': '870-0021', 'addr:province': '大分県', 'addr:quarter': '府内町' };
  assert.equal(addressOf(oita, 'JP'), '〒870-0021 大分県大分市府内町2丁目5-40 盛文堂ビル 4F');
  assert.equal(addressOf({ 'addr:full': '東京都千代田区外神田1-1-1' }, 'JP'), '東京都千代田区外神田1-1-1');
  assert.equal(addressOf({ 'addr:housenumber': '1940', 'addr:street': 'Ralston Avenue', 'addr:city': 'Belmont', 'addr:state': 'CA', 'addr:postcode': '94002' }, 'US'), '1940 Ralston Avenue, Belmont, CA 94002');
  assert.equal(addressOf({ 'addr:housenumber': '87', 'addr:street': 'Hauptstraße', 'addr:city': 'Meckenheim', 'addr:postcode': '53340' }, 'DE'), 'Hauptstraße 87, 53340 Meckenheim');
  assert.equal(addressOf({}, 'JP'), null);
});
check('names: the branch joins the name once; English only when it differs', () => {
  assert.deepEqual(namesOf({ name: '晴れる屋', branch: '福岡店' }), { name: '晴れる屋 福岡店', name_en: null });
  assert.deepEqual(namesOf({ name: 'カードン 秋葉原本店', branch: '秋葉原本店', 'name:en': 'Cardon' }), { name: 'カードン 秋葉原本店', name_en: 'Cardon' });
  assert.deepEqual(namesOf({ name: 'Warhammer', 'name:en': 'Warhammer' }), { name: 'Warhammer', name_en: null });
  assert.equal(matchName('晴れる屋 福岡店'), '晴れる屋福岡');
  assert.equal(matchName('BIG MAGIC Shop'), 'bigmagic');
});
check('what is kept: shops, card clubs; bridge, poker, mahjong and unnamed left out', () => {
  assert.equal(kindOf({ shop: 'games', name: 'Any games' }), 'shop');
  assert.equal(kindOf({ club: 'card_games', name: 'Club de bridge' }), null);
  assert.equal(kindOf({ club: 'card_games', name: 'Fantasy Poker Club' }), null);
  assert.equal(kindOf({ club: 'card_games', name: 'Friday Magic', games: 'tcg' }), 'club');
  assert.equal(kindOf({ shop: 'games', name: '麻雀ZOO' }), null);
  assert.equal(kindOf({ shop: 'games', name: 'Pool hall', games: 'billiards;darts' }), null);
  assert.equal(kindOf({ shop: 'games', name: 'Board games', games: 'board_games' }), 'shop');
  assert.equal(tcgHint({ shop: 'games', name: 'カードショップ彩々' }), 1);
  assert.equal(tcgHint({ shop: 'games', name: 'Ten Days Games' }), 0);
  assert.equal(tcgHint({ shop: 'collector', collector: 'trading_cards' }), 1);
});
check('Overpass: the query is one; an error page or a remark is not data', () => {
  const q = overpassQuery();
  assert.match(q, /^\[out:json\]/);
  assert.equal((q.match(/\bout (tags|qt)/g) ?? []).length, 2, "two outputs: the stores, the stations");
  assert.doesNotMatch(q, /area|is_in|foreach/, 'the forms that timed out');
  assert.match(overpassProblem('<html><body><p><strong style="color:#FF0000">Error</strong>: runtime error: open64: 2 No such file</p></body></html>', 'text/html; charset=utf-8'), /runtime error/);
  assert.match(overpassProblem('{"elements":[],"remark":"runtime error: Query timed out in \\"query\\" at line 3 after 241 seconds."}', 'application/json'), /timed out/);
  assert.equal(overpassProblem('{"elements":[]}', 'application/json'), null);
  const at = (day) => overpassProblem(JSON.stringify({ osm3s: { timestamp_osm_base: day }, elements: [] }), 'application/json', Date.parse('2026-12-24T04:00:00Z'));
  assert.equal(at('2026-12-20T00:00:00Z'), null);
  assert.match(at('2026-07-01T00:00:00Z'), /old data/);
  assert.match(at(undefined), /old data \(no date\)/);
  assert.equal(lostShare(['node/1', 'node/2', 'node/3', 'node/4'], ['node/1', 'node/2', 'node/3', 'node/9']), 0.25);
  assert.equal(lostShare([], ['node/1']), 0);
  assert.equal(overpassProblem(read('overpass-sample.json'), 'application/json'), null);
});

// ------------------------------------------------------- time zones, stations
const zoneTab = parseZoneTab(read('zone-tab-excerpt.tab'));
const tzOf = tzLookup(JSON.parse(read('tz-boxes.geojson')));
const ctx = { tzOf, countryOf: (tz) => zoneTab.country.get(tz) ?? null, zonesOf: (cc) => zoneTab.zones.get(cc) ?? [], stations: [] };

check('zone.tab: zone to country, country to zones', () => {
  assert.equal(zoneTab.country.get('Asia/Tokyo'), 'JP');
  assert.equal(zoneTab.country.get('America/Chicago'), 'US');
  assert.deepEqual(zoneTab.zones.get('JP'), ['Asia/Tokyo']);
  assert.deepEqual(zoneTab.zones.get('DE'), ['Europe/Berlin', 'Europe/Busingen']);
});
check('time zones: a point in a polygon, not in its hole, none at sea', () => {
  assert.equal(tzOf(35.69, 139.77), 'Asia/Tokyo');
  assert.equal(tzOf(35.17, 126.91), 'Asia/Seoul', 'inside the hole in the Tokyo box');
  assert.equal(tzOf(50.04, 10.23), 'Europe/Berlin');
  assert.equal(tzOf(54.5, 13.5), 'Europe/Berlin', 'the second polygon of a MultiPolygon');
  assert.equal(tzOf(41.47, -87.06), 'America/Chicago');
  assert.equal(tzOf(0, 0), null);
});
const osm = JSON.parse(read('overpass-sample.json'));
const split = splitOverpass(osm);
ctx.stations = split.stations;

check('stations: split from the stores, the nearest within 1 km', () => {
  assert.equal(split.stations.length, 4);
  assert.equal(split.shops.length, 12);
  assert.deepEqual(nearestStation(33.5889088, 130.3959936, split.stations), ['西鉄福岡（天神）', 'Fukuoka (Tenjin)', 320]);
  assert.deepEqual(nearestStation(33.2363713, 131.6104603, split.stations), ['大分', 'Ōita', 590]);
  assert.equal(nearestStation(35, 135, split.stations), null);
});

const osmRows = split.shops.map((el) => osmRow(el, ctx)).filter(Boolean);
const byId = Object.fromEntries(osmRows.map((r) => [r.id, r]));
check('OSM rows: which are kept, and their fields', () => {
  assert.deepEqual(osmRows.map((r) => r.id).sort(), [
    'osm-n1', 'osm-n10766098229', 'osm-n10891459032', 'osm-n11904125871', 'osm-n13018959173', 'osm-n13929401009', 'osm-n2637017596', 'osm-n5449746068', 'osm-w341923039',
  ]);
  const h = byId['osm-n13018959173'];
  assert.equal(h.name, '晴れる屋 福岡店');
  assert.equal(h.country, 'JP');
  assert.equal(h.tz, 'Asia/Tokyo');
  assert.deepEqual(h.station, ['西鉄福岡（天神）', 'Fukuoka (Tenjin)', 320]);
  assert.equal(h.opening_hours, 'Mo-Fr 15:00-23:30, Sa-Su 10:00-23:00');
  assert.deepEqual(h.hours[5], [[600, 1380]]);
  assert.equal(h.tcg, 1);
  const korea = byId['osm-n10766098229'];
  assert.equal(korea.country, 'KR');
  assert.equal(korea.station, null, 'stations only for Japan');
  assert.equal(korea.name, '레드버튼 전남대점');
  assert.equal(korea.name_en, 'Red Button');
  const seaside = byId['osm-n10891459032'];
  assert.equal(seaside.x, 'https://x.com/saikorodo_SS');
  assert.equal(seaside.instagram, 'https://www.instagram.com/saikorodoseaside/');
  assert.equal(byId['osm-w341923039'].country, 'US');
  assert.equal(byId['osm-w341923039'].tz, 'America/Los_Angeles');
  assert.equal(byId['osm-n13929401009'].tz, 'America/Chicago');
  assert.equal(byId['osm-n13929401009'].address, '118 East Lincolnway, Valparaiso, IN 46383');
  assert.equal(byId['osm-n1'].tz, null, 'no zone at 0,0: the build leaves it out');
  assert.equal(byId['osm-n5449746068'].address, '〒870-0021 大分県大分市府内町2丁目5-40 盛文堂ビル 4F');
  assert.equal(byId['osm-n5449746068'].city, '大分市');
  assert.equal(byId['osm-n5449746068'].region, '大分県');
});

// -------------------------------------------------------------- curated
const good = validateCurated(JSON.parse(read('curated-good.json')), ctx);
check('curated: the good rows pass, with zones from coordinates or the country', () => {
  assert.deepEqual(good.errors, []);
  assert.equal(good.rows.length, 4);
  const [fukuoka, akiba, kumpel] = good.rows;
  assert.equal(fukuoka.tz, 'Asia/Tokyo');
  assert.deepEqual(fukuoka.hours[7], [[600, 1380]]);
  assert.equal(fukuoka.events_url, 'https://www.hareruyamtg.com/ja/events/?shop=3', "Hareruya's calendar for store 3, a link");
  assert.equal('pos_src' in fukuoka, false, 'where a position came from is not published');
  assert.deepEqual(fukuoka.station, ['西鉄福岡（天神）', 'Fukuoka (Tenjin)', 310], 'the nearest station from its own coordinates');
  assert.equal(akiba.tz, 'Asia/Tokyo', "Japan's only zone, with no coordinates");
  assert.deepEqual(akiba.station, ['秋葉原', 'Akihabara', null]);
  assert.equal(akiba.noOsm, true);
  assert.equal(kumpel.osm, 'node/2637017596');
  assert.equal(kumpel.tz, null, 'Germany has two zones and the row no coordinates, but it names its OSM object: filled in the merge');
});
check('curated: Germany with no coordinates is refused only when nothing names its zone', () => {
  const r = validateCurated({ v: 1, shops: [{ id: 'de-alone', name: 'Alone', country: 'DE', checked: '2026-12-18' }] }, ctx);
  assert.match(r.errors[0], /no time zone/);
});
const bad = validateCurated(JSON.parse(read('curated-bad.json')), ctx);
check('curated: every bad row is refused, each for its own reason', () => {
  const why = (id) => bad.errors.filter((e) => e.includes(`(${id})`)).join(' | ');
  assert.match(why('Bad_Id'), /lowercase slug/);
  assert.match(why('osm-n1'), /not starting "osm-"/);
  assert.match(why('dup'), /id used twice/);
  assert.match(why('plain-http'), /website must be an https link/);
  assert.match(why('bad-hours'), /opening_hours/);
  assert.match(why('bad-wpn'), /locator\.wizards\.com/);
  assert.match(why('us-no-zone'), /no time zone/);
  assert.match(why('wrong-country'), /in KR, not JP/);
  assert.match(why('no-checked'), /checked/);
  assert.match(why('bad-format'), /formats/);
  assert.match(why('lat-alone'), /lat and lon go together/);
  assert.match(why('extra-field'), /unknown field "rating"/);
  assert.match(why('hareruya-narita'), /slug of HARERUYA_SHOPS/);
  assert.match(why('hareruya-narita'), /store 2, which has closed/);
  assert.match(why('hareruya-sapporo'), /\?shop=4, the store's own calendar/);
  assert.match(why('not-hareruya'), /only on a Hareruya store's row/);
  assert.match(why('bad-pos-src'), /pos_src must be/);
  assert.match(why('pos-src-alone'), /pos_src needs lat and lon/);
  assert.match(why('position-no-src'), /lat\/lon need pos_src/, 'a typed-in position is refused');
  assert.match(why('hareruya-kofu'), /needs its calendar, events_url https:\/\/www\.hareruyamtg\.com\/ja\/events\/\?shop=20/);
  // One message each (lat-alone gets two: lat without lon is also out of range; hareruya-narita two: not a store, and closed).
  for (const id of ['Bad_Id', 'osm-n1', 'plain-http', 'bad-hours', 'bad-wpn', 'us-no-zone', 'wrong-country', 'no-checked', 'bad-format', 'extra-field', 'hareruya-sapporo', 'not-hareruya', 'bad-pos-src', 'pos-src-alone', 'position-no-src', 'hareruya-kofu']) {
    assert.equal(bad.errors.filter((e) => e.includes(`(${id})`)).length, 1, `${id}: one problem`);
  }
  assert.equal(bad.rows.length, 1, 'only the first "dup" is clean');
  assert.equal(validateCurated({ shops: [] }, ctx).errors.length, 1, 'no "v": 1');
});

// ------------------------------------------------------ the geocoder's rules
// Results trimmed from Nominatim's answers of 2026-12-18 (ODbL), as kept in data/shops-curated.nominatim/.
const jp = (iso, rest) => ({ ...rest, 'ISO3166-2-lvl4': iso, country: '日本', country_code: 'jp' });
check("geocoder: a feature whose places are its street's is 'house' or nothing; places and street-less features keep their chome", () => {
  const niigata = { region: '新潟県', city: '新潟市中央区', address: '〒950-0911 新潟県新潟市中央区笹口1-10 北都ビル202号室' };
  const building = { osm_type: 'way', osm_id: 1371961241, category: 'building', type: 'yes', name: '丸新照明', address: jp('JP-15', { building: '丸新照明', road: '都市計画道路新潟駅東線', neighbourhood: '笹口一丁目', quarter: '笹口', suburb: '中央区', city: '新潟市', province: '新潟県' }) };
  assert.equal(placedByStreet(building), true);
  assert.equal(precisionOf(niigata, building), null, "labelled 笹口一丁目 after its street, 1.3 km from 新潟駅 and 1.4 km from the street's ways there: refused");
  assert.match(refusal(niigata, building), /its places are its street's \(都市計画道路新潟駅東線\)/);
  const machida = { region: '東京都', city: '町田市', address: '〒194-0021 東京都町田市中町1丁目1−4 No.R町田北ビル301' };
  const office = { osm_type: 'way', osm_id: 310794914, category: 'office', type: 'government', name: '東京都町田合同庁舎', address: jp('JP-13', { office: '東京都町田合同庁舎', road: '町田街道', neighbourhood: '中町一丁目', quarter: '中町', city: '町田市' }) };
  assert.equal(precisionOf(machida, office), null);
  // The same street-placed building, but its own block and house number are the address's (1-4): a house.
  const numbered = { ...office, address: { ...office.address, block_number: '1', house_number: '4' } };
  assert.equal(precisionOf(machida, numbered), 'house');
  // No road in the address: its places are its own (a traffic signal named after its crossing, a police box with its number).
  const chiba = { region: '千葉県', city: '千葉市中央区', address: '〒260-0015 千葉県千葉市中央区富士見2丁目2-3 吉田興業第一ビル5F' };
  const signal = { osm_type: 'node', osm_id: 1539116714, category: 'highway', type: 'traffic_signals', name: '中央区富士見二丁目', address: jp('JP-12', { highway: '中央区富士見二丁目', neighbourhood: '富士見二丁目', suburb: '中央区', city: '千葉市', province: '千葉県' }) };
  assert.equal(placedByStreet(signal), false);
  assert.equal(precisionOf(chiba, signal), 'block');
  const yokohama = { region: '神奈川県', city: '横浜市西区', address: '〒220-0005 神奈川県横浜市西区南幸1-11-2 浜西ビル4階' };
  const koban = { osm_type: 'node', osm_id: 1420822631, category: 'amenity', type: 'police', name: '横浜駅相鉄口交番', address: jp('JP-14', { amenity: '横浜駅相鉄口交番', house_number: '1', neighbourhood: '南幸一丁目', quarter: '南幸', suburb: '西区', city: '横浜市', province: '神奈川県' }) };
  assert.equal(precisionOf(yokohama, koban), 'block');
  // A chome's own boundary is never street-placed; another chome of the town is refused as before.
  const namba = { region: '大阪府', city: '大阪市浪速区', address: '大阪府大阪市浪速区難波中２丁目２−１５ 高砂ビル 5F' };
  const chome = { osm_type: 'relation', osm_id: 16640319, category: 'boundary', type: 'administrative', name: '難波中二丁目', address: jp('JP-27', { neighbourhood: '難波中二丁目', suburb: '浪速区', city: '大阪市', province: '大阪府' }) };
  assert.equal(precisionOf(namba, chome), 'block');
  assert.equal(precisionOf(namba, { ...chome, name: '難波中三丁目', address: { ...chome.address, neighbourhood: '難波中三丁目' } }), null);
  const crossing = { osm_type: 'node', osm_id: 412489543, category: 'highway', type: 'traffic_signals', name: '難波中2丁目', address: jp('JP-27', { highway: '難波中2丁目', road: '蔵前通', neighbourhood: '難波中二丁目', suburb: '浪速区', city: '大阪市', province: '大阪府' }) };
  assert.equal(precisionOf(namba, crossing), null, 'a signal on a named road is placed by that road');
});

// ------------------------------------------------------------------ merge
const curatedRows = good.rows;
const merged = mergeShops(
  osmRows.filter((r) => r.tz),
  curatedRows,
);
const out = Object.fromEntries(merged.rows.map((r) => [r.id, r]));
check('merge: curated rows win, keep their ids, take the missing fields from OSM', () => {
  assert.deepEqual(merged.matches, [
    ['hareruya-fukuoka', 'node/13018959173'],
    ['example-kartenkumpel', 'node/2637017596'],
  ]);
  assert.equal(out['osm-n13018959173'], undefined, 'the matched OSM row is gone');
  const f = out['hareruya-fukuoka'];
  assert.equal(f.source, 'curated');
  assert.equal(f.osm, 'node/13018959173');
  assert.equal(f.opening_hours, 'Mo-Fr 15:00-23:30; Sa,Su,PH 10:00-23:00', 'the curated hours win');
  assert.equal(f.wpn, 'https://locator.wizards.com/store/0000');
  const k = out['example-kartenkumpel'];
  assert.equal(k.phone, '+49 9721 000000');
  assert.equal(k.website, 'https://kartenkumpel.de/', 'from OSM');
  assert.equal(k.tz, 'Europe/Berlin', 'from OSM');
  assert.equal(k.lat, 50.04352);
  assert.ok(out['osm-n5449746068'], 'a name that does not match is not merged, however near');
  assert.ok(out['example-oita-no-match']);
  assert.equal(out['osm-n1'], undefined, 'no zone: left out by the build');
  const ids = merged.rows.map((r) => r.id);
  assert.deepEqual(ids, [...ids].sort());
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(merged.rows.every((r) => r.tz && r.country));
});
check('merge: a chain name alone matches when it is the only one near; several warn', () => {
  const osmAt = (id, name, lat, lon, name_en = null) => ({ id: `osm-n${id}`, source: 'osm', osm: `node/${id}`, name, name_en, lat, lon, tz: 'Asia/Tokyo', country: 'JP', phone: `+81 ${id}` });
  const hiroshima = { ...curatedRows[0], id: 'hareruya-hiroshima', name: '晴れる屋 広島店', name_en: 'Hareruya Hiroshima', osm: null, noOsm: false, lat: 34.39444, lon: 132.45762, phone: null };
  const one = mergeShops([osmAt(1, '晴れる屋', 34.39624, 132.45762, 'Hareruya'), osmAt(2, 'カードン', 34.39450, 132.45770)], [hiroshima]);
  assert.deepEqual(one.matches, [['hareruya-hiroshima', 'node/1']], '200 m away, the only Hareruya there');
  assert.equal(one.rows.find((r) => r.id === 'hareruya-hiroshima').phone, '+81 1');
  const two = mergeShops([osmAt(1, 'Hareruya', 34.39624, 132.45762), osmAt(3, 'HARERUYA', 34.39300, 132.45762)], [hiroshima]);
  assert.deepEqual(two.matches, []);
  assert.match(two.warnings.join(), /several OSM stores near it could be it \(node\/3 "HARERUYA" 160 m, node\/1 "Hareruya" 200 m\): give it osm/);
  const exact = mergeShops([osmAt(1, 'Hareruya', 34.39624, 132.45762), osmAt(4, '晴れる屋 広島店', 34.39600, 132.45762)], [hiroshima]);
  assert.deepEqual(exact.matches, [['hareruya-hiroshima', 'node/4']], 'the same name wins over a chain name');
  const far = mergeShops([osmAt(1, '晴れる屋', 34.39800, 132.45762)], [hiroshima]);
  assert.deepEqual(far.matches, [], 'past NEAR_M');
});
check('merge: a named OSM object missing this week, or claimed twice, warns', () => {
  const r = mergeShops(osmRows.filter((x) => x.tz), [
    { ...curatedRows[2], id: 'a', osm: 'node/999' },
    { ...curatedRows[2], id: 'b' },
    { ...curatedRows[2], id: 'c' },
  ]);
  assert.match(r.warnings.join('\n'), /node\/999 is not among/);
  assert.match(r.warnings.join('\n'), /matched by another curated row/);
});

check('Japan lists only stores checked by hand; what Magic they sell is packs only or everything', () => {
  assert.deepEqual([{ source: 'osm', country: 'JP' }, { source: 'curated', country: 'JP' }, { source: 'osm', country: 'US' }].map(isListed), [false, true, true]);
  const one = (mtg_stock) => validateCurated({ v: 1, shops: [{ id: 'a', name: 'A', country: 'JP', tz: 'Asia/Tokyo', checked: '2026-12-24', ...(mtg_stock ? { mtg_stock } : {}) }] }, { tzOf: () => null, countryOf: () => null, zonesOf: () => [], stations: [] });
  assert.deepEqual(['new', 'all', undefined].map((s) => one(s).rows[0].mtg_stock), ['new', 'all', null]);
  assert.match(one('some').errors.join(), /mtg_stock/);
  assert.equal(shopsFile(one('new').rows, '2026-12-24').shops[0][COL.mtg_stock], 'new');
});

// ------------------------------------------------------------------- file
check('calendars: use a verified branch only, retain its id and honor a reviewed link', () => {
  assert.equal(new Set(STORE_CALENDARS.map((row) => row.id)).size, STORE_CALENDARS.length);
  assert.deepEqual([...new Set(STORE_CALENDARS.map((row) => row.country))].sort(), ['AU', 'CA', 'FR', 'GB', 'US']);
  for (const { url, ...identity } of STORE_CALENDARS) {
    assert.equal(httpsUrl(url), url);
    const row = Object.freeze({ ...identity, source: 'osm', events_url: null });
    const published = (input) => shopsFile([input], '2026-12-20').shops[0];
    assert.deepEqual(published(row), rowArray({ ...row, events_url: url }));
    for (const key of ['id', 'name', 'address', 'country', 'source']) {
      const changed = { ...row, [key]: 'changed' };
      assert.deepEqual(published(changed), rowArray(changed), key);
    }
    const reviewed = { ...row, events_url: 'https://example.com/approved' };
    assert.deepEqual(published(reviewed), rowArray(reviewed));
  }
});

check('file: the shape, rows as arrays with trailing nulls left off', () => {
  const file = shopsFile(merged.rows, '2026-12-18');
  assert.equal(file.v, SHOPS_FORMAT);
  assert.equal(file.credit, OSM_CREDIT);
  assert.equal(file.license, 'ODbL-1.0');
  assert.deepEqual(file.fields, FIELDS);
  const korea = file.shops.find((r) => r[COL.id] === 'osm-n10766098229');
  assert.equal(korea[COL.opening_hours], 'Mo-Su 00:00-01:00,12:00-24:00');
  assert.ok(korea.length <= FIELDS.length && korea[korea.length - 1] !== null);
  assert.deepEqual(rowArray({ id: 'x', source: 'osm' }), ['x', 'osm']);
  const f = file.shops.find((r) => r[COL.id] === 'hareruya-fukuoka');
  assert.deepEqual(f[COL.formats], ['standard', 'modern', 'commander', 'draft']);
  assert.deepEqual(f[COL.entrance], { en: '6th floor', ja: '6階' });
  assert.equal(f[COL.events_url], 'https://www.hareruyamtg.com/ja/events/?shop=3', 'the calendar link is published');
  assert.equal(f[COL.seats], 120);
  assert.deepEqual(JSON.parse(shopsText(file)), file, 'the written text reads back as the file');
  assert.ok(shopsText(file).split('\n').length >= file.shops.length + 2, 'a row a line');
});
check('file: `updated` moves only when a store changed', () => {
  const first = shopsFile(merged.rows, '2026-12-11');
  const again = shopsFile(merged.rows, '2026-12-18', first);
  assert.equal(again.updated, '2026-12-11');
  assert.equal(shopsText(again), shopsText(first));
  const changed = shopsFile(merged.rows.map((r) => (r.id === 'hareruya-fukuoka' ? { ...r, phone: '+81 92 000 0000' } : r)), '2026-12-18', first);
  assert.equal(changed.updated, '2026-12-18');
  assert.ok(!sameShops(first, changed));
});
check('counts by country', () => {
  assert.deepEqual(countByCountry([{ country: 'JP' }, { country: 'US' }, { country: 'JP' }, { country: null }]), [['JP', 2], ['??', 1], ['US', 1]]);
});

// ----------------------------------------------- the real curated file
check("the curated file: valid; each Hareruya store links its own calendar, none closed; positions name their source", () => {
  const nums = Object.values(HARERUYA_SHOPS);
  assert.equal(nums.length, 32);
  assert.equal(new Set(nums).size, 32);
  assert.deepEqual(HARERUYA_CLOSED, [2, 12]);
  assert.deepEqual([...nums, ...HARERUYA_CLOSED].sort((a, b) => a - b), Array.from({ length: 34 }, (_, i) => i + 1), "Hareruya's calendar numbers its stores 1 to 34");
  const json = JSON.parse(fs.readFileSync(new URL('../data/shops-curated.json', import.meta.url), 'utf8'));
  // The fixture's time zone boxes are made up: no zone from coordinates here, Japan's only zone from the country.
  const realCtx = { tzOf: () => null, countryOf: () => null, zonesOf: (cc) => (cc === 'JP' ? ['Asia/Tokyo'] : []), stations: [] };
  const r = validateCurated(json, realCtx);
  assert.deepEqual(r.errors, []);
  const hareruya = r.rows.filter((x) => x.id.startsWith('hareruya-'));
  assert.equal(hareruya.length, 32);
  for (const x of hareruya) assert.equal(x.events_url, `https://www.hareruyamtg.com/ja/events/?shop=${HARERUYA_SHOPS[x.id.slice(9)]}`, x.id);
  assert.ok(!json.shops.some((x) => /^hareruya-(narita|nomeruya)$/.test(x.id) || /hareruyamtg\.com\/.*[?&]shop=(2|12)(\D|$)/.test(`${x.website ?? ''} ${x.events_url ?? ''}`)), 'no closed store');
  const file = shopsFile(r.rows, '2026-12-18');
  assert.equal(file.shops.filter((row) => /^https:\/\/www\.hareruyamtg\.com\/ja\/events\/\?shop=\d+$/.test(row[COL.events_url] ?? '')).length, 32, 'every calendar link reaches the file');
  for (const x of json.shops) if (x.lat !== undefined) assert.match(x.pos_src ?? '', POS_SRC, `${x.id}: a position without its source`);
});
check("the curated file's positions: each is an answer in its row's own cache file, at that answer's place, still accepted at its precision", () => {
  const json = JSON.parse(fs.readFileSync(new URL('../data/shops-curated.json', import.meta.url), 'utf8'));
  const dir = new URL(`../${CACHE_DIR}/`, import.meta.url);
  let n = 0;
  for (const x of json.shops) {
    if (x.pos_src === undefined) continue;
    const [, type, id, precision] = POS_SRC.exec(x.pos_src);
    const file = new URL(`${x.id}.json`, dir);
    assert.ok(fs.existsSync(file), `${x.id}: no ${CACHE_DIR}/${x.id}.json`);
    const results = JSON.parse(fs.readFileSync(file, 'utf8')).asked.filter((a) => a.status === 200).flatMap((a) => a.results);
    const r = results.find((y) => y.osm_type === type && String(y.osm_id) === id);
    assert.ok(r, `${x.id}: ${type}/${id} is not in its own cache file`);
    assert.deepEqual([x.lat, x.lon], [Math.round(Number(r.lat) * 1e5) / 1e5, Math.round(Number(r.lon) * 1e5) / 1e5], `${x.id}: not at ${type}/${id}'s place`);
    assert.equal(refusal(x, r), null, `${x.id}: the rules now refuse ${type}/${id}`);
    assert.equal(precisionOf(x, r), precision, `${x.id}: ${type}/${id} is no longer ${precision}`);
    n++;
  }
  assert.equal(n, json.shops.filter((x) => x.lat !== undefined).length, 'every position was checked');
});

// -------------------------------------------------------------------- zip
check('zip: a deflated and a stored entry', () => {
  const entries = [
    ['combined.json', Buffer.from('{"type":"FeatureCollection","features":[]}'), 8],
    ['readme.txt', Buffer.from('stored'), 0],
  ];
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, data, method] of entries) {
    const body = method === 8 ? deflateRawSync(data) : data;
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, body);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  const zip = Buffer.concat([...locals, dir, end]);
  assert.equal(readZipEntry(zip, null, inflateRawSync).toString(), '{"type":"FeatureCollection","features":[]}');
  assert.equal(readZipEntry(zip, 'readme.txt', inflateRawSync).toString(), 'stored');
  assert.throws(() => readZipEntry(zip, 'missing', inflateRawSync), /not in the zip/);
  assert.throws(() => readZipEntry(Buffer.from('not a zip at all, just text....'), null, inflateRawSync), /not a zip/);
});

console.log(`All ${passed} checks passed.`);
