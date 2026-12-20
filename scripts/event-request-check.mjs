import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {onRequestGet, onRequestPost} from '../functions/api/event-request.js';
import {eventBody, eventFields, reviewedEvent, directoryVenues} from './event-request.mjs';
import {addReviewedEvent} from './approve-event.mjs';
import {eventId, publicFeed, stageDirectory} from './event-feed.mjs';

const directory = {v:1, fields:['name','id','tz'], shops:[
  ['Seattle Cards','seattle','America/Los_Angeles'], ['Tokyo Games','tokyo','Asia/Tokyo'],
]};
const now = new Date('2028-02-29T04:00:00Z');
const empty = {v:1, updated:'2028-02-27', events:[]};
const sample = {storeId:'seattle', title:'Friday `Magic`', date:'2028-02-29', time:'19:30', format:'Draft', fee:'$15', website:'https://example.com/event'};
const owner = {id:773503, login:'owner-private'};
function approval(record = sample) {
  return {action:'created',repository:{private:true,owner}, sender:owner, comment:{user:owner,body:'/approve-event'},
    issue:{number:17233, state:'open', body:eventBody(record), title:'not authoritative', user:{login:'private-contact'}}};
}
const add = (fields, source = empty) => addReviewedEvent(approval(fields), directory, source, now);

test('accepts only bounded public event fields and a real local day and clock time', () => {
  const {storeId,title,date,time} = sample;
  assert.deepEqual(eventFields({...sample, format:' ', fee:'', website:''}), {storeId,title,date,time});
  assert.deepEqual(reviewedEvent(approval()),sample);
  assert.deepEqual(reviewedEvent(approval({...sample, title:'Draft ```json @club'})), {...sample, title:'Draft ```json @club'});
  for (const patch of [
    {storeId:''},{title:' '},{title:'a'.repeat(121)},{title:'\u202ehidden'},{format:'a'.repeat(61)},{fee:22},
    {time:'24:00'},{time:'09:60'},{time:'3:00'},{date:'2027-02-29'},{date:'2028-04-31'},{date:'2028-2-1'},
    {website:'https://user:secret@example.com/'},{website:'javascript:alert(1)'},{website:'https:///example.com'},
    {id:'fake'},{account:'member'},{lat:42},{location:'home'},{tz:'US/Pacific'},{note:'private'},
  ]) {
    assert.equal(eventFields({...sample,...patch}),null);
    assert.throws(()=>add({...sample,...patch}));
  }
});

test('rejects missing venues and past dates according to the venue, including across UTC midnight', () => {
  assert.equal(add({...sample,date:'2028-02-28'}).events.length,1); // Still February 28 in Seattle.
  assert.throws(()=>add({...sample,date:'2028-02-28',storeId:'tokyo'}));
  assert.throws(()=>add({...sample,storeId:'unknown'}));
  assert.throws(()=>addReviewedEvent(approval(),{...directory,v:2},empty,now));
  assert.throws(()=>addReviewedEvent(approval(),directory,empty,new Date('2028-03-01T08:00:00Z')));
});

test('only an exact new owner comment on one open private event request can publish', () => {
  const original = approval(), issue = original.issue;
  for (const patch of [
    {action:'edited'}, {repository:{private:false,owner}}, {sender:{id:1}}, {comment:{user:{id:2},body:'/approve-event'}},
    {comment:{user:owner,body:'/approve-event now'}}, {comment:{user:owner,body:'/approve-store'}},
    {issue:{...issue,state:'closed'}}, {issue:{...issue,pull_request:{}}}, {issue:{...issue,body:issue.body + issue.body}},
    {issue:{...issue,body:issue.body.replace('event request','store request')}}, {issue:{...issue,body:issue.body+'\nprivate notes'}},
  ]) assert.throws(()=>addReviewedEvent({...original,...patch},directory,empty,now));
});

test('approval has stable identities and chronological order across retries, with no private fields', () => {
  const first = add(sample);
  assert.deepEqual(first,{v:1,updated:'2028-02-29',events:[{id:eventId(sample),...sample}]});
  assert.equal(add(sample,first),null);
  assert.throws(()=>add({...sample,fee:'$20'},first));
  const earlier = {...sample,time:'11:00'};
  const second = add(earlier,first);
  assert.deepEqual(second,add(sample,add(earlier)));
  assert.deepEqual(second.events.map(x=>x.time),['11:00','19:30']);
  assert.equal(add(sample,second),null);
  assert.doesNotMatch(JSON.stringify(second),/private|773503|17233|approve-event|authoritative/);
});

