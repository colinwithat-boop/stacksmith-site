// A review request can only create an issue in the private feedback inbox.
// The app receives no repository details. No visitor location, account,
// images or collection contents are accepted. Submitted URLs are never fetched.
function json(value, status) {
  return Response.json(value, {status, headers: {'Cache-Control': 'no-store'}});
}
export function serviceInfo(kind) {
  return json({service:kind+'-request', version:1}, 200);
}
export async function submitForReview({request, env, waitUntil}, kind, prepare) {
  const repo = env.FEEDBACK_ISSUES_REPO?.trim().replace(/^https?:\/\/github\.com\//,'').replace(/\/+$/, '');
  const token = env.FEEDBACK_ISSUES_TOKEN?.trim();
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) return json({error:'unavailable'}, 503);
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return json({error:'format'}, 415);
  if (Number(request.headers.get('Content-Length')) > 10000) return json({error:'size'}, 413);
  if (!request.body) return json({error:'details'}, 400);
  const reader = request.body.getReader();
  const buffer = new Uint8Array(10000);
  let offset = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    if (offset + value.byteLength > buffer.length) {
      await reader.cancel();
      return json({error:'size'}, 413);
    }
    buffer.set(value, offset);
    offset += value.byteLength;
  }
  const raw = new TextDecoder().decode(buffer.subarray(0, offset));
  let input, review;
  try { input = JSON.parse(raw); } catch { return json({error:'details'}, 400); }
  try { review = await prepare(input); } catch { return json({error:'unavailable'}, 503); }
  if (!review) return json({error:'details'}, 400);
  const {body} = review;
  const digest = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), n=>n.toString(16).padStart(2,'0')).join('');
  const cache = globalThis.caches?.default;
  const key = async value => new Request(new URL('/api/' + kind + '-request/cache/' + await digest(value), request.url));
  const submission = await key(body);
  const ip = request.headers.get('CF-Connecting-IP');
  const throttle = ip ? await key('rate/' + ip) : null;
  const accepted = () => json({accepted:true}, 202);
  if (cache && await cache.match(submission)) return accepted();
  if (cache && throttle && await cache.match(throttle)) return json({error:'wait'}, 429);
  try {
    const headers = {Authorization:'Bearer ' + token, Accept:'application/vnd.github+json', 'User-Agent':'Stacksmith-review', 'Content-Type':'application/json'};
    const base = 'https://api.github.com/repos/' + repo;
    // Fail closed if the inbox has moved or been made public.
    const target = await fetch(base, {headers, redirect:'error'});
    if (!target.ok || (await target.json()).private !== true) return json({error:'unavailable'}, 503);
    const title = review.title.slice(0,175).replaceAll('@','＠');
    const result = await fetch(base + '/issues', {method:'POST', headers, redirect:'error', body:JSON.stringify({title,body,labels:['feedback',kind+'-request']})});
    if (result.status !== 201) return json({error:'unavailable'},503);
    const issue = await result.json();
    if (!Number.isSafeInteger(issue.number) || issue.number <= 0) return json({error:'unavailable'},503);
    // Success depends on the private issue only. A mail outage must never invite duplicate requests.
    if (cache) {
      const keep = (key, seconds) => cache.put(key,new Response('1',{headers:{'Cache-Control':'public, max-age=' + seconds}}));
      waitUntil(keep(submission, 3600));
      if (throttle) waitUntil(keep(throttle, 30));
    }
    if (env.RESEND_API_KEY && env.FEEDBACK_TO) {
      waitUntil(fetch('https://api.resend.com/emails', {
        method:'POST', headers:{Authorization:'Bearer ' + env.RESEND_API_KEY,'Content-Type':'application/json'},
        body:JSON.stringify({from: env.FEEDBACK_FROM || 'Stacksmith <onboarding@resend.dev>',
          to:env.FEEDBACK_TO.split(',').map(s=>s.trim()).filter(Boolean), subject:'[Stacksmith] ' + title,
          text:'Review this ' + kind + ' in your private inbox\nhttps://github.com/' + repo + '/issues/' + issue.number + '\n\n' + body}),
      }));
    }
    return accepted();
  } catch { return json({error:'unavailable'},503); }
}
