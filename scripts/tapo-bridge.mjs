import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { isAllowedOfficialRequest } from './cctv-request-guard.mjs';
import { aiConfig, createCctvAccess, createEvidenceQueue } from './cctv-ai.mjs';

const config = aiConfig();
const pythonBin = process.env.PYTHON_BIN || (existsSync(join(process.cwd(), 'ai', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'))
  ? join(process.cwd(), 'ai', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python') : 'python');
const authorize = createCctvAccess();
const evidenceQueue = createEvidenceQueue(join(process.cwd(), 'cctv-ai-queue.local'));
const aiSettingsPath = process.env.CCTV_AI_SETTINGS_PATH || join(process.cwd(), 'cctv-ai-settings.local');
let aiSettings = {};
try { if (existsSync(aiSettingsPath)) aiSettings = JSON.parse(readFileSync(aiSettingsPath, 'utf8')); }
catch (_) { console.error('AI toggle settings unavailable; using configured defaults.'); }
if (!aiSettings || typeof aiSettings !== 'object' || Array.isArray(aiSettings)) aiSettings = {};

const cameras = Array.from({ length: 6 }, (_, index) => {
  const number = index + 1;
  const source = process.env[`CCTV_VIDEO_FILE_${number}`] || process.env[`CCTV_WEBCAM_${number}`] || process.env[index === 0 ? 'TAPO_RTSP_URL' : `TAPO_RTSP_URL_${number}`];
  return source ? {
    id: `cam-${String(number).padStart(2, '0')}`,
    name: process.env[`CCTV_CAMERA_NAME_${number}`] || `Camera ${number}`,
    source, clients: new Set(), latestFrame: null, pending: Buffer.alloc(0), online: false,
    sourceType: process.env[`CCTV_VIDEO_FILE_${number}`] ? 'video' : process.env[`CCTV_WEBCAM_${number}`] ? 'webcam' : 'rtsp',
    ai: null, aiOnline: false, aiBusy: false, prediction: null, lastAiFrame: 0, lastFrameAt: 0,
    aiEnabled: typeof aiSettings[`cam-${String(number).padStart(2, '0')}`] === 'boolean'
      ? aiSettings[`cam-${String(number).padStart(2, '0')}`] : process.env.AI_ENABLED !== 'false',
    aiRetry: null,
  } : null;
}).filter(Boolean);
if (!cameras.length) {
  console.error('Set TAPO_RTSP_URL in .env.cctv.local before starting the camera bridge.');
  process.exit(1);
}

const port = Number(process.env.CCTV_BRIDGE_PORT || 8099);
const allowedOrigins = new Set((process.env.CCTV_ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map(value => value.trim()).filter(Boolean));
function startAi(cam) {
  if (!cam.aiEnabled || cam.ai) return;
  clearTimeout(cam.aiRetry); cam.aiRetry = null;
  const worker = spawn(pythonBin,
    [join(process.cwd(), 'ai', 'garbage_detector.py'), cam.id],
    { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env,
      AI_CONFIDENCE_THRESHOLD: String(config.threshold), AI_MIN_CONFIRMED_FRAMES: String(config.confirmedFrames),
      AI_EVENT_COOLDOWN_SECONDS: String(config.cooldown), AI_CLEAR_FRAMES: String(config.clearFrames) } });
  cam.ai = worker;
  worker.on('error', () => { if (cam.ai === worker) cam.aiOnline = false; });
  worker.stdin.on('error', () => { if (cam.ai === worker) { cam.aiOnline = false; cam.aiBusy = false; } });
  worker.stderr.on('data', () => {}); // Model diagnostics never expose backend configuration.
  createInterface({ input: worker.stdout }).on('line', line => {
    if (cam.ai !== worker || !cam.aiEnabled) return;
    try {
      const value = JSON.parse(line);
      if (value.type === 'ready') { cam.aiOnline = true; console.log(`${cam.id}: AI Detection Active`); return; }
      cam.aiBusy = false;
      if (value.type !== 'prediction') { cam.aiOnline = false; cam.prediction = null; return; }
      cam.aiOnline = true;
      const { evidence, ...prediction } = value;
      cam.prediction = prediction;
      if (evidence && prediction.detections.length) void evidenceQueue.enqueue(cam, value)
        .catch(() => console.error('AI evidence could not be queued. Check local disk capacity.'));
    } catch (_) { cam.aiBusy = false; cam.aiOnline = false; }
  });
  const watchdog = setInterval(() => {
    if (cam.aiBusy && Date.now() - cam.lastAiFrame > 30000) worker.kill();
  }, 5000);
  worker.on('close', () => {
    clearInterval(watchdog);
    if (cam.ai !== worker) return;
    cam.aiOnline = false; cam.aiBusy = false; cam.prediction = null;
    console.error(`${cam.id}: AI worker offline. Check the Python environment, model path and device configuration.`);
    cam.ai = null;
    if (cam.aiEnabled) cam.aiRetry = setTimeout(() => startAi(cam), 10000);
  });
}

function setAiEnabled(cam, enabled) {
  const next = { ...aiSettings, [cam.id]: enabled };
  writeFileSync(`${aiSettingsPath}.tmp.local`, JSON.stringify(next));
  renameSync(`${aiSettingsPath}.tmp.local`, aiSettingsPath);
  aiSettings = next;
  cam.aiEnabled = enabled;
  if (enabled) startAi(cam);
  else {
    clearTimeout(cam.aiRetry); cam.aiRetry = null;
    const worker = cam.ai; cam.ai = null;
    cam.aiOnline = false; cam.aiBusy = false; cam.prediction = null;
    worker?.kill();
  }
}

function startCamera(cam) {
  const camera = spawn('ffmpeg', [
    '-hide_banner', '-loglevel', 'error',
    ...(cam.sourceType === 'rtsp' ? ['-rtsp_transport', 'tcp'] :
      cam.sourceType === 'webcam' ? ['-f', process.platform === 'win32' ? 'dshow' : 'v4l2'] : ['-re', '-stream_loop', '-1']),
    '-i', cam.source, '-an', '-vf', `fps=${config.feedFps},scale=960:-2`,
    '-q:v', '5', '-f', 'mjpeg', 'pipe:1',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  camera.stdout.on('data', chunk => {
    cam.pending = Buffer.concat([cam.pending, chunk]);
    while (true) {
      const start = cam.pending.indexOf(Buffer.from([0xff, 0xd8]));
      if (start < 0) { cam.pending = Buffer.alloc(0); break; }
      const end = cam.pending.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
      if (end < 0) { cam.pending = cam.pending.subarray(start); break; }
      cam.latestFrame = cam.pending.subarray(start, end + 2);
      cam.pending = cam.pending.subarray(end + 2);
      if (!cam.online) console.log(`${cam.id}: camera connected`);
      cam.online = true;
      const now = Date.now();
      cam.lastFrameAt = now;
      if (cam.aiEnabled && cam.ai && !cam.aiBusy && cam.ai.stdin.writable && now - cam.lastAiFrame >= 1000 / config.fps) {
        cam.aiBusy = true; cam.lastAiFrame = now;
        const size = Buffer.alloc(4); size.writeUInt32BE(cam.latestFrame.length);
        cam.ai.stdin.write(Buffer.concat([size, cam.latestFrame]));
      }
      const header = `--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${cam.latestFrame.length}\r\n\r\n`;
      for (const client of cam.clients) {
        if (client.writableLength > 1_000_000) continue;
        client.write(header);
        client.write(cam.latestFrame);
        client.write('\r\n');
      }
    }
    if (cam.pending.length > 8_000_000) cam.pending = Buffer.alloc(0);
  });
  camera.stderr.on('data', () => console.error(`${cam.id}: camera input unavailable. Check the private source configuration.`));
  camera.on('error', error => console.error(`Could not start FFmpeg for ${cam.name}: ${error.message}`));
  camera.on('close', () => {
    cam.online = false;
    console.error(`${cam.name} stream stopped. Retrying in 5 seconds.`);
    setTimeout(() => startCamera(cam), 5000);
  });
}

createServer(async (request, response) => {
  const referer = request.headers.referer || '';
  const origin = request.headers.origin || '';
  // Browser requests must originate from the local official page. This is a local
  // cross-site request guard; the bridge is never a public authentication service.
  if (!isAllowedOfficialRequest({ origin, referer }, allowedOrigins)) {
    response.writeHead(403, {'Content-Type':'application/json'}).end(JSON.stringify({message:'This portal origin is not in CCTV_ALLOWED_ORIGINS.'})); return;
  }
  if (origin) response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  response.setHeader('Cache-Control', 'no-store');
  if (request.method === 'OPTIONS') { response.writeHead(204).end(); return; }
  let access;
  try { access = await authorize(request.headers.authorization); } catch (error) {
    const messages = {
      CCTV_CONFIG_MISSING: 'Bridge Supabase configuration is missing. Restart using npm run cctv:bridge.',
      CCTV_SCHEMA_MISSING: 'CCTV database setup is missing. Apply the AI garbage detection migration.',
      CCTV_SCOPE_UNAVAILABLE: 'Camera access could not be checked. Supabase may be unavailable.',
    };
    response.writeHead(503, {'Content-Type':'application/json'}).end(JSON.stringify({message:messages[error.message] || 'Camera authorization service unavailable.'})); return;
  }
  if (!access) { response.writeHead(401).end(); return; }
  const scoped = cameras.filter(cam => access.ids.has(cam.id));
  if (/^\/ai\/cam-0[1-6]$/.test(request.url || '') && request.method === 'POST') {
    const cam = scoped.find(cam => cam.id === request.url.split('/')[2]);
    if (!cam) { response.writeHead(404).end(); return; }
    let body = '';
    request.on('data', chunk => { body += chunk; if (body.length > 128) request.destroy(); });
    request.on('end', () => {
      let enabled;
      try { enabled = JSON.parse(body).enabled; } catch (_) { response.writeHead(400).end(); return; }
      if (typeof enabled !== 'boolean') { response.writeHead(400).end(); return; }
      try { setAiEnabled(cam, enabled); }
      catch (_) {
        response.writeHead(503, {'Content-Type':'application/json'}).end(JSON.stringify({message:'AI toggle could not be saved. Check bridge storage access.'})); return;
      }
      response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify({enabled:cam.aiEnabled}));
    });
  } else if (/^\/ai-events\/[a-f0-9-]{36}$/.test(request.url || '') && request.method === 'DELETE') {
    try {
      const removed = await evidenceQueue.deleteLocal(request.url.split('/')[2], access.ids);
      if (!removed) {
        response.writeHead(409, {'Content-Type':'application/json'}).end(JSON.stringify({message:'Capture unavailable or already uploaded. Refresh the history and try again.'})); return;
      }
      response.writeHead(204).end();
    } catch (_) {
      response.writeHead(503, {'Content-Type':'application/json'}).end(JSON.stringify({message:'Photo could not be fully deleted. Try again when storage is available.'}));
    }
  } else if (request.url === '/ai-events' && request.method === 'GET') {
    try {
      const rows = await evidenceQueue.localEvents(access.ids);
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify(rows.map(row => ({ ...row, local: true,
        cctv_cameras: { name: scoped.find(cam => cam.id === row.camera_id)?.name || row.camera_id, location: '' } }))));
    } catch (_) { response.writeHead(503).end(); }
  } else if (/^\/ai-events\/[a-f0-9-]{36}\/snapshot.jpg$/.test(request.url || '') && request.method === 'GET') {
    const image = await evidenceQueue.localSnapshot(request.url.split('/')[2], access.ids);
    if (!image) { response.writeHead(404).end(); return; }
    response.setHeader('Content-Type', 'image/jpeg'); response.end(image);
  } else if (request.url === '/status') {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ online: scoped.some(cam => cam.online), ai_online: scoped.some(cam => cam.aiOnline) }));
  } else if (request.url === '/cameras' && request.method === 'GET') {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(scoped.map(cam => ({ id: cam.id, name: cam.name,
      online: cam.online && Date.now() - cam.lastFrameAt < 10000,
      ai_online: cam.aiOnline && (!cam.aiBusy || Date.now() - cam.lastAiFrame < 30000),
      ai_enabled: cam.aiEnabled, evidence_sync: evidenceQueue.state(), confidence_threshold: config.threshold }))));
  } else if (/^\/(frame|predictions)\/cam-0[1-6]$/.test(request.url || '') && request.method === 'GET') {
    const cam = scoped.find(cam => cam.id === request.url.split('/')[2]);
    if (!cam) { response.writeHead(404).end(); return; }
    if (request.url.startsWith('/frame/')) {
      if (!cam.online || !cam.latestFrame || Date.now() - cam.lastFrameAt > 10000) { response.writeHead(503).end(); return; }
      response.setHeader('Content-Type', 'image/jpeg'); response.end(cam.latestFrame);
    } else {
      const fresh = cam.aiOnline && cam.online && cam.prediction && Date.now() - Date.parse(cam.prediction.detected_at) < 5000;
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify(fresh ? cam.prediction : { detections: [] }));
    }
  } else if (request.url === '/stream' || /^\/stream\/cam-0[1-6]$/.test(request.url || '')) {
    const cam = request.url === '/stream' ? scoped[0] : scoped.find(item => item.id === request.url.split('/')[2]);
    if (!cam) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=frame' });
    if (cam.latestFrame) {
      response.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${cam.latestFrame.length}\r\n\r\n`);
      response.write(cam.latestFrame);
      response.write('\r\n');
    }
    cam.clients.add(response);
    // Bound authorization lifetime for long-lived streams.
    const expiry = setTimeout(() => response.end(), 15000);
    request.on('close', () => { clearTimeout(expiry); cam.clients.delete(response); });
  } else response.writeHead(404).end();
}).listen(port, '127.0.0.1', () => {
  console.log(`Local camera bridge ready at http://127.0.0.1:${port}`);
  for (const cam of cameras) { startAi(cam); startCamera(cam); }
});
