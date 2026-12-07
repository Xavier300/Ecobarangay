/* Existing official CCTV surface: authenticated feed, overlays and scoped history. */
(() => {
  const bridge = 'http://127.0.0.1:8099';
  const streams = new Map();
  let cameras = [];
  let checking = false;
  let historyBusy = false;
  const canView = () => typeof officialCan === 'function' && officialCan('cctv.view');
  const visible = () => canView() && !document.hidden && document.getElementById('a-cctv')?.classList.contains('show');
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  async function request(path, options = {}) {
    if (!canView()) throw new Error('CCTV access required');
    const { data, error } = await window.EB.supabase.auth.getSession();
    if (error || !data.session) throw new Error('Sign in again');
    let result;
    try { result = await fetch(bridge + path, { cache: 'no-store', referrerPolicy: 'unsafe-url',
      signal: AbortSignal.timeout(8000), ...options,
      headers: { ...options.headers, Authorization: `Bearer ${data.session.access_token}` } }); }
    catch (_) { throw new Error('Cannot reach the local CCTV bridge. Run npm run cctv:bridge on this computer.'); }
    if (!result.ok) {
      const detail = await result.json().catch(() => null);
      throw new Error(detail?.message || (result.status === 401 ? 'Your CCTV session could not be authorized. Sign in again.' : 'Camera bridge unavailable. Restart npm run cctv:bridge.'));
    }
    return result;
  }
  function stopStream(key) {
    const stream = streams.get(key);
    if (!stream) return;
    stream.stopped = true;
    clearTimeout(stream.timer);
    if (stream.url) URL.revokeObjectURL(stream.url);
    stream.image.removeAttribute('src');
    stream.overlay?.replaceChildren();
    streams.delete(key);
  }
  function overlayFor(wrapper) {
    wrapper.classList.add('ai-camera-frame');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'ai-boxes');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    wrapper.append(svg);
    return svg;
  }
  function draw(svg, prediction) {
    svg.replaceChildren();
    if (!prediction.width || !prediction.height) return;
    svg.setAttribute('viewBox', `0 0 ${prediction.width} ${prediction.height}`);
    for (const box of prediction.detections) {
      const rect = document.createElementNS(svg.namespaceURI, 'rect');
      for (const [key, value] of Object.entries({ x: box.x1, y: box.y1,
        width: box.x2 - box.x1, height: box.y2 - box.y1, fill: 'none', stroke: '#c5ff52', 'stroke-width': 3 }))
        rect.setAttribute(key, String(value));
      const text = document.createElementNS(svg.namespaceURI, 'text');
      text.setAttribute('x', String(box.x1)); text.setAttribute('y', String(Math.max(22, box.y1 - 6)));
      text.setAttribute('fill', '#c5ff52'); text.setAttribute('font-size', '22');
      text.setAttribute('paint-order', 'stroke'); text.setAttribute('stroke', '#102017'); text.setAttribute('stroke-width', '3');
      text.textContent = `Trash ${Math.round(box.confidence * 100)}%`;
      svg.append(rect, text);
    }
  }
  function startStream(key, camera, image, overlay) {
    stopStream(key);
    const stream = { image, overlay, cameraId: camera.id, stopped: false, url: null, lastPrediction: 0 };
    streams.set(key, stream);
    async function tick() {
      if (stream.stopped) return;
      if (!visible()) { stream.timer = setTimeout(tick, 500); return; }
      try {
        const result = await request(`/frame/${camera.id}`);
        const blob = await result.blob();
        if (stream.stopped || !canView()) return;
        const url = URL.createObjectURL(blob);
        image.src = url;
        if (stream.url) URL.revokeObjectURL(stream.url);
        stream.url = url;
        if (Date.now() - stream.lastPrediction > 500) {
          stream.lastPrediction = Date.now();
          const prediction = await (await request(`/predictions/${camera.id}`)).json();
          if (!stream.stopped) draw(overlay, prediction);
        }
      } catch (_) { overlay.replaceChildren(); image.alt = 'Camera Offline'; }
      if (!stream.stopped) stream.timer = setTimeout(tick, 125);
    }
    void tick();
  }
  window.checkLocalCamera = async function () {
    if (!canView() || checking) return;
    checking = true;
    const status = document.getElementById('cctv-connection');
    const grid = document.getElementById('camera-grid');
    try {
      cameras = await (await request('/cameras')).json();
      if (!canView()) return;
      status.textContent = cameras.length ? `${cameras.filter(c => c.online).length} of ${cameras.length} cameras connected` : 'No cameras assigned to your account';
      const ids = new Set(cameras.map(c => c.id));
      for (const key of streams.keys()) if (key !== 'viewer' && !ids.has(key)) stopStream(key);
      for (const tile of [...grid.children]) if (!ids.has(tile.dataset.camera)) tile.remove();
      if (!cameras.length) grid.replaceChildren(el('p', 'cctv-message', 'An Admin must register and assign a camera before it can be viewed.'));
      else if (!grid.querySelector('[data-camera]')) grid.replaceChildren();
      for (const camera of cameras) {
        let tile = [...grid.children].find(node => node.dataset.camera === camera.id);
        if (!tile) {
          tile = el('div', 'camera-card'); tile.dataset.camera = camera.id;
          const viewer = el('button', 'camera-tile'); viewer.type = 'button';
          viewer.setAttribute('aria-label', `View ${camera.name} larger`);
          const preview = el('div', 'camera-preview');
          const image = el('img'); image.alt = camera.name;
          preview.append(image); const overlay = overlayFor(preview);
          const info = el('div', 'camera-info'); info.append(el('span', '', camera.name), el('span', 'camera-status'));
          viewer.append(preview, info); viewer.addEventListener('click', () => window.openCameraViewer(camera));
          const control = el('label', 'camera-ai-control'); control.append(el('span', '', 'AI Detection'));
          const toggle = el('input'); toggle.type = 'checkbox'; toggle.setAttribute('role', 'switch');
          toggle.setAttribute('aria-label', `${camera.name} AI detection`);
          toggle.addEventListener('change', async () => {
            const enabled = toggle.checked; toggle.disabled = true; toggle.dataset.busy = 'true';
            try {
              await request(`/ai/${camera.id}`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({enabled}) });
              if (!enabled) {
                streams.get(camera.id)?.overlay?.replaceChildren();
                if (streams.get('viewer')?.cameraId === camera.id) streams.get('viewer').overlay?.replaceChildren();
              }
              await checkLocalCamera();
            } catch (error) { toggle.checked = !enabled; alert(error.message); }
            finally { delete toggle.dataset.busy; toggle.disabled = false; }
          });
          control.append(toggle); tile.append(viewer, control);
          grid.append(tile); startStream(camera.id, camera, image, overlay);
        }
        const state = tile.querySelector('.camera-status');
        const toggle = tile.querySelector('[role="switch"]');
        toggle.disabled = toggle.dataset.busy === 'true';
        if (!toggle.disabled) toggle.checked = camera.ai_enabled;
        state.textContent = `${camera.online ? 'LIVE' : 'Camera Offline'} · ${!camera.ai_enabled ? 'AI Inactive' : camera.ai_online && camera.online ? 'AI Active' : 'AI Offline'}`;
        state.classList.toggle('offline', !camera.online);
      }
      document.getElementById('ai-detection-status').textContent = cameras.some(c => c.ai_online)
        ? `AI Detection Active · threshold ${Math.round(cameras[0].confidence_threshold * 100)}% · evidence sync: ${cameras[0].evidence_sync}`
        : cameras.length && cameras.every(c => !c.ai_enabled) ? 'AI Detection Inactive' : 'AI Detection Offline';
    } catch (error) {
      status.textContent = error.message;
      if (!grid.querySelector('.camera-card')) {
        grid.replaceChildren(el('p', 'cctv-message', 'Camera previews are unavailable. Retry the connection to load them.'));
      }
      document.getElementById('ai-detection-status').textContent = 'AI Detection Offline';
      for (const stream of streams.values()) stream.overlay?.replaceChildren();
      grid.querySelectorAll('.camera-status').forEach(state => {
        state.textContent = 'Camera Offline · AI Offline'; state.classList.add('offline');
      });
      grid.querySelectorAll('[role="switch"]').forEach(toggle => { toggle.disabled = true; });
    } finally { checking = false; }
    void loadAiHistory();
  };
  window.openCameraViewer = function (camera) {
    if (!canView()) return;
    const dialog = document.getElementById('cctv-viewer');
    document.getElementById('viewer-title').textContent = camera.name;
    const image = document.getElementById('viewer-image');
    let overlay = image.parentElement.querySelector('.ai-boxes');
    if (!overlay) overlay = overlayFor(image.parentElement);
    if (!dialog.open) dialog.showModal();
    startStream('viewer', camera, image, overlay);
  };
  document.getElementById('cctv-viewer').addEventListener('close', () => stopStream('viewer'));
  document.getElementById('cctv-viewer').addEventListener('click', event => { if (event.target.id === 'cctv-viewer') event.target.close(); });

  const evidenceUrls = [];
  async function loadAiHistory() {
    if (!canView() || historyBusy) return;
    historyBusy = true;
    const container = document.getElementById('ai-detections');
    try {
      const sb = window.EB.supabase;
      const [cloud, local] = await Promise.allSettled([sb.from('ai_garbage_detections')
        .select('id,camera_id,confidence,snapshot_path,detected_at,status,cctv_cameras(name,location)')
        .order('detected_at', { ascending: false }).limit(30),
        request('/ai-events').then(result => result.json())]);
      const cloudData = cloud.status === 'fulfilled' && !cloud.value.error ? cloud.value.data : null;
      const localData = local.status === 'fulfilled' ? local.value : null;
      if (!cloudData && !localData) throw new Error('History unavailable');
      const merged = new Map((localData || []).map(event => [event.id, event]));
      for (const event of cloudData || []) merged.set(event.id, event);
      const data = [...merged.values()].sort((a, b) => Date.parse(b.detected_at) - Date.parse(a.detected_at)).slice(0, 30);
      if (!canView()) return;
      container.replaceChildren();
      evidenceUrls.splice(0).forEach(url => URL.revokeObjectURL(url));
      if (!data.length) container.append(el('p', 'cctv-message', 'No AI garbage detections yet.'));
      for (const event of data) {
        const card = el('article', 'review-card'); const preview = el('img'); preview.alt = 'Trash detection evidence';
        const body = el('div'); const actions = el('div', 'review-actions');
        body.append(el('strong', '', `Potential Garbage Detected · ${event.status === 'new' ? 'Requires Verification' : event.status.replace('_', ' ')}`),
          el('small', '', `${event.cctv_cameras?.name || event.camera_id} · ${event.cctv_cameras?.location || ''} · Confidence ${Math.round(event.confidence * 100)}% · ${new Date(event.detected_at).toLocaleString('en-PH')}`));
        let evidenceUrl;
        try {
          if (event.local) {
            const blob = await (await request(`/ai-events/${event.id}/snapshot.jpg`)).blob();
            evidenceUrl = URL.createObjectURL(blob); evidenceUrls.push(evidenceUrl);
            body.append(el('small', '', 'Saved locally · upload pending'));
          } else {
            const { data: evidence, error: evidenceError } = await sb.storage.from('cctv-evidence').createSignedUrl(event.snapshot_path, 120);
            if (!evidenceError) evidenceUrl = evidence?.signedUrl;
          }
        } catch (_) { /* One missing image must not hide the other detections. */ }
        if (!canView()) { container.replaceChildren(); return; }
        if (evidenceUrl) {
          preview.src = evidenceUrl;
          const link = el('a', 'a-btn blue', 'View Evidence'); link.href = evidenceUrl; link.target = '_blank'; link.rel = 'noopener'; actions.append(link);
        } else body.append(el('small', '', 'Evidence temporarily unavailable'));
        for (const [label, status] of [['Verify', 'verified'], ['Mark as False Detection', 'false_positive'], ['Resolve', 'resolved']]) {
          if (event.local) continue;
          if (event.status === status) continue;
          const button = el('button', 'a-btn', label); button.type = 'button';
          button.addEventListener('click', async () => {
            button.disabled = true;
            try {
              const { data: saved, error: reviewError } = await sb.from('ai_garbage_detections').update({ status })
                .eq('id', event.id).eq('status', event.status).select('id');
              if (reviewError || !saved?.length) throw new Error('Review could not be saved. Refresh and try again.');
              await loadAiHistory();
            } catch (err) { alert(err.message); button.disabled = false; }
          });
          actions.append(button);
        }
        const remove = el('button', 'a-btn red', 'Delete'); remove.type = 'button';
        remove.addEventListener('click', async () => {
          if (!confirm('Delete this captured photo and its detection record? This cannot be undone.')) return;
          remove.disabled = true;
          try {
            if (event.local) {
              await request(`/ai-events/${event.id}`, { method: 'DELETE' });
            } else {
              const { error: photoError } = await sb.storage.from('cctv-evidence').remove([event.snapshot_path]);
              if (photoError) throw new Error('Photo could not be deleted. Check your camera access and try again.');
              const { data: deleted, error: deleteError } = await sb.from('ai_garbage_detections')
                .delete().eq('id', event.id).select('id');
              if (deleteError || !deleted?.length) throw new Error('Detection record could not be deleted. Check your access and retry Delete to finish.');
            }
            await loadAiHistory();
          } catch (error) { alert(error.message); remove.disabled = false; await loadAiHistory(); }
        });
        actions.append(remove);
        body.append(actions);
        if (evidenceUrl) card.append(preview);
        card.append(body); container.append(card);
      }
    } catch (_) {
      container.replaceChildren(el('p', 'cctv-message', 'AI history unavailable. Check the database setup or your camera access.'));
    }
    finally { historyBusy = false; }
  }
  setInterval(() => {
    if (!canView()) {
      for (const key of streams.keys()) stopStream(key);
      document.getElementById('camera-grid').replaceChildren();
      document.getElementById('ai-detections').replaceChildren();
      evidenceUrls.splice(0).forEach(url => URL.revokeObjectURL(url));
      document.getElementById('cctv-viewer').close();
    } else if (visible()) void checkLocalCamera();
  }, 10000);
  if (window.EB?.state?.ready) void checkLocalCamera();
  else document.addEventListener('eb:ready', () => void checkLocalCamera(), { once: true });
})();
