// Checks scripts/hareruya-data.mjs, the pure part of the Hareruya build,
// on product names seen on the site: how a single's name is read (finish,
// number, frames, set code, names; lots refused), set codes, the match to
// a Scryfall printing (by number, by '★' number, by a unique name, a
// token's set), the cheapest-in-stock rule, the rows, and the sealed side
// (language, kind, the match to the app's products).
//
//   node scripts/hareruya-data-check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  buildScryfallIndex,
  cardRows,
  cardsBody,
  deckWords,
  matchSealed,
  matchSingle,
  namesAgree,
  nameKey,
  normalizeNumber,
  normalizeSetCode,
  parseSealedName,
  parseSingleName,
  pickPrices,
  readAll,
  scryfallCardSummary,
  sealedBody,
  sealedLanguage,
} from './hareruya-data.mjs';

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log(`ok ${passed} ${name}`);
};

check('a plain single: number, names, set code', () => {
  const p = parseSingleName('(043)《理論家、ジェイス・ベレレン/The Theorist, Jace Beleren》[FRA] 青R');
  assert.equal(p.finish, 'nonfoil');
  assert.equal(p.number, '043');
  assert.equal(p.code, 'FRA');
  assert.deepEqual(p.english, ['The Theorist, Jace Beleren']);
  assert.deepEqual(p.frames, []);
});

check('foil, etched and textured tags; frames; notes; a double-faced card', () => {
  assert.equal(parseSingleName('【Foil】(179)《こだまの大広間/Hall of Echoes》[FRA] 土地R').finish, 'foil');
  const e = parseSingleName('【エッチング・Foil】(1117)■ボーダーレス■《思考囲い/Thoughtseize》[SLD] 黒R');
  assert.equal(e.finish, 'etched');
  assert.equal(e.number, '1117');
  assert.deepEqual(e.frames, ['ボーダーレス']);
  assert.equal(e.code, 'SLD');
  const t = parseSingleName('【テクスチャー・Foil】(469)■ボーダーレス■《知りたがりの学徒、タミヨウ/Tamiyo, Inquisitive Student》/《老練の学匠、タミヨウ/Tamiyo, Seasoned Scholar》[MH3-BF] 青R');
  assert.equal(t.finish, 'foil');
  assert.deepEqual(t.english, ['Tamiyo, Inquisitive Student', 'Tamiyo, Seasoned Scholar']);
  assert.equal(t.code, 'MH3-BF');
  const n = parseSingleName('【Foil】(090)■日本画■《悪魔の教示者/Demonic Tutor》※コレクターブースター版[STA-JP] 黒R');
  assert.equal(n.number, '090');
  assert.equal(n.code, 'STA-JP');
  const old = parseSingleName('■黒枠■《稲妻/Lightning Bolt》[4EDBB] 赤C');
  assert.equal(old.number, null);
  assert.deepEqual(old.frames, ['黒枠']);
  assert.equal(old.code, '4EDBB');
});

check('lots, sets of four and graded cards are refused', () => {
  assert.equal(parseSingleName('【委託商品/4枚セット】《稲妻/Lightning Bolt》[LEB] HP x 4'), null);
  assert.equal(parseSingleName('(001)《Black Lotus》[LEA] PSA 8'), null);
  assert.equal(parseSingleName(''), null);
});

check('set codes: suffixes off, aliases, unknown kept for the report', () => {
  assert.equal(normalizeSetCode('FRA'), 'fra');
  assert.equal(normalizeSetCode('MH3-BF'), 'mh3');
  assert.equal(normalizeSetCode('STA-JP'), 'sta');
  assert.equal(normalizeSetCode('4EDBB'), '4bb');
  assert.equal(normalizeSetCode('3EDBB'), 'fbb');
  assert.equal(normalizeSetCode('10ED'), '10e');
  assert.equal(normalizeSetCode('FAL'), 'fem');
  assert.equal(normalizeSetCode('XYZZY'), 'xyzzy');
  assert.equal(normalizeSetCode(null), '');
});

check('numbers and names as both sides compare them', () => {
  assert.equal(normalizeNumber('043'), '43');
  assert.equal(normalizeNumber('043a'), '43a');
  assert.equal(normalizeNumber('43★'), '43★');
  assert.equal(normalizeNumber('0'), '0');
  assert.equal(nameKey("Jace's Mindseeker"), 'jace s mindseeker');
  assert.equal(nameKey('Lim-Dûl the Necromancer'), 'lim dul the necromancer');
});

const cards = [
  { id: 'a', set: 'fra', collector_number: '43', name: 'The Theorist, Jace Beleren', faces: [], special: false },
  { id: 'b', set: 'fra', collector_number: '343', name: 'The Theorist, Jace Beleren', faces: [], special: true },
  { id: 'c', set: '4ed', collector_number: '210', name: 'Lightning Bolt', faces: [], special: false },
  { id: 'd', set: 'sta', collector_number: '90', name: 'Demonic Tutor', faces: [], special: false },
  { id: 'e', set: 'war', collector_number: '4★', name: 'Ajani, the Greathearted', faces: [], special: false },
  { id: 'f', set: 'mh3', collector_number: '469', name: 'Tamiyo, Inquisitive Student // Tamiyo, Seasoned Scholar', faces: ['Tamiyo, Inquisitive Student', 'Tamiyo, Seasoned Scholar'], special: true },
  { id: 'g', set: 'tfdc', collector_number: '1', name: 'Angel // Angel', faces: ['Angel', 'Angel'], special: false },
  { id: 'h', set: 'lea', collector_number: '1', name: 'Forest', faces: [], special: false },
  { id: 'i', set: 'lea', collector_number: '2', name: 'Forest', faces: [], special: false },
];
const index = buildScryfallIndex(cards);

