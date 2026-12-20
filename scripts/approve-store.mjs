// Runs only in the private issue repository. Build both the weekly source
// and the next published file from the same allowlisted public fields.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { reviewedStore } from './store-request.mjs';
import { FIELDS, COL, validateCurated, parseOpeningHours, rowArray, shopsText } from './shops-data.mjs';

const normalize = s => (s ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '');
export function addReviewedStore(event, curated, latest, today) {
  const { hours, eventsUrl, ...fields } = reviewedStore(event);
  if (curated.v !== 1 || latest.v !== 1 || JSON.stringify(latest.fields) !== JSON.stringify(FIELDS) || !latest.shops.length) throw new Error('Unexpected directory schema');
  const identity = [fields.country, fields.name, fields.city, fields.address].map(normalize);
  const id = 'store-' + createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0, 20);
  const entry = {id, ...fields, checked:today};
  if (eventsUrl) entry.events_url = eventsUrl;
  if (hours) entry[parseOpeningHours(hours) ? 'opening_hours' : 'hours_text'] = hours;
  const result = validateCurated({v:1,shops:[entry]}, { zonesOf:()=>[] });
  if (result.errors.length) throw new Error('The record failed directory validation. Correct the issue and approve again.');
  const duplicate = latest.shops.find(row => row[COL.id] === id || (
    row[COL.country] === fields.country && normalize(row[COL.name]) === identity[1] &&
    normalize(row[COL.city]) === identity[2] && normalize(row[COL.address]) === identity[3]
  ));
  if (duplicate || curated.shops.some(s=>s.id===id)) return null;
  const published = rowArray(result.rows[0]);
  const shops = [...latest.shops, published].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
  return { curated: {...curated,updated:today,shops:[...curated.shops, entry]}, latest:{...latest,updated:today,shops} };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const source='data/shops-curated.json', file='shops/latest.json';
  const result = addReviewedStore(read(process.env.GITHUB_EVENT_PATH), read(source), read(file), new Date().toISOString().slice(0,10));
  if (result) {
    const {shops,...header} = result.curated;
    const text = JSON.stringify(header,null,2).slice(0,-2) + ',\n  "shops": [\n' + shops.map(row => '    ' + JSON.stringify(row)).join(',\n') + '\n  ]\n}\n';
    if (JSON.parse(text).shops.length !== shops.length) throw new Error('Unexpected source format');
    fs.writeFileSync(source, text);
    fs.writeFileSync(file, shopsText(result.latest));
  }
}
