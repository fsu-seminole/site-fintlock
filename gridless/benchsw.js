// Service worker of tools/bench.html?...&cold=1 (16 Dec; isolated 18 Dec, docs/archive/review/V3-FIXB-18DEC.md; own folder v4, 18 Dec,
// docs/archive/review/V4-BENCH-18DEC.md). It holds no game code and caches nothing.
// ISOLATION (v4). tools/site.sh publishes a bench-only copy of the game under '<site folder>/benchcold/' (the same page,
// the minified bundles, the minified worker, data and routes) and this file in it; the bench registers it with scope
// '<folder>/benchcold/'. Players never open that folder, so the game as anyone plays it is never under this worker. Worker
// scripts live in the folder too, so their requests and what the workers fetch are under it as well (the 18 Dec narrow scope
// 'index.html?benchcold=' missed them: Chromium puts a worker under the service worker whose scope holds the worker
// script's address). Registered with any other scope (the 18 Dec one included) it refuses every arm and removes its
// registration. It claims no client.
// ONE RUN. The bench arms it with a run id; the arm belongs to the page that sent it. A second arm (another id or another
// page) is rejected while one is live. An arm lasts 20 s unless its owner renews it (every 5 s), so a closed or crashed
// bench leaves nothing on: a lapsed run relays nothing. Only its owner can pick it up again with the same id (a page
// that was frozen for more than 20 s; counted in 'lapses', which the bench reports); any other arm replaces it. (Whole bench
// sessions are kept apart by the bench page's Web Lock; this is the second line.)
// A LAPSE WITH ITS PAGE ALIVE (v6, 19 Dec, docs/archive/review/V6-BENCH-19DEC.md G). The bench renews from its own timer, which runs on
// the same main thread as the game frame, so one game task longer than ~15 s (software rendering) lapsed the arm with the page
// alive and the requests in the gap (the game's workers, the frame as it woke) went their normal way, not cold. Now a GET of a
// client enrolled in a lapsed run (not replaced, not ended) asks whether the run's page still exists (clients.get): if it does,
// the request is relayed as before and counted ('held', in the report); if not (closed or crashed), the run is dropped and the
// request is fetched as the browser would (the HTTP cache as normal), and every later one is left alone.
// ENROLLED CLIENTS ONLY. A game frame enrols itself by navigating to benchcold/index.html?benchcold=<the armed run id> (or,
// had that been missed, by a request whose referrer is that address); a worker it starts is enrolled with it (by the worker
// script's request, or by a request whose referrer is that script). Only GETs of enrolled clients are fetched again with
// cache 'no-store' (the HTTP cache is neither read nor written, the address is left as it is) and logged (address, status,
// Content-Length, reply type, destination, wall-clock ms, who asked: 'page', 'worker-script' or 'worker'; at the report also
// the transferred and decoded sizes from this worker's own Resource Timing: the page's timing shows transferSize 0 for a
// relayed reply). Every other request, and every request while not armed, is left alone: the fetch listener returns
// without answering, so it goes its normal way.
// The bench removes the registration when its run ends; any bench page removes a leftover; a leftover also removes itself
// at the first request it sees more than 10 minutes after it was last armed or started.
const NARROW = /\/benchcold\/$/.test(self.registration.scope), boot = Date.now();
let run = null, last = boot; // run: { id, owner (client id of the arming page), until, clients (Set of client ids), workers (Set of script addresses), log, lapses, held (v6: relayed during a lapse, the page alive), skip (requests seen and left alone: [count, first 30 as [address, has a client id, referrer]]) }
const live = (now) => (run && now <= run.until ? run : null);
try { performance.setResourceTimingBufferSize(3000); } catch (e) { /* keep the default */ }
// the log with each relay's sizes from this worker's Resource Timing: [.., transferSize (-1 = no entry), decodedBodySize]
const sized = (log) => { const M = new Map(); try { for (const r of performance.getEntriesByType('resource')) M.set(r.name, [r.transferSize || 0, r.decodedBodySize || 0]); } catch (e) { /* none */ }
  return log.map((x) => { const m = M.get(x[6]); return [x[0], x[1], x[2], x[3], x[4], x[5], m ? m[0] : -1, m ? m[1] : 0, x[7] || '']; }); }; // [8]: who asked (v4)
