import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import ICAL from 'ical.js';
import {directoryVenues, eventFields} from '../event-request.mjs';
import {eventId} from '../event-feed.mjs';

// These are the public subscriptions linked by BIG MAGIC's own shop pages.
// User-suggested URLs are never fetched. Keep the publisher list explicit.
export const calendars = [
  ['bigmagic-akihabara', 'bm.mtg.akb', 'bmakiba-sch'],
  ['bigmagic-ikebukuro', 'ikebukuro.taikai', 'bmikebukuro-sch'],
  ['bigmagic-nagoya', 'big.magic.nagoya', 'bmnagoya-sch'],
].map(([storeId, account, anchor]) => ({
  storeId, account,
  feed:'https://calendar.google.com/calendar/ical/' + account + '%40gmail.com/public/basic.ics',
  website:'https://mtg.bigweb.co.jp/shop/' + storeId.slice('bigmagic-'.length) + '#' + anchor,
}));

const DAY = 86400000;
const localDay = ms => new Date(ms + 9 * 3600000).toISOString().slice(0,10);
const property = (component, key) => component.getFirstPropertyValue(key);
const clean = text => String(text ?? '').normalize('NFKC').replace(/<[^>]*>/g,' ').replace(/&nbsp;|\s+/gi,' ').trim();

// These three venues are in Japan, including when Actions runs on a UTC host.
// Google writes single events in UTC and recurring ones in venue-local time.
function localStart(time) {
  if (!time || time.isDate) return null;
  if (!['UTC','Asia/Tokyo','floating'].includes(time.zone.tzid)) throw new Error('Unexpected time zone');
  const hour = time.hour + (time.zone.tzid === 'UTC' ? 9 : 0);
  return new Date(Date.UTC(time.year, time.month-1, time.day, hour, time.minute)).toISOString().slice(0,16);
}

