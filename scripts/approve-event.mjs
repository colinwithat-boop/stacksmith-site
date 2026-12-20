import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {currentVenue, directoryVenues, reviewedEvent} from './event-request.mjs';
import {eventId, publicFeed} from './event-feed.mjs';

export function addReviewedEvent(event, directory, source, now = new Date()) {
  const fields = reviewedEvent(event);
  const venues = directoryVenues(directory);
  if (!currentVenue(fields, venues, now)) throw new Error('Check the venue and local date before approving again.');
  const id = eventId(fields);
  const feed = publicFeed(source, venues, now);
  const previous = feed.events.find(row => row.id === id);
  if (previous) {
    if (JSON.stringify(previous) !== JSON.stringify({id, ...fields})) {
      throw new Error('This event has already been published with different details. Review the existing listing.');
    }
    return null;
  }
  const updated = now.toISOString().slice(0, 10);
  return publicFeed({v:1, updated, events:[...feed.events, {id, ...fields}]}, venues, now);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const file = 'shops/events.json';
  const result = addReviewedEvent(read(process.env.GITHUB_EVENT_PATH), read('shops/latest.json'), read(file));
  if (result) fs.writeFileSync(file, JSON.stringify(result, null, 2) + '\n');
}
