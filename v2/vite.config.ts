import { defineConfig, type Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';

// Fixed local, read-only endpoints. /global/meta is deliberately excluded:
// the legacy handler may trigger ensure_refresh() despite being a GET.
function bridge(): Plugin {
  const cache = new Map<string, { at: number; body: string; status: number }>();
  async function middleware(req: IncomingMessage, res: ServerResponse, next: () => void) {
    if (!req.url?.startsWith('/bridge/')) return next();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') { res.statusCode = 405; res.end('{"error":"read_only"}'); return; }
    const url = new URL(req.url, 'http://127.0.0.1');
    let target = '';
    if (url.pathname === '/bridge/status') target = '/v1/global/status';
    if (url.pathname === '/bridge/learning') target = '/v1/learning/status';
    if (url.pathname === '/bridge/point') {
      const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
      const cycle = url.searchParams.get('cycle') || '';
      if (!url.searchParams.has('lat') || !url.searchParams.has('lon') || !Number.isFinite(lat) || !Number.isFinite(lon)
          || Math.abs(lat) > 85 || Math.abs(lon) > 180 || !/^\d{8}T(00|06|12|18)$/.test(cycle)) {
        res.statusCode = 422; res.end('{"error":"invalid_coordinates_or_cycle"}'); return;
      }
      target = '/v1/global/point?' + new URLSearchParams({ lat: String(lat), lon: String(lon), cycle });
    }
    if (!target) { res.statusCode = 404; res.end('{"error":"unsupported_endpoint"}'); return; }
    const old = cache.get(target);
    if (old && Date.now() - old.at < (target.includes('/point') ? 300000 : 15000)) {
      res.statusCode = old.status; res.end(old.body); return;
    }
    try {
      const upstream = await fetch('http://127.0.0.1:8811' + target, { signal: AbortSignal.timeout(12000) });
      const body = await upstream.text();
      if (body.length > 2_000_000) throw new Error('response_limit');
      if (!upstream.ok) {
        res.statusCode = 503; res.end(JSON.stringify({ error: 'source_unavailable', upstreamStatus: upstream.status })); return;
      }
      JSON.parse(body);
      if (cache.size > 128) cache.delete(cache.keys().next().value!);
      cache.set(target, { at: Date.now(), body, status: upstream.status });
      res.statusCode = upstream.status; res.end(body);
    } catch {
      res.statusCode = 503;
      res.end(JSON.stringify({ error: 'legacy_service_unavailable', message: '기존 로컬 자료 서비스에 연결할 수 없습니다. 예보를 생성값으로 대체하지 않습니다.' }));
    }
  }
  return { name: 'poseidon-read-only-bridge', configureServer: s => { s.middlewares.use(middleware); },
    configurePreviewServer: s => { s.middlewares.use(middleware); } };
}

export default defineConfig({
  base: './',
  plugins: process.env.VITE_LOCAL_FORECAST === '1' ? [bridge()] : [],
  build: { license: {fileName:'THIRD-PARTY-LICENSES.md'}, chunkSizeWarningLimit: 1200, rollupOptions: { output: { manualChunks: {
    ocean: ['three'], map: ['maplibre-gl'], geodesy: ['geographiclib-geodesic']
  } } } }
});
