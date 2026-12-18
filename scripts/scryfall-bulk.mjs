// Scryfall's default_cards bulk data (every printing, ~56 MB gzipped
// JSONL) for the history builds that file a printing under its set
// (scripts/build-history.mjs, build-jp-history.mjs). The prices workflow
// downloads it once for both (its first history step):
//
//   node scripts/scryfall-bulk.mjs --download "$RUNNER_TEMP/default-cards.jsonl.gz"
//
// and the builds take it with --bulk; a build given no file (or a file
// that is not there) downloads its own. Data by Scryfall
// (https://scryfall.com), under its terms, as the other builds read it.
import { createGunzip } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

import { UA } from './live-sets.mjs';

async function bulkResponse(ua) {
  const meta = await (await fetch('https://api.scryfall.com/bulk-data/default-cards', { headers: { 'User-Agent': ua, Accept: 'application/json' }, signal: AbortSignal.timeout(60_000) })).json();
  if (!meta.jsonl_download_uri) throw new Error('Scryfall lists no JSONL download for default_cards');
  console.log(`default_cards of ${meta.updated_at}`);
  // The whole body within ten minutes (~56 MB; the signal also ends a
  // download that stalls part way), so a stuck download fails the step
  // rather than holding the job.
  const res = await fetch(meta.jsonl_download_uri, { headers: { 'User-Agent': ua }, signal: AbortSignal.timeout(600_000) });
  if (!res.ok || !res.body) throw new Error(`${res.status} for ${meta.jsonl_download_uri}`);
  return res;
}

/**
 * Downloads the gzipped bulk file to `file`, through a temporary name, so a
 * download cut short leaves no file (the builds then download their own).
 */
export async function downloadBulk(file, ua = UA) {
  const res = await bulkResponse(ua);
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const part = `${file}.part`;
  try {
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(part));
    fs.renameSync(part, file);
  } finally {
    fs.rmSync(part, { force: true });
  }
}

/**
 * Every paper printing's Scryfall set: a Map of the Scryfall id to its set
 * code (Scryfall's, lower case, as the app's printings.set_code). From
 * `bulk` (a saved .jsonl.gz) when it is there, else downloaded.
 */
export async function scryfallSets({ bulk = null, ua = UA } = {}) {
  const stream = bulk && fs.existsSync(bulk) ? fs.createReadStream(bulk) : Readable.fromWeb((await bulkResponse(ua)).body);
  const sets = new Map();
  let rest = '';
  // Split on '\n' only: Scryfall's text carries raw U+2028/2029.
  const take = (line) => {
    const trimmed = line.trim().replace(/,$/, '');
    if (!trimmed.startsWith('{')) return;
    const c = JSON.parse(trimmed);
    if (c.digital || !c.id || !c.set) return;
    sets.set(c.id, String(c.set).toLowerCase());
  };
  const decoder = new TextDecoder('utf-8');
  for await (const chunk of stream.pipe(createGunzip())) {
    rest += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = rest.indexOf('\n')) >= 0) {
      take(rest.slice(0, nl));
      rest = rest.slice(nl + 1);
    }
  }
  rest += decoder.decode();
  if (rest.trim()) take(rest);
  return sets;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--download');
  if (i < 0 || !process.argv[i + 1]) {
    console.error('usage: node scripts/scryfall-bulk.mjs --download <file.jsonl.gz>');
    process.exit(64);
  }
  await downloadBulk(process.argv[i + 1]);
  console.log(`${process.argv[i + 1]}: ${(fs.statSync(process.argv[i + 1]).size / 1e6).toFixed(1)} MB`);
}