check('a match by set and number, by name when unique, by the plain printing, a ★ number, a token', () => {
  assert.equal(matchSingle(parseSingleName('(043)《理論家、ジェイス・ベレレン/The Theorist, Jace Beleren》[FRA] 青R'), 'The Theorist, Jace Beleren', index).id, 'a');
  assert.equal(matchSingle(parseSingleName('(343)■ボーダーレス■《理論家、ジェイス・ベレレン/The Theorist, Jace Beleren》[FRA-BF] 青R'), 'The Theorist, Jace Beleren', index).id, 'b');
  assert.equal(matchSingle(parseSingleName('《稲妻/Lightning Bolt》[4ED] 赤C'), 'Lightning Bolt', index).id, 'c');
  // Two printings of the name, no number: the plain one when the name describes no frame.
  assert.equal(matchSingle(parseSingleName('《理論家、ジェイス・ベレレン/The Theorist, Jace Beleren》[FRA] 青R'), 'The Theorist, Jace Beleren', index).id, 'a');
  assert.equal(matchSingle(parseSingleName('(090)■日本画■《悪魔の教示者/Demonic Tutor》[STA-JP] 黒R'), 'Demonic Tutor', index).id, 'd');
  assert.equal(matchSingle(parseSingleName('(004)■日本画■《巨智、アジャニ/Ajani, the Greathearted》[WAR] 白R'), 'Ajani, the Greathearted', index).id, 'e');
  assert.equal(matchSingle(parseSingleName('【テクスチャー・Foil】(469)■ボーダーレス■《A/Tamiyo, Inquisitive Student》/《B/Tamiyo, Seasoned Scholar》[MH3-BF] 青R'), 'Tamiyo, Inquisitive Student', index).id, 'f');
  assert.equal(matchSingle(parseSingleName('(001/002)《天使+天使トークン/Angel+Angel Token》[FDC] 白/白'), null, index).id, 'g');
});

check('a number is trusted only when the names agree; tokens and emblems by their bare names', () => {
  const bolt = { name: 'Lightning Bolt', faces: [] };
  assert.equal(namesAgree(parseSingleName('(210)《稲妻/Lightning Bolt》[4ED] 赤C'), 'Lightning Bolt', bolt), true);
  assert.equal(namesAgree(parseSingleName('(210)《巨大化/Giant Growth》[4ED] 緑C'), 'Giant Growth', bolt), false);
  assert.equal(namesAgree(parseSingleName('(001/002)《天使+天使トークン/Angel+Angel Token》[FDC] 白/白'), null, { name: 'Angel // Angel', faces: ['Angel', 'Angel'] }), true);
  assert.equal(namesAgree(parseSingleName('(017/018)《紋章(遵守の冷気、チャンドラ)/Emblem Chandra, Chill of Compliance》[FRA]'), null, { name: 'Chandra, Chill of Compliance Emblem', faces: [] }), true);
  assert.equal(namesAgree(parseSingleName('(001)《Black Lotus》[LEA]'), null, bolt), false);
  // Hareruya's number names another card: the name decides when it is unique in the set.
  const two = buildScryfallIndex([
    { id: 'k', set: 'tmc', collector_number: '8', name: 'Endless Foot Assault', faces: [] },
    { id: 'l', set: 'tmc', collector_number: '12', name: 'Krang, Dimension X Overlord', faces: [] },
  ]);
  assert.equal(matchSingle(parseSingleName('(008)《Krang, Dimension X Overlord》[TMC]'), 'Krang, Dimension X Overlord', two).id, 'l');
  // In a promo set, a prerelease listing takes the "s" number and a promo pack the "p" one.
  const promos = buildScryfallIndex([
    { id: 'p', set: 'pone', collector_number: '10p', name: 'Elesh Norn, Mother of Machines', faces: [] },
    { id: 's', set: 'pone', collector_number: '10s', name: 'Elesh Norn, Mother of Machines', faces: [] },
    { id: 'base', set: 'one', collector_number: '10', name: 'Elesh Norn, Mother of Machines', faces: [] },
  ]);
  assert.equal(matchSingle(parseSingleName('【Foil】■プレリリース■《機械の母、エリシュ・ノーン/Elesh Norn, Mother of Machines》[ONE-PRE] 白R'), 'Elesh Norn, Mother of Machines', promos).id, 's');
  assert.equal(matchSingle(parseSingleName('(010)■プロモスタンプ付■《機械の母、エリシュ・ノーン/Elesh Norn, Mother of Machines》[Pスタンプ_ONE] 白R'), 'Elesh Norn, Mother of Machines', promos).id, 'p');
  assert.equal(normalizeSetCode('Pスタンプ_ONE'), 'pone');
  assert.equal(normalizeSetCode('ONE-PRE'), 'pone');
  assert.equal(normalizeSetCode('40K-SF'), '40k');
  assert.equal(normalizeSetCode('NvO/DDR'), 'ddr');
  assert.equal(normalizeSetCode('PWシンボル付き再版'), 'plst');
  // 7th Edition's sample-deck copies are "★" numbers; the plain one is the card.
  const seventh = buildScryfallIndex([
    { id: 'g', set: '7ed', collector_number: '190', name: 'Goblin King', faces: [], retro: true },
    { id: 'g★', set: '7ed', collector_number: '190★', name: 'Goblin King', faces: [], retro: true },
  ]);
  assert.equal(matchSingle(parseSingleName('《ゴブリンの王/Goblin King》[7ED] 赤R'), 'Goblin King', seventh).id, 'g');
});

