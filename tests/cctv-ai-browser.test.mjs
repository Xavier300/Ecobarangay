import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const html = await readFile(new URL('../public/official.html', import.meta.url), 'utf8');
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
const themeCss = await readFile(new URL('../public/portal-theme.css', import.meta.url), 'utf8');
const start = html.indexOf('<div class="a-screen" id="a-cctv">');
const end = start + html.slice(start).search(/<!--[^>]*ANNOUNCEMENTS/);
assert.ok(end > start, 'CCTV fixture ends before announcements and page scripts');
const cctv = html.slice(start, end);
const script = await readFile(new URL('../public/official-cctv.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
try {
  for (const width of [1200, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.setContent(`<style>${css}\n${themeCss}</style>${cctv}`);
    await page.evaluate(() => {
      document.getElementById('a-cctv').classList.add('show');
      window.allowed = true; window.offline = false; window.calls = []; window.aiEnabled = true;
      window.officialCan = () => window.allowed;
      const event = { id: 'event-1', camera_id: 'cam-01', confidence: .87,
        snapshot_path: 'cam-01/event-1.jpg', detected_at: new Date().toISOString(), status: 'new',
        cctv_cameras: { name: 'Hall', location: 'Hall entrance' } };
      const image = '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><rect width="960" height="540" fill="darkgreen"/></svg>';
      window.EB = { state: { ready: true }, supabase: {
        auth: { getSession: async () => ({ data: { session: { access_token: 'test-token' } } }) },
        from: () => ({ select: () => ({ order: () => ({ limit: async () => {
          return window.cloudOffline ? { error: { message: 'offline' } } : { data: window.eventDeleted ? [] : [{ ...event }] };
        } }) }),
          delete: () => ({ eq: () => ({ select: async () => {
            window.eventDeleted = true; return { data: [{ id: event.id }] };
          } }) }),
          update: ({ status }) => ({ eq: () => ({ eq: () => ({ select: async () => {
            event.status = status; return { data: [{ id: event.id }] };
          } }) }) }) }),
        storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'data:image/svg+xml,' + encodeURIComponent(image) } }),
          remove: async () => { window.cloudPhotoRemoved = true; return { data: [{}] }; } }) }
      } };
      window.fetch = async (url, options) => {
        window.calls.push({ url, authorization: options.headers.Authorization });
        if (window.offline) throw new Error('offline');
        let data;
        if (url.endsWith('/cameras')) data = [{ id: 'cam-01', name: 'Hall', online: true,
          ai_online: window.aiEnabled, ai_enabled: window.aiEnabled, confidence_threshold: .4, evidence_sync: 'ready' }];
        else if (url.includes('/ai/cam-01')) {
          if (window.toggleFail) return new Response(JSON.stringify({message:'Toggle unavailable'}), {status:503});
          window.aiEnabled = JSON.parse(options.body).enabled; data = {enabled:window.aiEnabled};
        }
        else if (url.includes('/predictions/')) data = { width: 960, height: 540, detections: window.aiEnabled ? [
          { x1: 100, y1: 120, x2: 300, y2: 320, confidence: .87, class: 'trash' }] : [] };
        else if (options.method === 'DELETE') { window.pendingPhoto = false; return new Response(null, { status: 204 }); }
        else if (url.endsWith('/ai-events')) data = window.pendingPhoto ? [{ ...event, id: 'pending-1', local: true, status: 'new' }] : [];
        else if (url.includes('/frame/') || url.endsWith('/snapshot.jpg')) return new Response(image, { headers: { 'Content-Type': 'image/svg+xml' } });
        else data = [];
        return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
      };
    });
    await page.addScriptTag({ content: script });
    await page.waitForSelector('.camera-preview .ai-boxes rect');
    assert.match(await page.locator('#ai-detection-status').textContent(), /AI Detection Active/);
    assert.equal(await page.locator('.camera-preview .ai-boxes text').textContent(), 'Trash 87%');
    const toggle = page.getByRole('switch', {name:'Hall AI detection'});
    assert.equal(await toggle.isChecked(), true);
    await toggle.uncheck();
    await page.waitForFunction(() => document.getElementById('ai-detection-status').textContent.includes('Inactive'));
    assert.equal(await page.locator('.camera-preview .ai-boxes rect').count(), 0);
    const previousFrame = await page.locator('.camera-preview img').getAttribute('src');
    await page.waitForFunction(previous => document.querySelector('.camera-preview img').src !== previous, previousFrame);
    assert.equal(await page.locator('#cctv-viewer').evaluate(dialog => dialog.open), false);
    await toggle.check();
    await page.waitForSelector('.camera-preview .ai-boxes rect');
    await page.evaluate(() => { window.toggleFail = true; });
    page.once('dialog', dialog => dialog.accept());
    await toggle.click();
    await page.waitForFunction(() => document.querySelector('[role="switch"]').checked);
    await page.evaluate(() => { window.toggleFail = false; });
    await page.waitForSelector('#ai-detections .review-card');
    const geometry = await page.locator('.camera-preview').evaluate(node => {
      const image = node.querySelector('img').getBoundingClientRect();
      const svg = node.querySelector('svg').getBoundingClientRect();
      return { image: { x: image.x, y: image.y, width: image.width, height: image.height },
        svg: { x: svg.x, y: svg.y, width: svg.width, height: svg.height }, overflow: document.documentElement.scrollWidth > innerWidth };
    });
    assert.deepEqual(geometry.image, geometry.svg);
    assert.equal(geometry.overflow, false);
    for (const theme of ['light', 'dark']) {
      const layout = await page.evaluate(theme => {
        document.documentElement.dataset.theme = theme;
        const [feeds, detections] = document.querySelectorAll('.cctv-panel');
        const camera = document.querySelector('.camera-card');
        const panel = feeds.getBoundingClientRect();
        const review = detections.getBoundingClientRect();
        return {
          sideBySide: review.left >= panel.right && Math.abs(review.top - panel.top) < 1,
          stacked: review.top >= panel.bottom,
          background: getComputedStyle(camera).backgroundColor,
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      }, theme);
      assert.equal(width >= 1150 ? layout.sideBySide : layout.stacked, true);
      assert.equal(layout.overflow, false);
      assert.equal(layout.background, theme === 'dark' ? 'rgb(25, 42, 33)' : 'rgb(255, 255, 255)');
    }
    await page.locator('.camera-tile').click();
    await page.waitForSelector('#cctv-viewer .ai-boxes rect');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Verify', exact: true }).click();
    await page.waitForFunction(() => document.getElementById('ai-detections').textContent.includes('verified'));
    page.once('dialog', dialog => dialog.dismiss());
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    assert.equal(await page.locator('#ai-detections .review-card').count(), 1);
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.waitForFunction(() => document.getElementById('ai-detections').textContent.includes('No AI garbage'));
    assert.equal(await page.evaluate(() => window.cloudPhotoRemoved && window.eventDeleted), true);
    assert.ok((await page.evaluate(() => window.calls)).every(call => call.authorization === 'Bearer test-token'));
    await page.evaluate(async () => { window.pendingPhoto = true; window.cloudOffline = true; await checkLocalCamera(); });
    await page.waitForFunction(() => document.getElementById('ai-detections').textContent.includes('Saved locally'));
    const pendingImage = page.locator('#ai-detections .review-card img');
    await page.waitForFunction(() => document.querySelector('#ai-detections .review-card img')?.naturalWidth > 0);
    assert.match(await pendingImage.getAttribute('src'), /^blob:/);
    assert.match(await page.locator('#ai-detections a').getAttribute('href'), /^blob:/);
    assert.equal(await page.locator('#ai-detections .review-card').count(), 1);
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.waitForFunction(() => document.getElementById('ai-detections').textContent.includes('No AI garbage'));
    await page.evaluate(async () => { window.offline = true; await checkLocalCamera(); });
    assert.match(await page.locator('#ai-detection-status').textContent(), /Offline/);
    assert.equal(await page.locator('.ai-boxes rect').count(), 0);
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: feed/overlay, history/review, local capture during cloud failure, authenticated requests and offline handling`);
    await page.close();
  }
} finally { await browser.close(); }
