import {approvedRecord, publicFields, reviewMessage} from './review-record.mjs';

const limits = {storeId:128, title:120, date:10, time:5, format:60, fee:60, website:300};
export function validDate(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(day + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

export function eventFields(input) {
  const record = publicFields(input, limits);
  if (!record?.title || !/^[a-zA-Z0-9_-]+$/.test(record.storeId ?? '') || !validDate(record.date) ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(record.time ?? '')) return null;
  return record;
}

// The venue and the time zone always come from the current public directory.
// Look up the date on the store's clock, even across the date line.
export function directoryVenues(directory) {
  const {v, fields, shops} = directory;
  if (v !== 1 || !Array.isArray(shops) || !shops.length || !Array.isArray(fields) ||
      !['id','name','tz'].every(key => fields.includes(key))) throw new Error('Missing or invalid store directory');
  const id = fields.indexOf('id'), name = fields.indexOf('name'), tz = fields.indexOf('tz');
  const venues = new Map();
  for (const row of shops) {
    if (!Array.isArray(row) || !row[id] || venues.has(row[id])) throw new Error('Invalid directory ID');
    venues.set(row[id], {name:row[name], tz:row[tz]});
  }
  return venues;
}

export function currentVenue(fields, venues, now = new Date()) {
  const venue = venues.get(fields.storeId);
  if (!venue?.name || !venue.tz) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone:venue.tz, year:'numeric', month:'2-digit', day:'2-digit',
  }).formatToParts(now);
  const part = type => parts.find(p => p.type === type).value;
  const today = [part('year'), part('month'), part('day')].join('-');
  return fields.date >= today ? venue : null;
}

export function eventBody(fields) {
  return reviewMessage('event', fields,
    'Verify the venue, local date and time, fee and any registration link. Edit the public record if needed.');
}

export function reviewedEvent(event) {
  return approvedRecord(event, 'event', eventFields);
}