test('both deployments stage only a validated feed, filtering expired events and removed venues', t => {
  const source = add({...sample,storeId:'tokyo'},add(sample));
  const venues = directoryVenues(directory);
  const next = new Date('2028-02-29T16:00:00Z');
  assert.deepEqual(publicFeed(source,venues,next).events.map(e=>e.storeId),['seattle']);
  const tokyoOnly = {...directory,shops:[directory.shops[1]]};
  assert.deepEqual(publicFeed(source,directoryVenues(tokyoOnly),now).events.map(e=>e.storeId),['tokyo']);
  for (const bad of [
    {...source, notes:'private'}, {...source,v:2}, {...source,events:[...source.events,...source.events]},
    {...source,events:[{...source.events[0],reporter:'private'}]}, {...source,events:[{...source.events[0],id:'forged'}]},
  ]) assert.throws(()=>publicFeed(bad,venues,now));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'stacksmith-event-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.writeFileSync(path.join(dir,'latest.json'),JSON.stringify(directory));
  fs.writeFileSync(path.join(dir,'events.json'),JSON.stringify(source));
  fs.writeFileSync(path.join(dir,'review.json'),'private');
  const out = path.join(dir,'public');
  stageDirectory(dir,out,next);
  assert.deepEqual(fs.readdirSync(out).sort(),['events.json','latest.json']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out,'events.json'))),publicFeed(source,venues,next));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out,'latest.json'))),directory);
});

test('the endpoint reads only the local directory, checks the private inbox and waits for issue creation',async t=>{
  const calls = [], assets = [];
  let privateRepo = true, issueStatus = 201;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push({url,options});
    if (url.endsWith('/issues')) return Response.json({number:23},{status:issueStatus});
    return Response.json({private:privateRepo});
  });
  const env = {FEEDBACK_ISSUES_REPO:'test/inbox', FEEDBACK_ISSUES_TOKEN:'fake',
    ASSETS:{fetch:async url=>{assets.push(String(url));return Response.json(directory);}}};
  const send = (fields, override={}, type='application/json') => onRequestPost({
    request:new Request('https://example.org/api/event-request?private=value',{method:'POST',
      headers:{'content-type':type},body:JSON.stringify(fields)}),env:{...env,...override},waitUntil:()=>{},
  });
  const future = {...sample,date:'2099-06-01'};
  assert.deepEqual(await onRequestGet().json(),{service:'event-request',version:1});
  assert.equal((await send(future,{FEEDBACK_ISSUES_TOKEN:''})).status,503);
  assert.equal((await send({...future,lat:33})).status,400);
  assert.equal((await send({...future,title:'栄'.repeat(4000)})).status,413);
  assert.equal((await send(future,{},'text/plain')).status,415);
  assert.equal(assets.length,0);
  assert.equal((await send({...future,storeId:'unknown'})).status,400);
  assert.equal((await send({...future,date:'2000-01-01'})).status,400);
  assert.equal((await send(future,{ASSETS:{fetch:async()=>new Response(null,{status:404})}})).status,503);
  assert.equal(calls.length,0);
  privateRepo=false;
  assert.equal((await send(future)).status,503);
  assert.equal(calls.length,1);
  privateRepo=true;
  issueStatus=503;
  assert.equal((await send(future)).status,503);
  issueStatus=201;
  const response = await send(future);
  assert.equal(response.status,202);
  assert.deepEqual(await response.json(),{accepted:true});
  assert.ok(assets.every(url=>url==='https://example.org/shops/latest.json'));
  assert.ok(calls.every(c=>c.url.startsWith('https://api.github.com/repos/test/inbox')));
  const ticket = JSON.parse(calls.at(-1).options.body);
  assert.deepEqual(ticket.labels,['feedback','event-request']);
  assert.match(ticket.title,/Seattle Cards/);
  assert.equal(ticket.body,eventBody(future));
  assert.doesNotMatch(ticket.body,/private=value|fake/);
});