check('what does not match says why', () => {
  assert.equal(matchSingle(null, 'x', index).why, 'lot');
  assert.equal(matchSingle(parseSingleName('《稲妻/Lightning Bolt》[XYZ] 赤C'), 'Lightning Bolt', index).why, 'unknown set XYZ');
  // A number Scryfall does not have falls back to a name unique in the set, else says so.
  assert.equal(matchSingle(parseSingleName('(999)《稲妻/Lightning Bolt》[4ED] 赤C'), 'Lightning Bolt', index).id, 'c');
  assert.equal(matchSingle(parseSingleName('(999)《森/Forest》[LEA] 土地C'), 'Forest', index).why, 'number not in set');
  assert.equal(matchSingle(parseSingleName('《森/Forest》[LEA] 土地C'), 'Forest', index).why, 'several printings, no number');
  assert.equal(matchSingle(parseSingleName('《稲妻/Lightning Bolt》[FRA] 赤C'), 'Lightning Bolt', index).why, 'name not in set');
});

const feedback = JSON.parse(readFileSync(new URL('./fixtures/hareruya-feedback-2026-10-23.json', import.meta.url), 'utf8'));
const feedbackIndex = buildScryfallIndex(feedback.printings);

check('feedback #19: regular WAR, alternate artwork and both prerelease artworks keep their own prices', () => {
  const docs = feedback.listings.filter((d) => d.card_name === 'Nicol Bolas, Dragon-God').map((d) => {
    const parsed = parseSingleName(d.product_name);
    const match = matchSingle(parsed, d.card_name, feedbackIndex);
    assert.equal(match.id, d.expected, `product ${d.product}`);
    return { ...d, parsed, id: match.id };
  });
  const cells = pickPrices(docs);
  assert.equal(cells.get('98b68dea-a7be-4f99-8a50-4c8cf0e0f7a9|ja|foil').price, 1500);
  // The in-stock partial-gloss foil wins within the alternate artwork;
  // its price can never flow into the regular artwork's cell.
  assert.equal(cells.get('c4a5770e-533d-479f-b469-1fbef08614c1|ja|foil').price, 12000);
  assert.equal(cells.get('68504179-5d31-4cbd-8562-fba8d3013baa|en|foil').price, 3500);
  assert.equal(cells.get('f1c8a552-eca4-477d-8f78-edaa9dfb9a9d|ja|foil').price, 16000);
  assert.equal(cells.get('43f7dad3-fd67-4a6b-8daa-dbda75d995c5|ja|foil').price, 1000);
});

check('an absent WAR artwork or promo kind never borrows the remaining version', () => {
  for (const product of ['72503', '72539', '72562', '142956']) {
    const d = feedback.listings.find((d) => d.product === product);
    const missing = buildScryfallIndex(feedback.printings.filter((c) => c.id !== d.expected));
    assert.equal(matchSingle(parseSingleName(d.product_name), d.card_name, missing).id, null, product);
  }
  const plain = feedback.listings[0];
  const artOnly = buildScryfallIndex(feedback.printings.filter((c) => c.id !== plain.expected));
  assert.equal(matchSingle(parseSingleName(plain.product_name), plain.card_name, artOnly).id, null);
  // A numbered generic prerelease must use s, never the promo-pack p.
  const promos = buildScryfallIndex([
    { id: 'pack', set: 'pone', collector_number: '10p', name: 'Elesh Norn, Mother of Machines' },
    { id: 'release', set: 'pone', collector_number: '10s', name: 'Elesh Norn, Mother of Machines' },
  ]);
  const parsed = parseSingleName('【Foil】(010)■プレリリース■《Elesh Norn, Mother of Machines》[ONE-PRE]');
  assert.equal(matchSingle(parsed, 'Elesh Norn, Mother of Machines', promos).id, 'release');
  const packOnly = buildScryfallIndex([promos.byNumber.get('pone|10p')]);
  assert.equal(matchSingle(parsed, 'Elesh Norn, Mother of Machines', packOnly).id, null);
});

check('feedback #12: explicit Spotlight Series event prices the pictured Cloud #4 in each finish and language', () => {
  const docs = feedback.listings.filter((d) => d.card_name === 'Cloud, Midgar Mercenary').map((d) => {
    const parsed = parseSingleName(d.product_name);
    const match = matchSingle(parsed, d.card_name, feedbackIndex);
    assert.equal(parsed.code, 'PSPL');
    assert.equal(match.id, d.expected, `product ${d.product}, language ${d.language}`);
    return { ...d, parsed, id: match.id };
  });
  assert.deepEqual(cardRows(pickPrices(docs)), [
    ['32e03ed1-6d1e-4303-b67c-4a5a4f825e9c', 120000, 1000000, null, 450000, 4000000, null, 180032, 1],
  ]);
  const other = parseSingleName('【Foil】《Cloud, Midgar Mercenary》(統率者デッキプロモ)[流星マーク]');
  assert.equal(other.code, '流星マーク');
  assert.equal(matchSingle(other, 'Cloud, Midgar Mercenary', feedbackIndex).id, null);
  const unnamed = parseSingleName('【Foil】《Cloud, Midgar Mercenary》[流星マーク]');
  assert.equal(matchSingle(unnamed, 'Cloud, Midgar Mercenary', feedbackIndex).id, null);
});

