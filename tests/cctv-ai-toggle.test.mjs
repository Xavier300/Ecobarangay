import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

// Exercise the real bridge/worker lifecycle against a synthetic Auth/data API.
const api = createServer((request, response) => {
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify(request.url.startsWith('/auth/v1/user')
    ? { id: '20000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated' }
    : [{ id: 'cam-01' }]));
});
await new Promise(resolve => api.listen(0, '127.0.0.1', resolve));
const reservation = createServer();
await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
const port = reservation.address().port;
await new Promise(resolve => reservation.close(resolve));
const settings = join(process.cwd(), '.tmp-cctv-browser-tests', `ai-toggle-${randomUUID()}.local`);
const child = spawn(process.execPath, ['scripts/tapo-bridge.mjs'], {
  env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${api.address().port}`,
    SUPABASE_PUBLISHABLE_KEY: 'test-public-key', SUPABASE_SERVICE_ROLE_KEY: '',
    CCTV_VIDEO_FILE_1: 'nonexistent-toggle-test-video.mp4', CCTV_BRIDGE_PORT: String(port),
    CCTV_AI_SETTINGS_PATH: settings, AI_ENABLED: 'false' }, stdio: ['ignore', 'pipe', 'pipe']
});
child.stdout.on('data', () => {}); child.stderr.on('data', () => {});
const headers = { Origin: 'http://localhost:5173', Referer: 'http://localhost:5173/official.html',
  Authorization: 'Bearer test-token', 'Content-Type': 'application/json' };
const request = (path, options = {}) => fetch(`http://127.0.0.1:${port}${path}`,
  { headers, signal: AbortSignal.timeout(3000), ...options });
async function waitUntil(fn, timeout = 20000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    try { if (await fn()) return; } catch (_) {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Bridge did not reach expected state');
}
try {
  await waitUntil(async () => (await request('/cameras')).ok);
  assert.equal((await request('/cameras', { headers: { ...headers, Authorization: '' } })).status, 401);
  assert.equal((await request('/ai/cam-02', { method: 'POST', body: '{"enabled":true}' })).status, 404);
  assert.equal((await request('/ai/cam-01', { method: 'POST', body: '{"enabled":"false"}' })).status, 400);
  assert.equal((await request('/cameras')).status, 200);
  await request('/ai/cam-01', { method: 'POST', body: '{"enabled":true}' });
  await waitUntil(async () => (await (await request('/cameras')).json())[0].ai_online);
  await request('/ai/cam-01', { method: 'POST', body: '{"enabled":false}' });
  const [camera] = await (await request('/cameras')).json();
  assert.equal(camera.ai_enabled, false); assert.equal(camera.ai_online, false);
  assert.deepEqual((await (await request('/predictions/cam-01')).json()).detections, []);
  assert.equal(JSON.parse(await readFile(settings, 'utf8'))['cam-01'], false);
  // A terminated worker must not restart through its close/retry handler.
  await new Promise(resolve => setTimeout(resolve, 10500));
  assert.equal((await (await request('/cameras')).json())[0].ai_online, false);
  console.log('PASS real worker toggle, persisted state, disabled retry, payload validation and camera authorization');
} finally {
  await request('/ai/cam-01', { method: 'POST', body: '{"enabled":false}' }).catch(() => {});
  child.kill();
  await new Promise(resolve => api.close(resolve));
}
