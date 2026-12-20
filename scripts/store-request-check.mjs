import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {onRequestPost} from '../functions/api/store-request.js';
import {storeFields,reviewBody,reviewedStore} from './store-request.mjs';
import {addReviewedStore} from './approve-store.mjs';
import {validateCurated, COL, rowArray} from './shops-data.mjs';

const sample={name:'Games `n` More',country:'US',city:'Seattle',address:'123 Sample Lane',tz:'America/Los_Angeles',hours:'Fri 4pm to midnight',website:'https://example.com/'};
const owner={id:885};
const event={action:'created',repository:{private:true,owner},sender:owner,comment:{user:owner,body:'/approve-store'},issue:{number:123,state:'open',body:reviewBody(sample)}};
const read=file=>JSON.parse(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'));
const curated=read('data/shops-curated.json'), live=read('shops/latest.json');
const run=(ev=event)=>addReviewedStore(ev,curated,live,'2026-12-19');

test('only public, bounded details enter review, even with pasted links and Markdown',()=>{
  for (const bad of [{name:''},{country:'USA'},{tz:'Nowhere/Invalid'},{website:'https://login:password@example.com/'},{id:'123'},{lat:22},{website:'javascript:x'},{city:'a'.repeat(301)},{address:'\u202etext'}]) assert.equal(storeFields({...sample,...bad}),null);
  assert.deepEqual(reviewedStore(event),sample);
  assert.equal(storeFields({...sample,country:'ZZ'}),null);
  assert.equal(storeFields({...sample,tz:'Asia/Tokyo'}),null);
  assert.equal(storeFields({...sample,tz:'+02:00'}),null);
  assert.throws(()=>run({...event,issue:{...event.issue,body:reviewBody({...sample,tz:'Asia/Tokyo'})}}));
});
test('only a fresh owner approval can release the exact record in the private issue',()=>{
  for(const patch of [{action:'edited'},{sender:{id:11}},{repository:{...event.repository,private:false}},{comment:{user:{id:7},body:'/approve-store'}},{comment:{user:owner,body:'/approve-store hi'}},{issue:{...event.issue,state:'closed'}},{issue:{...event.issue,pull_request:{}}},{issue:{...event.issue,body:'other feedback'}},{issue:{...event.issue,body:event.issue.body+event.issue.body}}]) assert.throws(()=>run({...event,...patch}));
});
test('the optional store calendar is reviewed and preserved in both directory sources',()=>{
  const eventsUrl = 'https://example.com/calendar?area=east';
  const approval = link => ({...event,issue:{...event.issue,body:reviewBody({...sample,eventsUrl:link})}});
  const result = run(approval(eventsUrl));
  const row = result.curated.shops.at(-1);
  assert.equal(row.events_url,eventsUrl);
  assert.equal(row.eventsUrl,undefined);
  assert.equal(result.latest.shops.find(r=>r[COL.id]===row.id)[COL.events_url],eventsUrl);
  assert.deepEqual(storeFields({...sample,eventsUrl:''}),sample);
  for (const link of ['javascript:x','https://login:secret@example.com','http://example.com','https://example.com/\\a','https://example.com/'+'a'.repeat(300)]) {
    assert.equal(storeFields({...sample,eventsUrl:link}),null);
    assert.throws(()=>run(approval(link)));
  }
  // A new listing cannot claim a restricted calendar from a different store.
  assert.throws(()=>run(approval('https://www.hareruyamtg.com/ja/events/?shop=8')));
});
test('approved directory rows survive a weekly rebuild and a replay does not duplicate them',()=>{
  const result=run();
  const row=result.curated.shops.at(-1);
  assert.equal(result.latest.shops.length,live.shops.length+1);
  assert.equal(result.curated.shops.length,curated.shops.length+1);
  assert.equal(JSON.stringify(row).includes('885'),false);
  const newRow=result.latest.shops.find(r=>r[COL.id]===row.id);
  assert.deepEqual(rowArray(validateCurated({v:1,shops:[row]},{}).rows[0]),newRow);
  assert.equal(newRow[COL.opening_hours],sample.hours);
  assert.equal(newRow[COL.hours],null);
  assert.equal(addReviewedStore(event,result.curated,result.latest,'2027-01-01'),null);
  const elsewhere = {...event,issue:{...event.issue,body:reviewBody({...sample,city:'Portland'})}};
  assert.equal(addReviewedStore(elsewhere,result.curated,result.latest,'2027-01-01').latest.shops.length,live.shops.length+2);
  const timed=run({...event,issue:{...event.issue,body:reviewBody({...sample,hours:'Mo-Fr 10:00-19:00'})}});
  assert.equal(timed.curated.shops.at(-1).opening_hours,'Mo-Fr 10:00-19:00');
});
test('submission gets a receipt only after GitHub accepts the private request. Failure never writes the directory',async t=>{
  const calls=[], jobs=[];
  let privateRepo=true, ok=true;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push([url,options]);
    if(url.endsWith('/issues')) return Response.json({number:23},{status:ok?201:503});
    return Response.json({private:privateRepo});
  });
  const env={FEEDBACK_ISSUES_REPO:'test/repo',FEEDBACK_ISSUES_TOKEN:'fake',FEEDBACK_TO:'test@example.com',RESEND_API_KEY:'fake'};
  const send=(body,config=env)=>onRequestPost({request:new Request('https://example.com/api/store-request',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),env:config,waitUntil:p=>jobs.push(p)});
  assert.equal((await send(sample,{})).status,503);
  assert.equal((await send({...sample,id:'secret'})).status,400);
  assert.equal((await send({...sample,address:'栄'.repeat(3600)})).status,413);
  assert.equal(calls.length,0);
  privateRepo=false;
  assert.equal((await send(sample)).status,503);
  assert.equal(calls.length,1);
  privateRepo=true;ok=false;
  assert.equal((await send(sample)).status,503);
  ok=true;
  const reply=await send(sample);
  assert.equal(reply.status,202);
  assert.deepEqual(await reply.json(),{accepted:true});
  await Promise.all(jobs);
  const ticket=JSON.parse(calls.at(-2)[1].body);
  assert.equal(ticket.body,reviewBody(storeFields(sample)));
  assert.match(calls.at(-1)[0],/resend\.com/);
  assert.equal(calls.some(([url])=>url.includes('example.com')),false);
});

