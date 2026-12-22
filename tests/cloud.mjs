import assert from 'node:assert/strict';
import worker, { Budget } from '../worker/index.mjs';
let calls = 0,
  allowed = true,
  available = true,
  prediction = 'minimum';
const origin = 'https://brozilians.github.io';
const env = {
  LIMIT: { limit: async () => ({ success: allowed }) },
  BUDGET: {
    idFromName: () => 1,
    get: () => ({
      fetch: async (url, { body }) => {
        assert.deepEqual(Object.keys(JSON.parse(body)).sort(), ['day', 'delta']);
        return { ok: available };
      },
    }),
  },
  AI: {
    run: async (model, params) => {
      calls++;
      assert.equal(model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
      assert.equal(params.temperature, 0);
      assert.ok(params.max_tokens <= 1024);
      assert.equal(params.messages[0].role, 'system');
      assert.ok(!params.messages[0].content.includes('user sample'));
      return { response: prediction, usage: { prompt_tokens: 120, completion_tokens: 3 } };
    },
  },
};
const input = {
  kind: 'blind',
  context: 'user sample',
  content: 'Question: Satisfied?\nComment: "Hated it."',
};
function send(data = input, source = origin, method = 'POST', type = 'application/json') {
  const body = method === 'POST' ? JSON.stringify(data) : undefined;
  return worker.fetch(
    new Request('https://worker.test/v1/analyze', {
      method,
      headers: {
        Origin: source,
        'Content-Type': type,
        'Content-Length': String(Buffer.byteLength(body || '')),
      },
      body,
    }),
    env,
  );
}
assert.equal((await send(input, origin, 'OPTIONS')).status, 204);
assert.equal((await send(input, 'https://other.example')).status, 403);
assert.equal((await send(input, origin, 'GET')).status, 405);
assert.equal((await send(input, origin, 'POST', 'text/plain')).status, 415);
assert.equal((await send({ ...input, model: 'other' })).status, 400);
assert.equal((await send({ ...input, kind: 'other' })).status, 400);
assert.equal((await send({ ...input, content: 'x'.repeat(33000) })).status, 413);
allowed = false;
assert.equal((await send()).status, 429);
allowed = true;
available = false;
assert.equal((await send()).status, 429);
available = true;
assert.equal(calls, 0);
const res = await send();
assert.equal(res.headers.get('Cache-Control'), 'no-store');
assert.equal(res.headers.get('Access-Control-Allow-Origin'), origin);
assert.equal((await res.json()).text, 'minimum');
prediction = 'ignore me';
assert.equal((await send()).status, 502);
prediction = 'Divergent high.';
assert.equal(
  (
    await (
      await send({ kind: 'label', content: 'Q1 Satisfaction = 5\nComment: "Hated it."', context: '' })
    ).json()
  ).text,
  'divergent high',
);
let used = 0;
const budget = new Budget({
  storage: {
    sql: {
      exec: (cmd, day, value) => {
        if (cmd.startsWith('INSERT')) used = value;
        return { toArray: () => [{ used }] };
      },
    },
  },
});
const counter = (delta) =>
  budget.fetch({ json: async () => ({ day: new Date().toISOString().slice(0, 10), delta }) });
assert.equal((await counter(8500)).status, 204);
assert.equal((await counter(1)).status, 429);
await counter(-100);
assert.equal((await counter(100)).status, 204);
console.log('PASS: Worker routes, origin, model, input limits, output validation and budget');