const promo = JSON.parse(readFileSync(new URL('./fixtures/promo-families-2026-11-27.json', import.meta.url), 'utf8'));
const promoIndex = buildScryfallIndex(promo.printings);

check('2026-11-27: PWCS and judge gift promos match their one foil printing; their neighbours keep theirs', () => {
  for (const d of promo.listings) {
    const parsed = parseSingleName(d.product_name);
    assert.equal(matchSingle(parsed, d.card_name, promoIndex).id, d.expected, d.product_name);
  }
  const p = (name) => parseSingleName(name);
  assert.equal(p('【Foil】《放浪皇/The Wandering Emperor》(PWCS)[流星マーク] 白').family, 'pwcs');
  assert.equal(p('【Foil】《華やいだエルズペス/Elspeth Resplendent》(PWFM)[流星マーク] 白').family, 'pwcs');
  assert.equal(p('【Foil】《勝利の楽士/Voice of Victory》(プレインズウォーカー・シリーズ)[流星マーク] 白').family, 'pwcs');
  assert.equal(p('【Foil】■ボーダーレス■《永遠の放浪者/The Eternal Wanderer》(その他プロモ)[流星マーク] 白').family, null, 'the bare shooting-star mark is no family');
  const cradle = p("【Foil】《ガイアの揺籃の地/Gaea's Cradle》(ジャッジ褒賞)[USG-P] 土地");
  assert.equal(cradle.family, 'judge');
  assert.equal(cradle.year, null);
  assert.equal(cradle.finish, 'foil');
  assert.equal(p('【Foil】《名誉回復/Vindicate》(2007年版ジャッジ褒賞)[DCIマーク] 金').year, 2007);
  assert.equal(p('【Foil】《悪魔の教示者/Demonic Tutor》(2020年版)[ジャッジ褒賞] 黒').year, 2020);
  assert.equal(p('【Foil】《火薬樽/Powder Keg》(褒賞プログラム)[DCIマーク] 茶').family, null, 'Player Rewards is not a judge gift');
  assert.equal(p('(褒賞プログラム)■テキストレス■《調和/Harmonize》[PWシンボル付き再版] 緑R').family, null, 'a List reprint stays The List');
  // Why the refused ones are refused.
  const why = (name, card) => matchSingle(p(name), card, promoIndex).why;
  assert.equal(why('【Foil】■フルアート■《平地/Plains》(Illus.Terese Nielsen)[ジャッジ褒賞] 土地', 'Plains'), 'several printings in the promo family');
  assert.equal(why('《ケンタウルストークン/Centaur Token》(RTR)[ジャッジ褒賞] 緑', 'Centaur Token'), 'promo family listing not foil');
  assert.equal(why('《放浪皇/The Wandering Emperor》(PWCS)[流星マーク] 白', 'The Wandering Emperor'), 'promo family listing not foil');
  assert.equal(why('【Foil】《名誉回復/Vindicate》(ジャッジ褒賞)[DCIマーク] 金', 'Vindicate'), 'several printings in the promo family', 'two years and none given');
  assert.equal(why('【Foil】《名誉回復/Vindicate》(2024年版ジャッジ褒賞)[流星マーク] 金', 'Vindicate'), 'name not in the promo family', 'a year with no set never widens to the others');
  assert.equal(why('【Foil】《ヴェールのリリアナ/Liliana of the Veil》(ジャッジ褒賞)[流星マーク] 黒', 'Liliana of the Veil'), 'name not in the promo family', 'never another family or the base set');
  assert.equal(why('【Foil】■ファイレクシア語■《大修道士、エリシュ・ノーン/Elesh Norn, Grand Cenobite》(ジャッジ褒賞)[流星マーク] 白', 'Elesh Norn, Grand Cenobite'), 'Phyrexian-language promo');
  // The prices land in the foil cells of the promo printing only.
  const docs = promo.listings.map((d) => {
    const parsed = parseSingleName(d.product_name);
    return { ...d, parsed, id: matchSingle(parsed, d.card_name, promoIndex).id };
  });
  const cells = pickPrices(docs);
  assert.equal(cells.get('6e0602c9-ee32-4aa1-a6e7-3b92e3d90152|ja|foil').price, 90000, 'The Wandering Emperor PWCS #2022-4');
  assert.equal(cells.get('9a3cccac-c826-41ad-b595-4d53db1ab8fa|en|foil').price, 1200000, "Gaea's Cradle JGP #3");
  assert.equal([...cells.keys()].filter((k) => k.startsWith('9a3cccac')).length, 1, 'the foil English cell only');
});

const fnm = JSON.parse(readFileSync(new URL('./fixtures/fnm-promos-2026-12-07.json', import.meta.url), 'utf8'));
const fnmIndex = buildScryfallIndex(fnm.printings);