test('the inbox deduplicates retries and throttles different suggestions from the same connection', async t => {
  const cache = new Map(), jobs = [];
  const initial = globalThis.caches;
  t.after(() => { if (initial) globalThis.caches = initial; else delete globalThis.caches; });
  globalThis.caches = {default:{
    match: key => cache.get(key.url),
    put: async (key, response) => cache.set(key.url, response)
  }};
  let issues = 0;
  t.mock.method(globalThis, 'fetch', async url => url.endsWith('/issues')
    ? Response.json({number:++issues},{status:201}) : Response.json({private:true}));
  const send = data => onRequestPost({
    request:new Request('https://example.com/api/store-request', {
      method:'POST',headers:{'content-type':'application/json','CF-Connecting-IP':'192.0.2.5'},body:JSON.stringify(data)
    }),
    env:{FEEDBACK_ISSUES_REPO:'test/repo',FEEDBACK_ISSUES_TOKEN:'fake'},
    waitUntil:p => jobs.push(p)
  });
  assert.equal((await send(sample)).status,202);
  await Promise.all(jobs);
  assert.equal((await send(sample)).status,202);
  assert.equal((await send({...sample,name:'Different shop'})).status,429);
  assert.equal(issues,1);
  for (const url of cache.keys()) assert.doesNotMatch(url,/192\.0\.2\.5|Seattle/);
});
