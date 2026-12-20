import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calendars, listings, magicDetails, refresh} from './import.mjs';
import {eventId, withSchedules} from '../event-feed.mjs';

const at = new Date('2026-12-19T16:00:00Z'); // Sunday in Japan
const source = calendars[1], storeId = source.storeId;
const venues = new Map(calendars.map(c => [c.storeId,{name:c.storeId,tz:'Asia/Tokyo'}]));
const wrap = (records,owner=source.account) => [
  'BEGIN:VCALENDAR', 'VERSION:2.0','X-WR-TIMEZONE:Asia/Tokyo','X-WR-CALNAME:'+owner+'@gmail.com',
  ...records.flatMap(lines=>['BEGIN:VEVENT',...lines,'END:VEVENT']), 'END:VCALENDAR','',
].join('\r\n');
const example = ['UID:public','DTSTART:20261219T160000Z','SUMMARY:MTG スタンダード','DESCRIPTION:参加費 500円'];
const empty = {v:1,updated:'2026-12-19',events:[]};

test('uses venue-local dates, strips private data and only outputs safe public fields', () => {
  const results = listings(wrap([[...example,'ATTENDEE:mailto:player@example.com','ORGANIZER:mailto:test@example.com','URL:https://example.org/'],
    ['UID:hidden','SUMMARY:MTG','DTSTART:20261221T090000Z','CLASS:PRIVATE'],
    ['UID:closed','SUMMARY:MTG','DTSTART;VALUE=DATE:20261221'],
    ['UID:old','SUMMARY:MTG','DTSTART:20261219T140000Z'],
    ['UID:far','SUMMARY:MTG','DTSTART:20270331T140000Z'],
    ['UID:cancelled','SUMMARY:MTG','DTSTART:20261220T140000Z','STATUS:CANCELLED']]),source,at);
  assert.deepEqual(results,[{storeId, title:'MTG スタンダード', date:'2026-12-20', time:'01:00', format:'Standard', fee:'¥500', website:source.website}]);
  assert.throws(()=>listings(wrap([example],'different'),source,at));
  assert.throws(()=>listings('<html>oops</html>',source,at));
});

test('weekly series use their original start and count, skip holidays and respect moved and cancelled occurrences', () => {
  const records = [
    ['UID:weekly','DTSTART;TZID=Asia/Tokyo:20261213T180000','SUMMARY:MTG FNMモダン','RRULE:FREQ=WEEKLY;COUNT=6;BYDAY=SU','EXDATE;TZID=Asia/Tokyo:20261227T180000'],
    ['UID:weekly','RECURRENCE-ID;TZID=Asia/Tokyo:20270103T180000','STATUS:CANCELLED'],
    ['UID:weekly','RECURRENCE-ID;TZID=Asia/Tokyo:20270110T180000','DTSTART:20270111T100000Z','SUMMARY:MTG FNMモダン'],
  ];
  assert.deepEqual(listings(wrap(records),source,at).map(e => e.date+' '+e.time),['2026-12-20 18:00','2027-01-11 19:00','2027-01-17 18:00']);
});

test('filters mixed games, keeps specific Magic titles and never treats a generic prerelease as Magic', () => {
  for (const title of ['ポケモンカード','ヴァンガード ショップファイト（スタンダード）','ONE PIECEカードゲーム スタンダードバトル','遊戯王','Store Championship','休業日','MTG 中止','Prerelease','MTG https://example.org']) {
    assert.equal(magicDetails(title,''),null);
  }
  for (const title of ['旧枠モダンBM杯','MTG　FNMモダン','BMミステリーレガシーVol.55','スタンダード・ショーダウン','コマンダー対戦会','Star Trek™ Standard Showdown','MTG マジックリーグ','Nauctis Prerelease']) {
    assert.ok(magicDetails(title,''),title);
  }
  assert.equal(magicDetails('コマンダー対戦会','■参加費　無料').fee,'¥0');
});

test('a failure keeps only the affected branch and never perpetuates a stale schedule', async () => {
  const good = async c => wrap([example],c.account);
  const previous = (await refresh(null,venues,at,good)).result;
  const response = await refresh(previous,venues,at,async c=>c===source?'':wrap([['UID:other','DTSTART:20261220T100000Z','SUMMARY:Pokémon']],c.account));
  assert.deepEqual(response.failed,[storeId]);
  assert.equal(response.result.stores[storeId].events.length,1);
  assert.equal(response.result.stores[calendars[0].storeId].events.length,0);
  const gap = response.result.stores[storeId];
  gap.events[0].date = '2026-12-29';
  assert.equal(withSchedules(empty,venues,at,response.result).events.length,1);
  assert.equal(withSchedules(empty,venues,new Date('2026-12-26T10:00:00Z'),response.result).events.length,0);
});

test('approval still wins and two different formats can share a start time', () => {
  const [event] = listings(wrap([example]),source,at);
  const curated = {...event, fee:'¥300'};
  const accepted = {...empty,events:[{id:eventId(curated),...curated}]};
  const data = {v:1,stores:{[storeId]:{checked:'2026-12-20',events:[event,{...event,title:'MTG Pioneer',format:'Pioneer'}]}}};
  const result = withSchedules(accepted,venues,at,data);
  assert.equal(result.events.length,2);
  assert.equal(result.events.find(e=>e.title===event.title).fee,'¥300');
  assert.deepEqual(withSchedules(accepted,new Map(),at,data).events,[]);
  assert.throws(()=>withSchedules(accepted,venues,at,{v:1,stores:{'other-store':data.stores[storeId]}}));
  assert.throws(()=>withSchedules(accepted,venues,at,data,{v:1,checked:'2026-12-20',events:[{...event,privateNote:'no'}]}));
});
