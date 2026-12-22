// Builds facts/latest.json, the Stacksmith app's card facts: per card
// (oracle id), its legality in the app's formats, its colour identity,
// Scryfall's Game Changer flag and its EDHREC rank, from Scryfall's oracle_cards bulk data
// (one object per card, ~25 MB gzipped JSONL). The app reads it about once
// a week into its card_legalities table (lib/cardData/facts.ts in the app
// repo), so it no longer asks Scryfall card by card. The prices workflow
// runs this beside the price file; by hand:
//
//   node scripts/build-facts.mjs [--out _site/facts/latest.json]
//
// Row: [oracle id, legality, identity, game changer, edhrec rank], where
// legality is one letter per format in `formats` order (L legal, N not
// legal, B banned, R restricted, - not listed), identity is WUBRG letters in
// that order ('' is colourless, null when Scryfall gives none), game changer
// is 1, 0 or null, and edhrec rank is Scryfall's edhrec_rank (1 is the most
// played card in Commander; null when unranked). The rank came last
// (2026-11-03, the app's deck builder ranks suggestions by it): apps from
// before it read the first four elements by position and never see it. A
// reversible card's faces carry their own oracle ids: each gets the card's
// row, as the app's per-card fetch stored them (oracleIdsOf).
//
// "tags" beside the rows (2026-12-22): the oracle ids Scryfall tags
// mass-land-denial (landDenial) and extra-turn (extraTurns), which the app
// reads for its Commander bracket estimate. Two searches a build. A search
// that fails or comes back short leaves "tags" out, and the app keeps the
// lists it has; apps from before never read it.
//
// Data by Scryfall (https://scryfall.com), under its terms: the file is a
// cache for this app's users, credited in the app.
import { createGunzip } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const i = args.indexOf('--out');
const OUT = path.resolve(ROOT, i >= 0 ? args[i + 1] : '_site/facts/latest.json');
const UA = 'Stacksmith facts (https://stacksmith-app.pages.dev/)';

// The app's LEGALITY_FORMATS (lib/cardData/legality.ts), in its order.
const FORMATS = [
  'standard', 'pioneer', 'modern', 'legacy', 'vintage', 'commander', 'pauper',
  'oathbreaker', 'paupercommander', 'duel', 'timeless', 'standardbrawl', 'brawl', 'competitivebrawl',
];
const LETTER = { legal: 'L', not_legal: 'N', banned: 'B', restricted: 'R' };
const WUBRG = ['W', 'U', 'B', 'R', 'G'];

const meta = await (await fetch('https://api.scryfall.com/bulk-data/oracle-cards', { headers: { 'User-Agent': UA, Accept: 'application/json' } })).json();
const url = meta.jsonl_download_uri;
if (!url) throw new Error('Scryfall lists no JSONL download for oracle_cards');
const date = String(meta.updated_at).slice(0, 10);
console.log(`oracle_cards of ${meta.updated_at}, ${Math.round((meta.compressed_size ?? 0) / 1e6)} MB: ${url}`);

const res = await fetch(url, { headers: { 'User-Agent': UA } });
if (!res.ok || !res.body) throw new Error(`${res.status} for ${url}`);
const rows = new Map();
let cards = 0;
let rest = '';
const take = (line) => {
  const trimmed = line.trim().replace(/,$/, '');
  if (!trimmed.startsWith('{')) return;
  const c = JSON.parse(trimmed);
  cards++;
  const legality = FORMATS.map((f) => LETTER[c.legalities?.[f]] ?? '-').join('');
  const identity = Array.isArray(c.color_identity) ? WUBRG.filter((x) => c.color_identity.includes(x)).join('') : null;
  const gc = c.game_changer === undefined ? null : c.game_changer ? 1 : 0;
  const rank = Number.isSafeInteger(c.edhrec_rank) && c.edhrec_rank > 0 ? c.edhrec_rank : null;
  const ids = new Set();
  if (c.oracle_id) ids.add(c.oracle_id);
  for (const face of c.card_faces ?? []) if (face.oracle_id) ids.add(face.oracle_id);
  for (const id of ids) rows.set(id, [id, legality, identity, gc, rank]);
};
// Split on '\n' only: Scryfall's text carries raw U+2028/2029.
for await (const chunk of Readable.fromWeb(res.body).pipe(createGunzip())) {
  rest += chunk.toString('utf8');
  let nl;
  while ((nl = rest.indexOf('\n')) >= 0) {
    take(rest.slice(0, nl));
    rest = rest.slice(nl + 1);
  }
}
if (rest.trim()) take(rest);
const sorted = [...rows.values()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
if (sorted.length < 20000) throw new Error(`only ${sorted.length} cards: not publishing a short file`);

// One tag's cards by oracle id, every page read; outside `least` to `most` the answer is not believed.
async function tagged(tag, least, most) {
  const ids = new Set();
  let next = `https://api.scryfall.com/cards/search?q=${encodeURIComponent('otag:' + tag)}&unique=cards`;
  while (next) {
    await new Promise((done) => setTimeout(done, 500));
    const page = await fetch(next, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
    if (!page.ok) throw new Error(`${page.status} for otag:${tag}`);
    const list = await page.json();
    for (const c of list.data) {
      const id = c.oracle_id ?? c.card_faces?.[0]?.oracle_id;
      if (id) ids.add(id);
    }
    if (ids.size > most) break;
    if (list.has_more && !list.next_page) throw new Error(`otag:${tag} has more and no next page`);
    next = list.has_more ? list.next_page : null;
  }
  if (ids.size < least || ids.size > most) throw new Error(`${ids.size} cards for otag:${tag}`);
  return [...ids].sort();
}
let tags = null;
try {
  // 117 and 59 cards on 2026-12-18.
  tags = { landDenial: await tagged('mass-land-denial', 80, 400), extraTurns: await tagged('extra-turn', 40, 300) };
  console.log(`tags: ${tags.landDenial.length} land denial, ${tags.extraTurns.length} extra turns`);
} catch (e) {
  console.log(`::warning::The bracket tags were left out: ${e.message}`);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const built = new Date().toISOString();
const body = `{"v":1,"date":"${date}","built":"${built}","formats":${JSON.stringify(FORMATS)},"count":${sorted.length},${tags ? `"tags":${JSON.stringify(tags)},` : ''}"rows":[\n${sorted.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
fs.writeFileSync(OUT, body);
console.log(`${cards} cards read, ${sorted.length} oracle ids, ${(body.length / 1e6).toFixed(2)} MB -> ${OUT}`);
