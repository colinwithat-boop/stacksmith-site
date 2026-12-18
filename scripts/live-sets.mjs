// Reads a folder of per-set files back from the live site: an index.json
// whose "sets" rows start with a set code, and one file per set. The
// history, listings and yen history builds (scripts/build-history.mjs,
// build-listings.mjs, build-jp-history.mjs) are stateless: what they need
// from yesterday they read from the site, and when they fail the
// workflow's keep step publishes the live folder again with this file's
// command line:
//
//   node scripts/live-sets.mjs --site _site --index history/index.json --dir history/sets [--live <url or dir>] [--kept <dir>]
//
// It writes the set files, then the index last, so a folder with no index
// is never taken for a complete one. A live folder that cannot be read is
// read once more after LIVE_SETS_RETRY_S seconds (60). `--kept` names the
// last good copy the workflow keeps outside the site (the Actions cache,
// restored into a local folder laid out as the site is): it is published
// when the live folder still cannot be read, or the live site has none.
// Exit codes: 0 published again (from the live site or the kept copy), 2
// nothing to keep (no live index and no kept copy), 1 the live index or a
// set file could not be read and there is no whole kept copy (nothing is
// written then).
//
// `--live`, `--kept` (and the builds' own) take the site's address or, for
// a run by hand, a local folder laid out as the site is (an earlier run's
// output).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const UA = 'Stacksmith prices (https://stacksmith-app.pages.dev/; stackscanapp@gmail.com)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Where live files are read from: `base` is the site's address (http...)
 * or a local folder. get(name) gives the text, null when there is none
 * (404, 410, no such file), or undefined when it could not be read after
 * three tries, which must never be taken for "none".
 */
export function liveSource(base, ua = UA) {
  if (base === null || base === undefined) return { base: null, get: async () => null };
  if (/^https?:\/\//.test(base)) {
    const root = base.replace(/\/?$/, '/');
    return {
      base: root,
      async get(name) {
        for (let attempt = 0; attempt < 3; attempt++) {
          if (attempt > 0) await sleep([0, 3000, 10000][attempt]);
          try {
            const res = await fetch(root + name, { headers: { 'User-Agent': ua }, signal: AbortSignal.timeout(60_000) });
            if (res.status === 404 || res.status === 410) return null;
            if (res.ok) return await res.text();
            console.warn(`live ${name}: ${res.status}`);
          } catch (e) {
            console.warn(`live ${name}: ${e instanceof Error ? e.message : e}`);
          }
        }
        return undefined;
      },
    };
  }
  const dir = path.resolve(base);
  return {
    base: dir,
    async get(name) {
      const file = path.join(dir, name);
      try {
        return fs.readFileSync(file, 'utf8');
      } catch (e) {
        if (e && e.code === 'ENOENT') return null;
        return undefined;
      }
    },
  };
}

/** The set codes an index's text lists ("sets": [[code, ...], ...]), or null when it is not such an index. */
export function setCodesOf(indexText) {
  try {
    const index = JSON.parse(indexText);
    if (!Array.isArray(index.sets)) return null;
    const codes = index.sets.map((s) => (Array.isArray(s) ? s[0] : null));
    return codes.every((c) => typeof c === 'string' && /^[a-z0-9_]+$/.test(c)) ? codes : null;
  } catch {
    return null;
  }
}

/**
 * The live folder: {indexText, index, files: Map(code -> text)}, null when
 * the live site has no index (a first run), undefined when the index or
 * any set file listed in it could not be read (a set file the index lists
 * but the site answers 404 for counts as unreadable too: the folder is
 * not whole). `fileOf(code)` names a set's file.
 */
