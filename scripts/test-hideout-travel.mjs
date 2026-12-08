// Usage: npm run test:travel
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { TradeClient } = require('../main/src/trade/trade.cjs');

function fakeClient(loggedIn = true) {
  const c = Object.create(TradeClient.prototype);
  c.log = () => {};
  c.hasLogin = async () => loggedIn;
  c.calls = [];
  c.http = async (url, init) => {
    c.calls.push({ url, init });
    return { success: true };
  };
  return c;
}

const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.abc_DEF-123.sig';

{
  const c = fakeClient();
  const r = await c.travelToHideout(TOKEN);
  assert.deepEqual(r, { success: true });
  assert.equal(c.calls.length, 1, 'um pedido por clique');
  const { url, init } = c.calls[0];
  assert.equal(url, 'https://www.pathofexile.com/api/trade2/whisper');
  assert.equal(init.method, 'POST');
  assert.deepEqual(init.body, { token: TOKEN });
  assert.equal(init.requireLogin, true, 'só com login');
  assert.equal(init.maxWaitMs, 0, 'não espera na fila (o código vence rápido)');
  assert.equal(init.gate, 'travel');
}

for (const bad of ['', 'curto', 'tem espaço no meio do token', '<script>alert(1)</script>xxxxxxxx', null, 42]) {
  const c = fakeClient();
  await assert.rejects(() => c.travelToHideout(bad), undefined, `recusa ${String(bad)}`);
  assert.equal(c.calls.length, 0, 'código inválido não vai ao site');
}

{
  const c = fakeClient(false);
  await assert.rejects(() => c.travelToHideout(TOKEN), (err) => err.code === 'login', 'sem login pede para entrar');
  assert.equal(c.calls.length, 0, 'sem login nada vai ao site');
}

console.log('viagem ao hideout: 9 testes OK');
