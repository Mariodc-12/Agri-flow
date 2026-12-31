#!/usr/bin/env node
/**
 * Tiny load test (no dependencies). Usage:
 *   node scripts/load-test.mjs https://agriflow-api-7r6r.onrender.com [path] [concurrency] [seconds]
 * Defaults: /health, 20 workers, 20 seconds. Reports requests/sec, error count and latency percentiles.
 * Only point it at your own service; start with /health, then a public list such as /product.
 * Note: the API rate-limits each IP (120 requests/minute), so 429 responses are expected for heavy runs
 * from one machine; that itself proves the limiter works.
 */
const [base, path = '/health', c = '20', secs = '20'] = process.argv.slice(2);
if (!base) { console.error('Give the API base URL.'); process.exit(1); }
const url = base.replace(/\/$/, '') + path;
const end = Date.now() + Number(secs) * 1000;
const lat = []; const codes = {};
async function worker() {
  while (Date.now() < end) {
    const t = performance.now();
    try { const r = await fetch(url); codes[r.status] = (codes[r.status] || 0) + 1; await r.arrayBuffer(); }
    catch { codes.error = (codes.error || 0) + 1; }
    lat.push(performance.now() - t);
  }
}
await Promise.all(Array.from({ length: Number(c) }, worker));
lat.sort((a, b) => a - b);
const p = (q) => lat[Math.min(lat.length - 1, Math.floor(lat.length * q))]?.toFixed(0);
console.log({ url, requests: lat.length, perSecond: (lat.length / Number(secs)).toFixed(1), statusCodes: codes, p50ms: p(0.5), p95ms: p(0.95), p99ms: p(0.99) });
