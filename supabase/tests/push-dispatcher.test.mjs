import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

const script = ts.transpileModule(
  readFileSync(new URL('../functions/dispatch-push-notifications/index.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
function harness({ status = 'Active', roles = ['resident'], tokens = true, ticket = { status: 'ok', id: 'receipt-1' }, profileError = null } = {}) {
  let handler;
  const writes = [], sends = [];
  const client = {
    async rpc(name) { return { data: name === 'claim_push_jobs' ? [{ id: 1, recipient_id: 'resident-1', attempts: 1, title: 'Update', body: 'Notes', data: { kind: 'report' } }] : 0, error: null }; },
    from(table) {
      const result = {
        data: table === 'profiles' ? { status } : table === 'user_roles' ? roles.map(role => ({ role })) : table === 'push_tokens' && tokens ? [{ id: 'token-1', expo_push_token: 'ExpoPushToken[test]' }] : [],
        error: table === 'profiles' ? profileError : null,
      };
      const query = {
        select() { return query; }, eq() { return query; }, is() { return query; },
        lte() { return query; }, limit() { return query; }, maybeSingle() { return query; },
        update(value) { writes.push({ table, operation: 'update', value }); return query; },
        insert(value) { writes.push({ table, operation: 'insert', value }); return query; },
        delete() { writes.push({ table, operation: 'delete' }); return query; },
        then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
      };
      return query;
    },
  };
  runInNewContext(script, {
    exports: {}, Response,
    require() { return { createClient: () => client }; },
    Deno: { serve(value) { handler = value; }, env: { get(name) { return name === 'PUSH_DISPATCH_SECRET' ? 'fixture-secret' : 'fixture-value'; } } },
    fetch: async (_url, request) => { sends.push(JSON.parse(request.body)); return Response.json({ data: [ticket] }); },
  });
  return {
    writes, sends,
    call: (secret = 'fixture-secret', method = 'POST') => handler(new Request('https://example.test/dispatch', { method, headers: { 'x-push-secret': secret } })),
  };
}
test('dispatcher rejects incorrect secrets and unsupported methods before database writes', async () => {
  const h = harness();
  assert.equal((await h.call('wrong')).status, 401);
  assert.equal((await h.call('fixture-secret', 'GET')).status, 405);
  assert.equal(h.writes.length, 0);
  assert.equal(h.sends.length, 0);
});
test('accounts without a registered phone are skipped, not reported as sent', async () => {
  const h = harness({ tokens: false });
  const result = await (await h.call()).json();
  assert.equal(result.sent, 0);
  assert.equal(result.skipped, 1);
  assert.equal(h.sends.length, 0);
});
test('disabled and changed/ambiguous roles cannot receive queued messages', async () => {
  for (const options of [{ status: 'Disabled' }, { roles: ['official'] }, { roles: ['resident', 'admin'] }]) {
    const h = harness(options);
    assert.equal((await (await h.call()).json()).skipped, 1);
    assert.equal(h.sends.length, 0);
  }
});
test('valid Expo tickets are stored for delivery receipt checks', async () => {
  const h = harness();
  assert.equal((await (await h.call()).json()).sent, 1);
  assert.equal(h.sends[0][0].channelId, 'ecobarangay-updates');
  assert.equal(h.sends[0][0].priority, 'high');
  assert.ok(h.writes.some(write => write.table === 'push_notification_receipts' && write.value.receipt_id === 'receipt-1'));
});
test('rejected or missing Expo tickets are retried instead of marked sent', async () => {
  for (const ticket of [{ status: 'error', message: 'Invalid credentials', details: { error: 'InvalidCredentials' } }, null]) {
    const h = harness({ ticket });
    const result = await (await h.call()).json();
    assert.equal(result.sent, 0);
    assert.equal(result.failed, 1);
    assert.ok(h.writes.some(write => write.value?.status === 'pending'));
  }
});
test('recipient verification failures fail closed and retry', async () => {
  const h = harness({ profileError: { message: 'Read failed' } });
  assert.equal((await (await h.call()).json()).failed, 1);
  assert.equal(h.sends.length, 0);
});
