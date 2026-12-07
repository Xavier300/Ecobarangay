import { createClient } from '@supabase/supabase-js';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile, unlink, rename } from 'node:fs/promises';
import { join } from 'node:path';

export function aiConfig(env = process.env) {
  const number = (key, fallback, min, max, integer = false) => {
    const value = Number(env[key] ?? fallback);
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value)))
      throw new Error(`Invalid ${key}`);
    return value;
  };
  return { threshold: number('AI_CONFIDENCE_THRESHOLD', .4, .01, 1),
    fps: number('AI_INFERENCE_FPS', 1, .05, 10),
    confirmedFrames: number('AI_MIN_CONFIRMED_FRAMES', 3, 1, 100, true),
    cooldown: number('AI_EVENT_COOLDOWN_SECONDS', 60, 0, 86400),
    clearFrames: number('AI_CLEAR_FRAMES', 5, 1, 100, true),
    feedFps: number('CCTV_STREAM_FPS', 8, 1, 30, true) };
}

export function createCctvAccess(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const cache = new Map();
  return async function authorize(header) {
    if (!url || !key) throw new Error('CCTV_CONFIG_MISSING');
    if (!/^Bearer \S+$/.test(header || '')) return null;
    const token = header.slice(7);
    const hash = createHash('sha256').update(token).digest('hex');
    const cached = cache.get(hash);
    if (cached?.until > Date.now()) return cached;
    const client = createClient(url, key, { global: { headers: { Authorization: header } },
      auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return null;
    const { data: cameras, error: scopeError } = await client.from('cctv_cameras').select('id');
    if (scopeError) throw new Error(['PGRST205','42P01'].includes(scopeError.code) ? 'CCTV_SCHEMA_MISSING' : 'CCTV_SCOPE_UNAVAILABLE');
    const access = { ids: new Set(cameras.map(camera => camera.id)), until: Date.now() + 15000 };
    if (cache.size >= 100) cache.clear();
    cache.set(hash, access);
    return access;
  };
}

export function createEvidenceQueue(root, env = process.env) {
  const client = env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  let flushing = false;
  let operations = Promise.resolve();
  const exclusive = fn => {
    const result = operations.then(fn);
    operations = result.catch(() => {});
    return result;
  };
  let state = client ? 'ready' : 'not_configured';
  const ready = mkdir(root, { recursive: true });
  async function enqueue(cam, prediction) {
    await ready;
    const id = randomUUID();
    const row = { id, camera_id: cam.id, class_name: 'trash',
      confidence: Math.max(...prediction.detections.map(box => box.confidence)),
      snapshot_path: `${cam.id}/${id}.jpg`, boxes: prediction.detections,
      detected_at: prediction.detected_at, status: 'new' };
    const image = Buffer.from(prediction.evidence, 'base64');
    if (image.length > 5 * 1024 * 1024) throw new Error('Evidence too large');
    await writeFile(join(root, `${id}.jpg`), image);
    await writeFile(join(root, `${id}.json.tmp`), JSON.stringify(row));
    await rename(join(root, `${id}.json.tmp`), join(root, `${id}.json`));
    void flush();
  }
  async function flush() {
    if (!client || flushing) return;
    flushing = true;
    return exclusive(async () => {
    try {
      await ready;
      let failed = false;
      for (const file of await readdir(root)) {
        if (!/^[a-f0-9-]{36}\.json$/.test(file)) continue;
        try {
          const row = JSON.parse(await readFile(join(root, file), 'utf8'));
          const jpeg = join(root, `${row.id}.jpg`);
          const { error: uploadError } = await client.storage.from('cctv-evidence').upload(
            row.snapshot_path, await readFile(jpeg), { contentType: 'image/jpeg', upsert: true });
          if (uploadError) throw uploadError;
          // Idempotent retries handle a lost response after a successful insert.
          const { error } = await client.from('ai_garbage_detections').upsert(row,
            { onConflict: 'id', ignoreDuplicates: true });
          if (error) throw error;
          await unlink(join(root, file));
          await unlink(jpeg);
        } catch (_) { failed = true; }
      }
      state = failed ? 'retrying' : 'ready';
    } catch (_) { state = 'retrying'; }
    finally { flushing = false; }
    });
  }
  async function localEvents(cameraIds) {
    await ready;
    const rows = [];
    for (const file of await readdir(root)) {
      if (!/^[a-f0-9-]{36}\.json$/.test(file)) continue;
      try {
        const row = JSON.parse(await readFile(join(root, file), 'utf8'));
        if (cameraIds.has(row.camera_id) && file === `${row.id}.json`) rows.push(row);
      } catch (_) { /* An upload may remove the file while history is being read. */ }
    }
    return rows.sort((a, b) => Date.parse(b.detected_at) - Date.parse(a.detected_at)).slice(0, 30);
  }
  async function localSnapshot(id, cameraIds) {
    if (!/^[a-f0-9-]{36}$/.test(id)) return null;
    try {
      const row = JSON.parse(await readFile(join(root, `${id}.json`), 'utf8'));
      if (row.id !== id || !cameraIds.has(row.camera_id)) return null;
      return await readFile(join(root, `${id}.jpg`));
    } catch (_) { return null; }
  }
  async function deleteLocal(id, cameraIds) {
    if (!/^[a-f0-9-]{36}$/.test(id)) return false;
    return exclusive(async () => {
      let row;
      try { row = JSON.parse(await readFile(join(root, `${id}.json`), 'utf8')); }
      catch (_) { return false; }
      if (row.id !== id || !cameraIds.has(row.camera_id)) return false;
      // Clean up any partial cloud upload before removing the retry metadata.
      if (client) {
        const { error } = await client.from('ai_garbage_detections').delete().eq('id', id).eq('camera_id', row.camera_id);
        if (error) throw error;
        const { error: storageError } = await client.storage.from('cctv-evidence').remove([`${row.camera_id}/${id}.jpg`]);
        if (storageError) throw storageError;
      }
      await unlink(join(root, `${id}.jpg`)).catch(error => { if (error.code !== 'ENOENT') throw error; });
      await unlink(join(root, `${id}.json`));
      return true;
    });
  }
  setInterval(() => void flush(), 15000).unref();
  void flush();
  return { enqueue, flush, localEvents, localSnapshot, deleteLocal, state: () => state };
}
