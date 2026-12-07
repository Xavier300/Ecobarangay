(function () {
  const storage = key => {
    try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
  };
  const accountId = () => window.EB?.state?.session?.user?.id || 'unknown';
  const readKey = () => `official_notification_reads_${accountId()}`;
  const readIds = () => new Set(storage(readKey()));
  let initialFeedLoaded = false;
  let knownIds = new Set();
  const knownReportIds = new Set();

  function feed() {
    if (!window.EB?.state?.session) return [];
    const items = [];
    for (const report of storage('eb_reports')) {
      if (!['Pending', 'Under Review'].includes(report.status)) continue;
      items.push({ id: `report:${report.id}:${report.status}`, icon: '🚨',
        title: `Dumping report ${report.status.toLowerCase()}`,
        body: report.location || 'A resident submitted a dumping report.',
        at: new Date(report.when || report.createdAt).getTime(), screen: 'a-reports' });
    }
    for (const form of storage('eb_forms')) {
      if (!['Pending', 'Under Review'].includes(form.status)) continue;
      items.push({ id: `compliance:${form.id}:${form.status}`, icon: '📋',
        title: 'Compliance form awaiting review',
        body: form.address || form.name || 'A resident submitted a compliance form.',
        at: Number(form.createdAt) || Date.now(), screen: 'a-compliance' });
    }
    for (const schedule of storage('eb_schedules')) {
      if (schedule.status !== 'Missed') continue;
      items.push({ id: `schedule:${schedule.id}:missed`, icon: '🚛',
        title: 'Missed collection', body: `${schedule.zone} · ${schedule.day_of_week}`,
        at: new Date(schedule.updated_at || schedule.created_at).getTime(), screen: 'a-schedule' });
    }
    const read = readIds();
    return items.filter(item => Number.isFinite(item.at)).map(item => ({ ...item, unread: !read.has(item.id) }))
      .sort((a, b) => b.at - a.at).slice(0, 100);
  }
  function saveRead(ids) {
    localStorage.setItem(readKey(), JSON.stringify([...ids].slice(-500)));
  }
  function render() {
    const list = document.getElementById('official-notification-list');
    const count = document.getElementById('official-notification-count');
    if (!list || !count) return;
    const items = feed();
    const unread = items.filter(item => item.unread).length;
    count.textContent = unread > 99 ? '99+' : String(unread);
    count.style.display = unread ? '' : 'none';
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('p');
      empty.style.color = '#64736a';
      empty.textContent = 'No reports or forms need attention.';
      list.append(empty);
    }
    for (const item of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.style.cssText = `display:block;width:100%;text-align:left;background:#fff;border:1px solid #e1e9e2;${item.unread ? 'border-left:4px solid #258448;' : ''}border-radius:10px;padding:10px;margin-bottom:8px;cursor:pointer`;
      const title = document.createElement('strong');
      title.textContent = `${item.icon} ${item.title}`;
      const body = document.createElement('span');
      body.style.cssText = 'display:block;font-size:12px;color:#56675b;margin-top:3px';
      body.textContent = item.body;
      const date = document.createElement('small');
      date.style.cssText = 'display:block;color:#78867c;margin-top:4px';
      date.textContent = new Date(item.at).toLocaleString();
      button.append(title, body, date);
      button.addEventListener('click', () => {
        const read = readIds();
        read.add(item.id);
        saveRead(read);
        window.toggleOfficialNotifications(false);
        window.gotoAdmin(item.screen);
        render();
      });
      list.append(button);
    }
  }
  function maybeDesktopNotify(items) {
    const ids = new Set(items.map(item => item.id));
    const reportIds = new Set(items.filter(item => item.id.startsWith('report:')).map(item => item.id.split(':')[1]));
    if (initialFeedLoaded) {
      let settings = {};
      try { settings = JSON.parse(localStorage.getItem('eb_settings') || '{}'); } catch {}
      const newItems = items.filter(item => item.unread && !knownIds.has(item.id));
      if (settings.notif && 'Notification' in window && Notification.permission === 'granted') {
        for (const item of newItems) {
          new Notification(item.title, { body: item.body });
        }
      }
      if (settings.sound && [...reportIds].some(id => !knownReportIds.has(id))) {
        try {
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          if (AudioContext) {
            const audio = new AudioContext();
            const tone = audio.createOscillator();
            const volume = audio.createGain();
            tone.frequency.value = 660;
            volume.gain.value = 0.08;
            tone.connect(volume);
            volume.connect(audio.destination);
            tone.onended = () => { void audio.close(); };
            tone.start();
            tone.stop(audio.currentTime + 0.15);
          }
        } catch (_) { /* Browser audio policy may prevent unattended sounds. */ }
      }
    }
    knownIds = ids;
    for (const id of reportIds) knownReportIds.add(id);
    initialFeedLoaded = true;
  }
  function refresh() {
    const items = feed();
    maybeDesktopNotify(items);
    render();
  }
  window.toggleOfficialNotifications = function (force) {
    const panel = document.getElementById('official-notification-panel');
    const button = document.getElementById('official-notification-button');
    if (!panel || !button) return;
    const open = typeof force === 'boolean' ? force : panel.style.display === 'none';
    panel.style.display = open ? 'block' : 'none';
    button.setAttribute('aria-expanded', String(open));
    if (open) render();
  };
  window.markOfficialNotificationsRead = function () {
    saveRead(new Set([...readIds(), ...feed().map(item => item.id)]));
    render();
  };
  window.notifyZone = async function (id) {
    const zone = ZONES.find(item => String(item.id) === String(id));
    if (!zone) return;
    const message = `Collection for ${zone.name}: ${zone.days.join(', ')} at ${zone.start || 'the scheduled time'}. Please prepare your waste for collection.`;
    try {
      await window.EB.addAnnouncement({ title: `Collection reminder: ${zone.name}`, msg: message,
        type: `Zone:${zone.name}`, waste: zone.waste || [], status: 'Published' });
      alert(`Notification published for residents of ${zone.name}.`);
    } catch (error) {
      alert(error.message || 'Could not send the zone notification.');
    }
  };
  document.addEventListener('eb:data', refresh);
  document.addEventListener('eb:ready', refresh);
  if (window.EB?.state?.ready) refresh();
})();