check('2026-12-07: FNM promos match their one foil printing (testers: Quirion Ranger F01 #9, Llanowar Elves FNM #11)', () => {
  for (const d of fnm.listings) {
    const parsed = parseSingleName(d.product_name);
    assert.equal(matchSingle(parsed, d.card_name, fnmIndex).id, d.expected, `${d.product} ${d.product_name}`);
  }
  const p = (name) => parseSingleName(name);
  const quirion = p('【Foil】《クウィリーオン・レインジャー/Quirion Ranger》(FNM)[DCIマーク] 緑');
  assert.equal(quirion.family, 'fnm');
  assert.equal(quirion.year, null);
  assert.equal(p('【Foil】《ゴブリンの戦長/Goblin Warchief》(2016年度版FNM)[流星マーク] 赤').year, 2016);
  assert.equal(p('【Foil】《聖遺の塔/Reliquary Tower》(2013年版FNM)[流星マーク] 土地').year, 2013);
  assert.equal(p('【Foil】《稲妻の一撃/Lightning Strike》(FNMプロモ)[流星マーク] 赤').family, null, '"(FNMプロモ)" names no FNM set\'s card');
  assert.equal(p('【Foil】《喪心/Cast Down》(FNM)[DOM-P] 黒U').family, 'fnm', 'never the set promo matcher, which wants a "p" number');
  assert.equal(p('【Foil】《放浪皇/The Wandering Emperor》(PWCS)[流星マーク] 白').family, 'pwcs', 'the other families keep theirs');
  assert.equal(p('【Foil】(042)《放浪皇/The Wandering Emperor》[NEO] 白R').family, null);
  // Why the refused ones are refused.
  const why = (name, card) => matchSingle(p(name), card, fnmIndex).why;
  assert.equal(why('【Foil】《ゴブリンの戦長/Goblin Warchief》(FNM)[DCIマーク] 赤', 'Goblin Warchief'), 'several printings in the promo family', 'FNM 2006 and 2016, and no year');
  assert.equal(why('【Foil】《ゴブリンの戦長/Goblin Warchief》(2010年度版FNM)[流星マーク] 赤', 'Goblin Warchief'), 'name not in the promo family', 'a year never widens to the others');
  assert.equal(why('《ラノワールのエルフ/Llanowar Elves》(FNM)[DCIマーク] 緑', 'Llanowar Elves'), 'promo family listing not foil');
  assert.equal(why('【Foil】《稲妻の一撃/Lightning Strike》(FNMプロモ)[流星マーク] 赤', 'Lightning Strike'), 'unknown set 流星マーク');
  assert.equal(why('【Foil】《吸血鬼+海賊トークン/Vampire+Pirate Token》(FNM)[XLN-P] 白/黒', 'Vampire Token/Pirate Token'), 'name not in the promo family', 'a double-sided token needs both sides');
  // A set's promo set: only the printing Scryfall labels FNM, never the
  // Open House or League promo beside it.
  const noLabel = buildScryfallIndex(fnm.printings.map(({ fnm: _, ...c }) => c));
  assert.equal(matchSingle(p('【Foil】《喪心/Cast Down》(FNM)[DOM-P] 黒U'), 'Cast Down', noLabel).why, 'name not in the promo family');
  // The prices land in the foil cells of the FNM printing only.
  const docs = fnm.listings.map((d) => {
    const parsed = parseSingleName(d.product_name);
    return { ...d, parsed, id: matchSingle(parsed, d.card_name, fnmIndex).id };
  });
  const rows = cardRows(pickPrices(docs));
  assert.deepEqual(rows.find((r) => r[0] === 'a7a64413-ab7b-4f0d-8e9a-3d1fbe66a99f'), ['a7a64413-ab7b-4f0d-8e9a-3d1fbe66a99f', null, null, null, null, 40000, null, 29899, 0], 'Quirion Ranger F01 #9, English foil, sold out');
  assert.deepEqual(rows.find((r) => r[0] === '82c547f6-31e3-4e0b-b548-a0e467ceaa84'), ['82c547f6-31e3-4e0b-b548-a0e467ceaa84', null, null, null, null, 20000, null, 29896, 16], 'Llanowar Elves FNM #11, English foil, in stock');
  const own = new Set(fnm.listings.map((d) => d.expected));
  assert.deepEqual(rows.map((r) => r[0]).filter((id) => !own.has(id)), [], 'no neighbour (the base sets, the Open House Llanowar Elves, the League Reliquary Tower) gets a price');
});

check('the Scryfall summary keeps paper cards and marks special printings', () => {
  assert.equal(scryfallCardSummary({ id: 'x', set: 'fra', digital: true }), null);
  const s = scryfallCardSummary({ id: 'x', set: 'fra', collector_number: '343', name: 'N', card_faces: [{ name: 'A' }, { name: 'B' }], frame_effects: ['showcase'] });
  assert.deepEqual(s, { id: 'x', set: 'fra', collector_number: '343', name: 'N', faces: ['A', 'B'], special: true, retro: false });
  assert.equal(scryfallCardSummary({ id: 'z', set: '30a', collector_number: '300', name: 'N', frame: '1993' }).retro, true);
  assert.equal(scryfallCardSummary({ id: 'y', set: 'fra', collector_number: '1', name: 'N' }).special, false);
  // Scryfall's FNM label, kept only where it is set.
  assert.equal(scryfallCardSummary({ id: 'f', set: 'pdom', collector_number: '81', name: 'Cast Down', promo: true, promo_types: ['setpromo', 'fnm'] }).fnm, true);
  assert.equal('fnm' in scryfallCardSummary({ id: 'o', set: 'pdom', collector_number: '168', name: 'Llanowar Elves', promo: true, promo_types: ['openhouse', 'setpromo'] }), false);
});

