import assert from 'node:assert/strict';
import test from 'node:test';
import { aiConfig, createCctvAccess, createEvidenceQueue } from '../scripts/cctv-ai.mjs';
import { createServer } from 'node:http';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

test('AI defaults and invalid sampling/confirmation configuration', () => {
  assert.deepEqual(aiConfig({}), { threshold: .4, fps: 1, confirmedFrames: 3, cooldown: 60, clearFrames: 5, feedFps: 8 });
  for (const env of [{ AI_INFERENCE_FPS: '0' }, { AI_CONFIDENCE_THRESHOLD: 'NaN' },
    { AI_MIN_CONFIRMED_FRAMES: '1.5' }, { AI_EVENT_COOLDOWN_SECONDS: '-1' }])
    assert.throws(() => aiConfig(env));
});
test('camera API fails closed without backend configuration or a bearer token', async () => {
  await assert.rejects(() => createCctvAccess({})('Bearer fake'), /CCTV_CONFIG_MISSING/);
  assert.equal(await createCctvAccess({ SUPABASE_URL: 'https://example.com', SUPABASE_PUBLISHABLE_KEY: 'public' })(''), null);
});

test('annotated evidence survives persistence failures and retries with stable ID', async () => {
  const root = join(process.cwd(), '.tmp-cctv-browser-tests', `queue-${randomUUID()}`);
  await mkdir(root, { recursive: true });
  let offline = true;
  const writes = [];
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    response.setHeader('Content-Type', 'application/json');
    if (offline) { response.writeHead(503).end(JSON.stringify({ message: 'temporary failure' })); return; }
    if (request.url.startsWith('/rest/v1/')) writes.push({ body: JSON.parse(Buffer.concat(chunks)), prefer: request.headers.prefer });
    response.end('{}');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const queue = createEvidenceQueue(root, { SUPABASE_URL: `http://127.0.0.1:${server.address().port}`, SUPABASE_SERVICE_ROLE_KEY: 'test-server-key' });
    await queue.enqueue({ id: 'cam-02' }, { detected_at: new Date().toISOString(),
      detections: [{ class: 'trash', confidence: .87, x1: 1, y1: 2, x2: 30, y2: 40 }], evidence: Buffer.from('annotated-test-jpeg').toString('base64') });
    // enqueue initiates a flush; wait until the first failure is observable.
    for (let i = 0; i < 100 && queue.state() !== 'retrying'; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(queue.state(), 'retrying');
    const files = await readdir(root);
    const row = JSON.parse(await readFile(join(root, files.find(file => file.endsWith('.json'))), 'utf8'));
    assert.equal(row.camera_id, 'cam-02');
    assert.equal((await queue.localEvents(new Set(['cam-02']))).length, 1);
    assert.deepEqual(await queue.localEvents(new Set(['cam-01'])), []);
    assert.equal(await queue.localSnapshot(row.id, new Set(['cam-01'])), null);
    assert.equal(await queue.localSnapshot('../private', new Set(['cam-02'])), null);
    assert.equal((await queue.localSnapshot(row.id, new Set(['cam-02']))).toString(), 'annotated-test-jpeg');
    offline = false;
    await queue.flush();
    assert.equal(queue.state(), 'ready');
    assert.deepEqual(await readdir(root), []);
    assert.deepEqual(await queue.localEvents(new Set(['cam-02'])), []);
    assert.equal(writes[0].body.id, row.id);
    assert.equal(writes[0].body.snapshot_path, `cam-02/${row.id}.jpg`);
    assert.match(writes[0].prefer, /resolution=ignore-duplicates/);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('local deletion checks camera scope and removes both photo and metadata', async () => {
  const root = join(process.cwd(), '.tmp-cctv-browser-tests', `delete-${randomUUID()}`);
  const queue = createEvidenceQueue(root, {});
  await queue.enqueue({ id: 'cam-01' }, { detected_at: new Date().toISOString(),
    detections: [{ class: 'trash', confidence: .8 }], evidence: Buffer.from('test-photo').toString('base64') });
  const [row] = await queue.localEvents(new Set(['cam-01']));
  assert.equal(await queue.deleteLocal('../private', new Set(['cam-01'])), false);
  assert.equal(await queue.deleteLocal(row.id, new Set(['cam-02'])), false);
  assert.equal((await queue.localEvents(new Set(['cam-01']))).length, 1);
  assert.equal(await queue.deleteLocal(row.id, new Set(['cam-01'])), true);
  assert.deepEqual(await readdir(root), []);
  assert.equal(await queue.localSnapshot(row.id, new Set(['cam-01'])), null);
  assert.equal(await queue.deleteLocal(row.id, new Set(['cam-01'])), false);
});
