import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/signin.html', import.meta.url), 'utf8');
const routing = 'function routeByDbRole' + html.split('function routeByDbRole')[1]
  .split('async function handleCompleteProfile')[0];
for (const role of ['resident', 'collector', 'admin', 'official', 'unknown']) {
  let shown;
  const context = {
    window: { EB: { needsInvitedSetup: () => false }, location: { href: '' } },
    showAuthSection: id => { shown = id; },
    showLogin: () => { shown = 'login'; },
  };
  runInNewContext(`${routing}\nrouteByDbRole(${JSON.stringify(role)});`, context);
  if (role === 'resident' || role === 'collector') {
    assert.equal(shown, 'invited-mobile-ready');
    assert.equal(context.window.location.href, '');
  } else if (role === 'admin' || role === 'official') {
    assert.equal(context.window.location.href, `/${role}.html`);
  } else {
    assert.equal(shown, 'login');
    assert.equal(context.window.location.href, '');
  }
}

const db = readFileSync(new URL('../public/db.js', import.meta.url), 'utf8');
const boot = db.split('// ---------- boot ----------')[1].split('boot().catch')[0];
for (const role of ['resident', 'collector', 'official', 'admin', 'disabled', 'unknown', null]) {
  for (const path of ['/signin.html', '/admin.html', '/official.html']) {
    let destination;
    let hydrated = 0;
    const context = {
      location: { pathname: path, search: '', replace: url => { destination = url; } },
      state: { session: role ? { user: { id: 'test' } } : null, role },
      loadSession: async () => {},
      needsInvitedSetup: () => false,
      hydrateAll: async () => { hydrated++; },
      subscribeRealtime() {}, installLiveRefreshFallbacks() {},
      sb: { auth: { onAuthStateChange() {} } },
      document: { dispatchEvent() {} }, Event, URLSearchParams,
    };
    await runInNewContext(`${boot}\nboot()`, context);
    if (path === '/signin.html') {
      assert.equal(destination, undefined);
      assert.equal(hydrated, 0);
    } else if (role === 'resident' || role === 'collector' || role === 'unknown') {
      assert.equal(destination, '/signin.html?mobile=1');
      assert.equal(hydrated, 0);
    } else if (role === 'disabled') {
      assert.equal(destination, '/signin.html?disabled=1');
      assert.equal(hydrated, 0);
    } else if (!role) {
      assert.match(destination, /^\/signin\.html\?portal=/);
      assert.equal(hydrated, 0);
    } else if (role === 'admin' && path === '/official.html') {
      assert.equal(destination, '/admin.html');
    } else if (role === 'official' && path === '/admin.html') {
      assert.equal(destination, '/official.html');
    } else {
      assert.equal(destination, undefined);
      assert.equal(hydrated, role === 'official' ? 1 : 0);
    }
  }
}
for (const role of ['resident', 'collector']) {
  assert.equal(existsSync(new URL(`../public/${role}.html`, import.meta.url)), false);
}
console.log('Web role routing and mobile access guards passed.');