check('the cheapest NM copy in stock per printing, language and finish; the rows', () => {
  const doc = (id, language, finish, price, stock, product, card_condition = '1') => ({ id, language, price: String(price), stock: String(stock), product, card_condition, parsed: { finish } });
  const cells = pickPrices([
    doc('a', '1', 'nonfoil', 500, 3, '10'),
    doc('a', '1', 'nonfoil', 400, 0, '11'), // cheaper but sold out
    doc('a', '1', 'nonfoil', 450, 1, '12'), // in stock and cheaper than 500
    doc('a', '2', 'nonfoil', 300, 0, '13'), // English, sold out: its list price still counts
    doc('a', '2', 'foil', 900, 2, '14'),
    doc('a', '1', 'etched', 1200, 1, '15'),
    doc('a', '1', 'nonfoil', 100, 9, '16', '2'), // a played copy, never
    doc('a', '5', 'nonfoil', 50, 9, '17'), // French, never
    doc('b', '2', 'nonfoil', 80, 1, '18'),
    doc(null, '1', 'nonfoil', 1, 1, '19'),
  ]);
  const rows = cardRows(cells);
  assert.deepEqual(rows, [
    ['a', 450, null, 1200, 300, 900, null, 13, 0b010101], // in stock: ja, ja_etched, en_foil
    ['b', null, null, null, 80, null, null, 18, 0b001000],
  ]);
  const body = cardsBody({ built: 'B', scraped: 'S', rows, counts: { skus: 10 } });
  const parsed = JSON.parse(body);
  assert.equal(parsed.v, 1);
  assert.equal(parsed.currency, 'JPY');
  assert.equal(parsed.count, 2);
  assert.deepEqual(parsed.rows, rows);
  assert.equal(body.split('\n').length, 5);
});

check('a sealed listing: language', () => {
  assert.equal(sealedLanguage('(36パック)《ファウンデーションズ プレイ・ブースターBOX》《○日本語版》[FDN]', '(36Packs)《Foundations Play Booster BOX[JP]》'), 'ja');
  assert.equal(sealedLanguage('(36パック)《基本セット2013 ブースターBOX ●英語版》[M13]', '(36Packs) 《Magic 2013 Booster BOX[ENG]》'), 'en');
  assert.equal(sealedLanguage('【JP】《統率者2019 4種類セット》[C19]', '【JP】《Commander 2019 Set of four》[C19]'), 'ja');
  assert.equal(sealedLanguage('【FR】(1パック)【黒枠】《リバイズド ブースターパック フランス語版》[3EDBB]', ''), 'fr');
  assert.equal(sealedLanguage('(36パック)《第4版 ブースターBOX スペイン版》[4ED]', '(36Packs) 《4th Edition Booster BOX[ESP]》'), 'other');
  assert.equal(sealedLanguage('(1パック)《ポータル ブースターパック●英語版》[POR]', '(1Packs) 《Portal Booster Pack[ENG]》[POR]'), 'en');
  assert.equal(sealedLanguage('Secret Lair x The Office: Dwight\'s Destiny [SLD]', 'Secret Lair x The Office: Dwight\'s Destiny [SLD]'), null);
});

