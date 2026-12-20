// Node only. The public id is stable across inbox replays and unrelated
// approvals. No account, issue or review information goes into the feed.
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {currentVenue, directoryVenues, eventFields, validDate} from './event-request.mjs';

export function eventId({storeId, date, time, title}) {
  const identity = [storeId, date, time, title.normalize('NFKC').toLowerCase()];
  return 'event-' + createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0, 20);
}

export function publicFeed(source, venues, now) {
  if (source?.v !== 1 || !validDate(source.updated) || !Array.isArray(source.events) ||
      Object.keys(source).some(key => !['v','updated','events'].includes(key))) throw new Error('Unexpected event feed');
  const seen = new Set(), events = [];
  for (const {id, ...row} of source.events) {
    const fields = eventFields(row);
    if (!fields || id !== eventId(fields) || seen.has(id)) throw new Error('Invalid or duplicate public event');
    seen.add(id);
    // The weekly directory may have retired a store after approval.
    if (currentVenue(fields, venues, now)) events.push({id, ...fields});
  }
  events.sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
  return {v:1, updated:source.updated, events};
}

export function stageDirectory(sourcePath, outputPath, now = new Date()) {
  const directory = fs.readFileSync(sourcePath + '/latest.json');
  const source = JSON.parse(fs.readFileSync(sourcePath + '/events.json', 'utf8'));
  const feed = publicFeed(source, directoryVenues(JSON.parse(directory)), now);
  fs.mkdirSync(outputPath, {recursive:true});
  fs.writeFileSync(outputPath + '/latest.json', directory);
  fs.writeFileSync(outputPath + '/events.json', JSON.stringify(feed) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  stageDirectory('shops', '_site/shops');
}
