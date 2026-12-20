// The fenced record is the exact public data under review. Neither the
// issue title nor comments, sender details or inbox IDs become public.
export function publicFields(input, limits) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k => !Object.hasOwn(limits, k))) return null;
  const record = {};
  for (const [key, max] of Object.entries(limits)) {
    if (!Object.hasOwn(input, key)) continue;
    const value = input[key];
    if (typeof value !== 'string' || value.length > max || /[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) return null;
    const clean = value.trim().replace(/\s+/gu, ' ');
    if (!clean) continue;
    if (key === 'website' || key === 'eventsUrl') {
      if (!/^https:\/\/[^/]/i.test(clean) || /[;\s\\]/.test(clean)) return null;
      let url;
      try { url = new URL(clean); } catch { return null; }
      if (!url.hostname.includes('.') || url.username || url.password || url.href.length > max) return null;
      record[key] = url.href;
    } else {
      record[key] = clean;
    }
  }
  return record;
}

const marker = kind => 'Stacksmith ' + kind + ' request v1';
export function reviewMessage(kind, fields, guidance) {
  const json = JSON.stringify(fields, null, 2).replaceAll('`', '\\u0060');
  return [marker(kind), '', guidance,
    'To publish, comment `/approve-' + kind + '` on this issue. Close without that comment to decline.',
    '', '```json', json, '```'].join('\n');
}

export function approvedRecord(event, kind, validate) {
  const {issue, comment, sender, repository} = event;
  const owner = repository?.owner?.id;
  if (event.action !== 'created' || repository?.private !== true || !Number.isSafeInteger(owner) || owner < 1 ||
      sender?.id !== owner || comment?.user?.id !== owner ||
      comment.body !== '/approve-' + kind || !issue || issue.pull_request || issue.state !== 'open' ||
      !Number.isSafeInteger(issue.number) || issue.number < 1) throw new Error('Owner approval on an open ' + kind + ' request is required');
  const body = issue.body?.replace(/\r\n/g,'\n').trim() ?? '';
  const match = body.match(/\n```json\n([^`]+)\n```$/);
  if (!body.startsWith(marker(kind) + '\n') || !match || body.indexOf('```') !== match.index + 1) throw new Error('Missing or ambiguous review record');
  let fields;
  try { fields = validate(JSON.parse(match[1])); } catch {}
  if (!fields) throw new Error('Invalid public details. Correct the record before approving again.');
  return fields;
}