check('a sealed listing: kind, packs, set codes, refused states', () => {
  const box = parseSealedName('(36パック)《ファウンデーションズ プレイ・ブースターBOX》《○日本語版》[FDN]', '*ships to domestic only(36Packs)《Foundations Play Booster BOX[JP]》', 'box');
  assert.deepEqual(box.kind, { cat: 'booster_box', sub: 'play' });
  assert.equal(box.packs, 36);
  assert.deepEqual(box.codes, ['FDN']);
  const pack = parseSealedName('(1パック)《アサシンクリードコレクター・ブースターパック●英語版》[ACR]', '(1Pack) 《Assassin\'s Creed Collector Booster Pack[EN]》[ACR]', 'pack');
  assert.deepEqual(pack.kind, { cat: 'booster_pack', sub: 'collector' });
  const kit = parseSealedName('《ブルームバロウ スターターキット ●英語版》[BLB]', '《Bloomburrow Starter Kit[EN]》', 'pack');
  assert.deepEqual(kit.kind, { cat: null, sub: null });
  const deck = parseSealedName('《カルドハイム 統率者デッキ「エルフの帝国」》《●英語版》[KHC]', ' 【EN】《Kaldheim Commander Elven Empire》[KHC]', 'deck');
  assert.deepEqual(deck.kind, { cat: 'deck', sub: 'commander' });
  assert.deepEqual(deck.words, ['kaldheim', 'elven', 'empire']);
  const four = parseSealedName('《ダスクモーン：戦慄の館 統率者デッキ4種セット》《●英語版》[DSC]', '*ships to domestic only【EN】《Duskmourn: House of Horror Commander Deck Set of four》', 'deck');
  assert.equal(four.setOf, 4);
  const portal = parseSealedName('(1パック)《ポータル ブースターパック●英語版》[POR]', '(1Packs) 《Portal Booster Pack[ENG]》[POR]', 'pack');
  assert.deepEqual(portal.codes, ['POR']);
  assert.equal(parseSealedName('【黒枠】(1パック)《第4版 ブースターパック〇日本語版》[4EDBB] ※外装傷アリ品', '', 'pack'), null);
  assert.equal(parseSealedName('(1パック)《ベータ ブースターパック●英語版》[LEB] PSA9', '', 'pack'), null);
  // The name beats the category (2026-10-10): a one-pack listing filed
  // under boxes is a pack, a BOX filed under packs is a box, and a pack
  // named with no count under boxes is a pack.
  const rvr = parseSealedName('(1パック)《ラヴニカ・リマスタードラフト・ブースターパック〇日本語版》[RVR]', '(1Pack)《Ravnica Remastered Draft Booster Pack[JP]》[RVR]', 'box');
  assert.deepEqual(rvr.kind, { cat: 'booster_pack', sub: 'draft' });
  assert.deepEqual(parseSealedName('(12パック)《ラヴニカ・リマスター コレクター・ブースターBOX》《○日本語版》[RVR]', '(12Packs)《Ravnica Remastered Collector Booster BOX[JP]》[RVR]', 'box').kind, { cat: 'booster_box', sub: 'collector' });
  assert.deepEqual(parseSealedName('《ファウンデーションズ プレイ・ブースターBOX》《○日本語版》[FDN]', '《Foundations Play Booster BOX[JP]》', 'pack').kind, { cat: 'booster_box', sub: 'play' });
  assert.deepEqual(parseSealedName('《ファウンデーションズ プレイ・ブースターパック》《○日本語版》[FDN]', '《Foundations Play Booster Pack[JP]》', 'box').kind, { cat: 'booster_pack', sub: 'play' });
});

check('deck words leave the set, the kind and the language out', () => {
  assert.deepEqual(deckWords('*ships to domestic only【EN】《FINAL FANTASY Commander Deck Set of Four》'), ['final', 'fantasy', '4']);
  assert.deepEqual(deckWords('【JP】《Apocalypse Theme Deck『Burial』》'), ['apocalypse', 'theme', 'burial']);
});

const products = [
  { id: 'p1', name: 'Foundations Play Booster Box', short: 'Play Booster Box', cat: 'booster_box', sub: 'play' },
  { id: 'p2', name: 'Foundations Play Booster Pack', short: 'Play Booster Pack', cat: 'booster_pack', sub: 'play' },
  { id: 'p3', name: 'Foundations Collector Booster Pack', short: 'Collector Booster Pack', cat: 'booster_pack', sub: 'collector' },
  { id: 'p4', name: 'Foundations Collector Booster Pack Minimal Packaging', short: 'Collector Booster Pack Minimal Packaging', cat: 'booster_pack', sub: 'collector' },
  { id: 'p5', name: 'Foundations Collector Booster Sample Pack', short: 'Sample Pack', cat: 'booster_pack', sub: 'promotional' },
  { id: 'p6', name: 'Foundations Bundle', short: 'Bundle', cat: 'bundle', sub: 'default' },
  { id: 'p7', name: 'Foundations Starter Kit', short: 'Starter Kit', cat: 'multiple_decks', sub: 'two_player_starter' },
  { id: 'p8', name: 'Kaldheim Commander Deck Elven Empire', short: 'Elven Empire', cat: 'deck', sub: 'commander' },
  { id: 'p9', name: 'Kaldheim Commander Deck Phantom Premonition', short: 'Phantom Premonition', cat: 'deck', sub: 'commander' },
  { id: 'p10', name: 'Kaldheim Commander Decks Set of 2', short: 'Set of 2', cat: 'subset', sub: 'commander' },
  { id: 'p11', name: 'Kaldheim Commander Deck Elven Empire Display', short: 'Elven Empire Display', cat: 'deck_box', sub: 'commander' },
];

