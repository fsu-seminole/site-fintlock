// Service worker of tools/bench.html?...&cold=1 (16 Dec; docs/perf/TIMECTL2-16DEC.md "HTTP-cold"). The test site serves it
// next to bench.html (tools/site.sh). It holds no game code and caches nothing.
// While the bench has ARMED it (a message every 5 s; an armed state lasts 20 s), every GET of the pages and workers in
// its scope that is not a page navigation is fetched again from the network with cache 'no-store': the HTTP cache is
// neither read nor written, the address is left as it is. Each relay is logged (address, status, Content-Length, reply
// type, what asked for it, wall-clock ms; at the report also the transferred and decoded sizes from this worker's own
// Resource Timing: the page's timing shows transferSize 0 for a relayed reply) and the bench reads the log after the load. Not armed: it answers nothing, so
// every request goes its normal way. The bench removes the registration when its run ends; a worker left behind (tab
// closed mid-run) removes itself at the first request it sees more than 10 minutes after it was last armed or started.
let until = 0, id = '', LOG = [];
try { performance.setResourceTimingBufferSize(3000); } catch (e) { /* keep the default */ }
// the log with each relay's sizes from this worker's Resource Timing: [.., transferSize (-1 = no entry), decodedBodySize]
const sized = () => { const M = new Map(); try { for (const r of performance.getEntriesByType('resource')) M.set(r.name, [r.transferSize || 0, r.decodedBodySize || 0]); } catch (e) { /* none */ }
  return LOG.map((x) => { const m = M.get(x[6]); return [x[0], x[1], x[2], x[3], x[4], x[5], m ? m[0] : -1, m ? m[1] : 0]; }); };
const boot = Date.now();
self.addEventListener('install', (e) => e.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => {
  const d = e.data || {}, port = e.ports && e.ports[0];
  if (d.cold === 'arm') { until = Date.now() + Math.min(60000, +d.ms || 20000); if (d.id !== id) { id = d.id; LOG = []; try { performance.clearResourceTimings(); } catch (e) { /* none */ } } }
  else if (d.cold === 'off') until = 0;
  if (port) port.postMessage({ boot, until, id, n: LOG.length, log: d.cold === 'report' ? sized() : undefined });
});
self.addEventListener('fetch', (e) => {
  const r = e.request, now = Date.now();
  if (now > until) { if (now > Math.max(until, boot) + 600000) self.registration.unregister().catch(() => {}); return; }
  if (r.method !== 'GET' || r.mode === 'navigate' || !/^https?:/.test(r.url)) return;
  e.respondWith((async () => {
    try { const res = await fetch(r, { cache: 'no-store' }); if (LOG.length < 2000) LOG.push([r.url.split('/').slice(-2).join('/').slice(0, 90), res.status, +(res.headers.get('content-length') || 0), res.type, r.destination || '', now, r.url]); return res; }
    catch (err) { if (LOG.length < 2000) LOG.push([r.url.split('/').slice(-2).join('/').slice(0, 90), 0, 0, 'error: ' + String((err && err.message) || err).slice(0, 80), r.destination || '', now, r.url]); throw err; }
  })());
});
