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

// Public venue schedules have a separate source from the approval queue.
// Give owner-approved records precedence, including corrections to a fee
// or registration URL. Do not collapse simultaneous events with different names.
export function withSchedules(source, venues, now, calendars, verified) {
  const accepted = publicFeed(source, venues, now);
  const byId = new Map(accepted.events.map(row => [row.id,row]));
  const today = new Date(+now + 9*3600000).toISOString().slice(0,10);
  const cutoff = new Date(+now + 9*3600000 - 5*86400000).toISOString().slice(0,10);
  let updated = accepted.updated;
  const include = (record, storeId, checked) => {
    const fields = eventFields(record);
    if (!fields || fields.storeId !== storeId || !validDate(checked) || checked > today) throw new Error('Invalid official event');
    if (!currentVenue(fields,venues,now)) return;
    const id = eventId(fields);
    if (!byId.has(id)) byId.set(id,{id,...fields});
    if (checked > updated) updated = checked;
  };
  if (verified) {
    if (verified.v !== 1 || !Array.isArray(verified.events)) throw new Error('Invalid verified listings');
    for (const event of verified.events) include(event,event.storeId,verified.checked);
  }
  if (calendars) {
    if (calendars.v !== 1 || !calendars.stores) throw new Error('Invalid public calendars');
    for (const [storeId,calendar] of Object.entries(calendars.stores)) {
      if (!validDate(calendar.checked) || !Array.isArray(calendar.events) || !/^bigmagic-(akihabara|ikebukuro|nagoya)$/.test(storeId)) throw new Error('Unexpected calendar');
      // A failed download can retain a previous copy only for a limited time.
      if (calendar.checked < cutoff) continue;
      for (const event of calendar.events) include(event,storeId,calendar.checked);
    }
  }
  return publicFeed({v:1,updated,events:[...byId.values()]},venues,now);
}

export function stageDirectory(sourcePath, outputPath, now = new Date(), calendars, verified) {
  const directory = fs.readFileSync(sourcePath + '/latest.json');
  const source = JSON.parse(fs.readFileSync(sourcePath + '/events.json', 'utf8'));
  const feed = withSchedules(source, directoryVenues(JSON.parse(directory)), now, calendars, verified);
  fs.mkdirSync(outputPath, {recursive:true});
  fs.writeFileSync(outputPath + '/latest.json', directory);
  fs.writeFileSync(outputPath + '/events.json', JSON.stringify(feed) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
  stageDirectory('shops', '_site/shops', new Date(), read('data/bigmagic-calendar.json'), read('data/verified-events.json'));
}