// A generic "Standard", "draft" or "prerelease" alone isn't specific to MTG.
// Don't publish other games, signups, store closures, or participants' details.
export function magicDetails(summary, description) {
  const title = clean(String(summary ?? '').replaceAll('™', ''));
  if (!title || title.length > 120 || /(?:中止|延期|休業|開催なし|休止|cancelled|canceled|postponed|https?:|@|[<>])/i.test(title)) return null;
  if (/ヴァンガード|ポケモン|ヴァイス|遊戯王|デュエル.?マスターズ|one piece|gundam|ロルカナ|バトルスピリッツ|WIXOSS|FFTCG|^\[?WS\b/i.test(title)) return null;
  const detail = clean(description);
  if (!/(?:^|[^a-z])(?:mtg|fnm|rcq|pws)(?:[^a-z]|$)|magic:?\s*the gathering|friday night magic|マジック[・:]?ザ[・:]?ギャザリング|マジック[・ ]?リーグ|プレインズウォーカー|standard showdown|スタンダード[・ ]?ショーダウン|旧枠モダン|ミステリーレガシー|コマンダー対戦会|統率者戦|(?:Nauctis|Star Trek|スター・トレック).*?(?:prerelease|プレリリース)/i.test(title)
      && !/(?:^|\s)https:\/\/mtg-jp\.com\/events\/shop\/\d+\/|マジック:ザ・ギャザリング/.test(detail)) return null;
  const formats = [
    [/スタンダード|standard|カジュアル ?PWS/i, 'Standard'], [/モダン|\bmodern\b/i, 'Modern'],
    [/パイオニア|pioneer/i, 'Pioneer'], [/コマンダー|統率者|commander/i, 'Commander'],
    [/レガシー|legacy/i, 'Legacy'], [/パウパー|pauper/i, 'Pauper'],
    [/ドラフト|draft/i, 'Booster Draft'], [/シールド|sealed/i, 'Sealed'],
  ];
  const format = formats.find(([pattern]) => pattern.test(title))?.[1]
    ?? formats.find(([pattern]) => pattern.test(detail.slice(0,50)))?.[1];
  const amount = /参加費[\s:・]*([0-9,]+)\s*円/.exec(detail)?.[1]?.replaceAll(',','');
  const fee = amount ? '¥' + Number(amount).toLocaleString('en-US') : /参加費[\s:・]*無料/.test(detail) ? '¥0' : null;
  return {title, ...(format && {format}), ...(fee && {fee})};
}

function excluded(component) {
  return ['PRIVATE','CONFIDENTIAL'].includes(property(component,'class')) ||
    ['CANCELLED','TENTATIVE'].includes(property(component,'status'));
}

export function listings(text, source, now) {
  if (!text.startsWith('BEGIN:VCALENDAR') || !text.trimEnd().endsWith('END:VCALENDAR')) throw new Error('Invalid subscription');
  const root = new ICAL.Component(ICAL.parse(text));
  if (property(root,'x-wr-timezone') !== 'Asia/Tokyo') throw new Error('Calendar moved to another zone');
  const owner = property(root,'x-wr-calname');
  if (owner !== source.account+'@gmail.com' && !(source.storeId === 'bigmagic-akihabara' && owner === 'BIG MAGIC 秋葉原店')) {
    throw new Error('Check the publisher and venue');
  }
  const records = root.getAllSubcomponents('vevent');
  if (!records.length || records.length > 30000) throw new Error('Unexpected subscription size');
  const from = localDay(+now), until = localDay(+now + 60 * DAY);
  const found = new Map(), exceptions = new Map();
  const emit = (at, details) => {
    if (!at || at.slice(0,10) < from || at.slice(0,10) > until) return;
    const fields = eventFields({...details, storeId:source.storeId, website:source.website, date:at.slice(0,10), time:at.slice(11)});
    if (!fields) throw new Error('Invalid event');
    found.set(eventId(fields),fields);
  };
  // Suppress the original instance even if an override was cancelled or
  // moved outside the window. A rescheduled instance has its own DTSTART.
  for (const item of records) {
    const key = localStart(property(item,'recurrence-id'));
    if (!key) continue;
    const uid = property(item,'uid');
    if (!exceptions.has(uid)) exceptions.set(uid,new Map());
    exceptions.get(uid).set(key,item);
  }
  for (const item of records) {
    if (item.hasProperty('recurrence-id') || excluded(item)) continue;
    const match = magicDetails(property(item,'summary'),property(item,'description'));
    if (!match) continue;
    const event = new ICAL.Event(item,{exceptions:[]});
    const initial = localStart(event.startDate);
    if (!initial) continue;
    if (!event.isRecurring()) { emit(initial,match); continue; }
    const moved = exceptions.get(event.uid);
    for (const override of moved?.values() ?? []) {
      if (excluded(override)) continue;
      const changed = magicDetails(property(override,'summary') ?? match.title,property(override,'description') ?? property(item,'description'));
      if (changed) emit(localStart(property(override,'dtstart')),changed);
    }
    const rule = property(item,'rrule');
    if (rule?.until && rule.until.year < Number(from.slice(0,4)) - 1) continue;
    if (rule && !['DAILY','WEEKLY','MONTHLY','YEARLY'].includes(rule.freq)) throw new Error('Unsupported recurrence');
    const iterator = event.iterator();
    for (let count=0; ;count++) {
      if (count >= 8000) throw new Error('Recurring series too long');
      const occurrence = iterator.next();
      if (!occurrence) break;
      const key = localStart(occurrence);
      if (!key || key.slice(0,10) > until) break;
      if (!moved?.has(key)) emit(key,match);
    }
  }
  return [...found.values()].sort((a,b) => (a.date+a.time+a.title).localeCompare(b.date+b.time+b.title,'ja'));
}

async function download(source) {
  const response = await fetch(source.feed, {signal:AbortSignal.timeout(25000), redirect:'error', headers:{Accept:'text/calendar'}});
  if (!response.ok || Number(response.headers.get('content-length')) > 12000000) throw new Error('Subscription unavailable');
  const text = await response.text();
  if (text.length > 12000000) throw new Error('Unexpected response size');
  return text;
}

export async function refresh(previous, venues, now, read = download) {
  const result = {v:1, stores:{}};
  const failed = [];
  for (const source of calendars) {
    const {storeId} = source;
    if (venues.get(storeId)?.tz !== 'Asia/Tokyo') throw new Error('Check directory mapping for ' + storeId);
    const last = previous?.stores?.[storeId];
    try {
      const events = listings(await read(source),source,now);
      if (events.length > 500) throw new Error('Unexpected event count');
      const unchanged = last && JSON.stringify(last.events) === JSON.stringify(events) && last.checked > localDay(+now-2*DAY);
      result.stores[storeId] = unchanged ? last : {checked:localDay(+now), events};
    } catch {
      if (last) result.stores[storeId] = last;
      failed.push(storeId);
    }
  }
  return {result, failed};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = 'data/bigmagic-calendar.json';
  const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : null;
  const venues = directoryVenues(JSON.parse(fs.readFileSync('shops/latest.json')));
  const {result,failed} = await refresh(previous,venues,new Date());
  for (const [id,store] of Object.entries(result.stores)) console.log(id,store.checked,store.events.length);
  fs.writeFileSync(file, JSON.stringify(result,null,2) + '\n');
  for (const store of failed) console.warn('::warning::Could not refresh ' + store + '. Keeping the last good schedule.');
  if (failed.length === calendars.length) throw new Error('All store subscriptions failed');
}
