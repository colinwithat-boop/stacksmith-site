// Shared by the Pages submission endpoint and the owner's approval job.
// The fenced record is the exact public data under review. Nothing hidden in
// a comment, translated text, issue title or the reporter's profile is read.
import {zones} from './store-zones.mjs';
const keys = ['name', 'address', 'city', 'country', 'tz', 'station', 'hours', 'website'];
const marker = 'Stacksmith store request v1';
export function storeFields(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !keys.includes(k))) return null;
  const record = {};
  for (const key of keys) {
    const value = input[key] ?? '';
    if (typeof value !== 'string' || value.length > 300 || /[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) return null;
    const clean = value.trim().replace(/\s+/gu, ' ');
    if (clean) record[key] = clean;
  }
  if (!record.name || !record.address || !record.city || !/^[A-Z]{2}$/.test(record.country ?? '') || !record.tz) return null;
  try {
    if (!zones[record.country]?.split(' ').includes(record.tz)) return null;
    new Intl.DateTimeFormat('en-US', {timeZone: record.tz});
    if (record.website) {
      const url = new URL(record.website);
      if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password || /[;\s\\]/.test(record.website)) return null;
      if (url.href.length > 300) return null;
      record.website = url.href;
    }
  } catch { return null; }
  return record;
}

export function reviewBody(fields) {
  const json = JSON.stringify(fields, null, 2).replaceAll('`', '\\u0060');
  return [marker, '', 'Check these public details and the time zone. Edit the record if needed.',
    'To publish, comment `/approve-store` on this issue. Close without that comment to decline.',
    '', '```json', json, '```'].join('\n');
}

export function reviewedStore(event) {
  const {issue, comment, sender, repository} = event;
  if (event.action !== 'created' || !repository?.private || !repository.owner?.id ||
      sender?.id !== repository.owner.id || comment?.user?.id !== repository.owner.id ||
      comment.body !== '/approve-store' || !issue || issue.pull_request || issue.state !== 'open' ||
      !Number.isSafeInteger(issue.number) || issue.number < 1) throw new Error('Owner approval on an open store request is required');
  const body = issue.body?.replace(/\r\n/g,'\n').trim() ?? '';
  const match = body.match(/\n```json\n([^`]+)\n```$/);
  if (!body.startsWith(marker + '\n') || !match || body.indexOf('```') !== match.index + 1) throw new Error('Missing or ambiguous review record');
  const fields = storeFields(JSON.parse(match[1]));
  if (!fields) throw new Error('Invalid public details. Correct the record before approving again.');
  return fields;
}
