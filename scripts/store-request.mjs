// Shared by the Pages submission endpoint and the owner's approval job.
import {zones} from './store-zones.mjs';
import {approvedRecord, publicFields, reviewMessage} from './review-record.mjs';

const limits = {name:300, address:300, city:300, country:300, tz:300, station:300, hours:300, website:300, eventsUrl:300};
export function storeFields(input) {
  const record = publicFields(input, limits);
  if (!record?.name || !record.address || !record.city || !/^[A-Z]{2}$/.test(record.country ?? '') || !record.tz) return null;
  try {
    if (!zones[record.country]?.split(' ').includes(record.tz)) return null;
    new Intl.DateTimeFormat('en-US', {timeZone: record.tz});
  } catch { return null; }
  return record;
}

export function reviewBody(fields) {
  return reviewMessage('store', fields, 'Check these public details, the time zone and any calendar link. Edit the record if needed.');
}

export function reviewedStore(event) {
  return approvedRecord(event, 'store', storeFields);
}