check('a sealed match: boosters by kind, a kit and decks by name, a set of decks, ambiguity refused', () => {
  const m = (ja, en, category) => matchSealed(parseSealedName(ja, en, category), products)?.id ?? null;
  assert.equal(m('(36パック)《ファウンデーションズ プレイ・ブースターBOX》《○日本語版》[FDN]', '(36Packs)《Foundations Play Booster BOX[JP]》', 'box'), 'p1');
  assert.equal(m('(1パック)《ファウンデーションズ プレイ・ブースターパック》《○日本語版》[FDN]', '(1Pack)《Foundations Play Booster Pack[JP]》', 'pack'), 'p2');
  assert.equal(m('(1パック)《ファウンデーションズ コレクター・ブースターパック》《●英語版》[FDN]', '(1Pack)《Foundations Collector Booster Pack[EN]》', 'pack'), 'p3');
  assert.equal(m('《ファウンデーションズ Bundle》《●英語版》[FDN]', '《Foundations Bundle[EN]》', 'bundle'), 'p6');
  assert.equal(m('《ファウンデーションズ スターターキット ●英語版》[FDN]', '《Foundations Starter Kit[EN]》', 'pack'), 'p7');
  assert.equal(m('《カルドハイム 統率者デッキ「エルフの帝国」》《●英語版》[KHC]', '【EN】《Kaldheim Commander Elven Empire》[KHC]', 'deck'), 'p8');
  assert.equal(m('《カルドハイム 統率者デッキ2種セット》《●英語版》[KHC]', '【EN】《Kaldheim Commander Deck Set of two》[KHC]', 'deck'), 'p10');
  // Ravnica Remastered's one-pack listing under boxes prices the pack, not the box (2026-10-10).
  const rvrProducts = [
    { id: 'r1', name: 'Ravnica Remastered Draft Booster Box', short: 'Draft Booster Box', cat: 'booster_box', sub: 'default' },
    { id: 'r2', name: 'Ravnica Remastered Draft Booster Pack', short: 'Draft Booster Pack', cat: 'booster_pack', sub: 'default' },
  ];
  assert.equal(matchSealed(parseSealedName('(1パック)《ラヴニカ・リマスタードラフト・ブースターパック〇日本語版》[RVR]', '(1Pack)《Ravnica Remastered Draft Booster Pack[JP]》[RVR]', 'box'), rvrProducts, 'ja')?.id, 'r2');
  // "Kaldheim Commander" alone fits two decks: no match.
  assert.equal(m('《カルドハイム 統率者デッキ》《●英語版》[KHC]', '【EN】《Kaldheim Commander》[KHC]', 'deck'), null);
  assert.equal(matchSealed(null, products), null);
});

check('the sealed file', () => {
  const body = sealedBody({ built: 'B', scraped: 'S', ja: { b: [100, 2, 1], a: [50, 1, 0] }, en: {}, counts: { sealed: 2 } });
  const parsed = JSON.parse(body);
  assert.equal(parsed.currency, 'JPY');
  assert.deepEqual(parsed.ja.a, [50, 1, 0], 'the stock cell stays');
  assert.deepEqual(Object.keys(parsed.ja), ['a', 'b']);
  assert.deepEqual(parsed.en, {});
});

// ---- Reading a set past one query's limit.
const acheck = async (name, fn) => {
  await fn();
  passed++;
  console.log(`ok ${passed} ${name}`);
};

/** A stand-in shop: filters as the site's, at most 4,000 rows an answer, rarity by number only. */
function shop(docs) {
  const asked = [];
  const warned = [];
  const within = (d, filters) =>
    Object.entries(filters).every(([k, v]) => {
      if (k === 'fq.price') {
        const [from, to] = v.split('~');
        return Number(d.price) >= Number(from) && (to === '*' || Number(d.price) <= Number(to));
      }
      const field = { 'fq.cardset': 'set', 'fq.language': 'language', 'fq.foil_flg': 'foil_flg', 'fq.rarity': 'rarity' }[k];
      return field === undefined || v.split('|').includes(d[field]);
    });
  const count = async (f) => {
    asked.push(f);
    return docs.filter((d) => within(d, f)).length;
  };
  const pages = async (f) => docs.filter((d) => within(d, f)).slice(0, 4000);
  return { asked, warned, deps: { count, pages, warn: (t) => warned.push(t) } };
}
const lot = (n, of) => Array.from({ length: n }, (_, i) => ({ set: '280', language: '2', foil_flg: '0', rarity: '1', price: '100', key: `${JSON.stringify(of)}${i}`, ...of }));

await acheck("The List's English non-foils, over the limit, are read by rarity (feedback #112)", async () => {
  // As the shop answered on 2026-12-11: 131 Japanese, 225 foil, 5,145 English non-foils.
  const docs = [...lot(131, { language: '1' }), ...lot(225, { foil_flg: '1' }), ...lot(1904, {}), ...lot(1701, { rarity: '2' }), ...lot(1190, { rarity: '3' }), ...lot(300, { rarity: '4' }), ...lot(39, { rarity: '5' }), ...lot(11, { rarity: '7' })];
  const s = shop(docs);
  const got = await readAll({ 'fq.cardset': '280' }, s.deps);
  assert.equal(got.length, docs.length);
  assert.equal(new Set(got.map((d) => d.key)).size, docs.length, 'none twice');
  assert.deepEqual(s.warned, []);
});

await acheck('a filter whose values stopped matching is named and another split reads the set', async () => {
  const docs = [...lot(3000, { rarity: 'common' }), ...lot(2000, { rarity: 'rare', price: '500' })];
  const s = shop(docs);
  const got = await readAll({ 'fq.cardset': '280' }, s.deps);
  assert.equal(got.length, 5000);
  assert.equal(s.warned.length, 1);
  assert.match(s.warned[0], /5000 rows, but split by fq\.rarity only 0/);
});

await acheck('a set within the limit is read whole, an empty one not at all, and one nothing splits says so', async () => {
  const small = shop(lot(10, {}));
  assert.equal((await readAll({ 'fq.cardset': '280' }, small.deps)).length, 10);
  assert.equal(small.asked.length, 1);
  assert.deepEqual(await readAll({ 'fq.cardset': '1' }, small.deps), []);
  const same = shop(lot(4500, {}));
  assert.equal((await readAll({ 'fq.cardset': '280' }, same.deps)).length, 4000);
  assert.match(same.warned.at(-1), /cannot be split further: the first 4000 taken/);
});

console.log(`${passed} checks passed`);