export async function readLiveFolder(source, indexName, fileOf, { concurrency = 8 } = {}) {
  const indexText = await source.get(indexName);
  if (indexText === null || indexText === undefined) return indexText;
  const codes = setCodesOf(indexText);
  if (!codes) {
    console.warn(`::warning::the live ${indexName} is not an index of sets`);
    return undefined;
  }
  const files = new Map();
  let broken = false;
  let next = 0;
  const worker = async () => {
    while (!broken && next < codes.length) {
      const code = codes[next++];
      const text = await source.get(fileOf(code));
      if (typeof text !== 'string') {
        console.warn(`::warning::the live ${fileOf(code)} could not be read`);
        broken = true;
        return;
      }
      files.set(code, text);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, codes.length || 1) }, worker));
  if (broken) return undefined;
  return { indexText, index: JSON.parse(indexText), files };
}

/**
 * The folder a build or keep step starts from: the live one (readLiveFolder),
 * read once more after `retryMs` when it cannot be read, else the kept copy
 * (`kept`, a local folder laid out as the site is, or null) when the live
 * one still cannot be read or the live site has none. Returns { folder,
 * from }: folder as readLiveFolder's (null: neither has one; undefined: the
 * live one cannot be read and there is no whole kept copy), from 'live',
 * 'kept' or null.
 */
export async function readLiveOrKept(source, kept, indexName, fileOf, { retryMs = Number(process.env.LIVE_SETS_RETRY_S ?? '60') * 1000 } = {}) {
  let folder = await readLiveFolder(source, indexName, fileOf);
  if (folder === undefined && retryMs > 0) {
    console.warn(`::warning::the live ${indexName} could not be read whole: reading it again in ${Math.round(retryMs / 1000)} s`);
    await sleep(retryMs);
    folder = await readLiveFolder(source, indexName, fileOf);
  }
  if (folder) return { folder, from: 'live' };
  if (kept && fs.existsSync(path.join(kept, indexName))) {
    const copy = await readLiveFolder(liveSource(kept), indexName, fileOf);
    if (copy) {
      console.warn(`::warning::${folder === null ? `the live site has no ${indexName}` : `the live ${indexName} could not be read`}: the kept copy (${kept}) is used`);
      return { folder: copy, from: 'kept' };
    }
    console.warn(`::warning::the kept copy of ${indexName} (${kept}) is not whole: not used`);
  }
  return { folder, from: folder === null ? null : undefined };
}

/** Writes a folder: every set file, then the index last. */
export function writeFolder(siteDir, indexName, fileOf, files, indexText) {
  for (const [code, text] of files) {
    const file = path.join(siteDir, fileOf(code));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  const index = path.join(siteDir, indexName);
  fs.mkdirSync(path.dirname(index), { recursive: true });
  fs.writeFileSync(index, indexText);
}

// ---- The keep steps' command line.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const arg = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : fallback;
  };
  const site = path.resolve(arg('--site', '_site'));
  const indexName = arg('--index', null);
  const dirName = arg('--dir', null);
  if (!indexName || !dirName) {
    console.error('usage: node scripts/live-sets.mjs --site _site --index <dir>/index.json --dir <dir>/sets [--live <url or dir>] [--kept <dir>]');
    process.exit(64);
  }
  const SITE_URL = process.env.SITE_URL || 'https://stacksmith-app.pages.dev/';
  const source = liveSource(arg('--live', SITE_URL));
  const fileOf = (code) => `${dirName}/${code}.json`;
  const kept = arg('--kept', null);
  const { folder: live, from } = await readLiveOrKept(source, kept ? path.resolve(kept) : null, indexName, fileOf);
  if (live === null) {
    console.log(`The live site has no ${indexName}${kept ? ', nor the kept copy' : ''}: nothing to keep.`);
    process.exit(2);
  }
  if (live === undefined) {
    console.error(`::warning::the live ${indexName} or one of its files could not be read${kept ? ', and there is no whole kept copy' : ''}: nothing written`);
    process.exit(1);
  }
  writeFolder(site, indexName, fileOf, live.files, live.indexText);
  console.log(`${indexName} and ${live.files.size} set files published again as they are, from ${from === 'kept' ? 'the kept copy' : 'the live site'}.`);
}