self.addEventListener('install', (e) => e.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (e) => { if (!NARROW) e.waitUntil(self.registration.unregister().catch(() => {})); });
self.addEventListener('message', (e) => {
  const d = e.data || {}, port = e.ports && e.ports[0], src = (e.source && e.source.id) || '', now = Date.now(), R = run, on = !!live(now);
  const mine = !!R && R.id === d.id && R.owner === src; let ok = false, why = '';
  if (d.cold === 'arm') {
    if (!NARROW) why = 'shared scope: cold runs are disabled';
    else if (!src || !/^[\w-]{6,64}$/.test(String(d.id))) why = 'no run id or no client';
    else if (on && !mine) why = 'another cold run is armed';
    else { ok = true; last = now; const until = now + Math.min(60000, +d.ms || 20000);
      if (mine) { if (!on) R.lapses++; R.until = until; } else { run = { id: d.id, owner: src, until, clients: new Set(), wk: new Set(), workers: new Set(), log: [], lapses: 0, held: 0, skip: [0, []] }; try { performance.clearResourceTimings(); } catch (err) { /* none */ } } }
  } else if (d.cold === 'off' || d.cold === 'report') { ok = mine; why = mine ? '' : 'not this run'; }
  if (port) port.postMessage({ ok, why, boot, until: mine || ok ? run.until : 0, id: mine || ok ? run.id : '', n: mine ? R.log.length : 0, clients: mine ? R.clients.size : 0, lapses: mine ? R.lapses : 0, held: mine ? R.held : 0, skipped: mine && d.cold === 'report' ? R.skip : undefined, log: mine && d.cold === 'report' ? sized(R.log) : undefined });
  if (mine && d.cold === 'off') run = null;
});
// one relayed GET of an enrolled client: fetched again with cache 'no-store' and logged
const relay = (R, e, now) => { const r = e.request, ref = r.referrer || '', tail = (u) => u.split('/').slice(-2).join('/').slice(0, 90);
  const who = /worker$/.test(r.destination) ? 'worker-script' : R.wk.has(e.clientId) || R.workers.has(ref) ? 'worker' : 'page';
  if (/worker$/.test(r.destination)) { R.workers.add(r.url); if (e.resultingClientId) { R.clients.add(e.resultingClientId); R.wk.add(e.resultingClientId); } } // a worker of an enrolled client is enrolled with it
  const name = tail(r.url), put = (x) => { if (R.log.length < 2000) R.log.push(x); };
  return (async () => {
    try { const res = await fetch(r, { cache: 'no-store' }); put([name, res.status, +(res.headers.get('content-length') || 0), res.type, r.destination || '', now, r.url, who]); return res; }
    catch (err) { put([name, 0, 0, 'error: ' + String((err && err.message) || err).slice(0, 80), r.destination || '', now, r.url, who]); throw err; }
  })(); };
self.addEventListener('fetch', (e) => {
  const r = e.request, now = Date.now(), R = live(now), R0 = run;
  if (!R) {
    if (R0 && r.mode !== 'navigate' && r.method === 'GET' && /^https?:/.test(r.url) && ((e.clientId && R0.clients.has(e.clientId)) || R0.workers.has(r.referrer || ''))) { // (v6) a lapsed run's enrolled client: is its page alive?
      e.respondWith((async () => { const c = await self.clients.get(R0.owner).catch(() => null); if (c && run === R0) { R0.held++; return relay(R0, e, now); } if (run === R0) run = null; return fetch(r); })()); return; }
    if (now > last + 600000) self.registration.unregister().catch(() => {}); return; }
  if (r.mode === 'navigate') { let q = ''; try { q = new URL(r.url).searchParams.get('benchcold'); } catch (err) { /* not enrolled */ } if (q === R.id && e.resultingClientId) R.clients.add(e.resultingClientId); return; }
  if (r.method !== 'GET' || !/^https?:/.test(r.url)) return;
  const ref = r.referrer || '', tail = (u) => u.split('/').slice(-2).join('/').slice(0, 90);
  if (!(e.clientId && R.clients.has(e.clientId))) { if (!ref.includes('benchcold=' + R.id + '&') && !R.workers.has(ref)) { if (R.skip[0]++ < 30) R.skip[1].push([tail(r.url), e.clientId ? 1 : 0, tail(ref)]); return; } if (e.clientId) { R.clients.add(e.clientId); if (R.workers.has(ref)) R.wk.add(e.clientId); } } // asked by the run's frame or by one of its workers
  e.respondWith(relay(R, e, now));
});
