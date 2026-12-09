import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, categorizeAllWithClaude, type AiItem } from '../src/lib/ai';

const items: AiItem[] = Array.from({ length: 45 }, (_, i) => ({ id: `tx-${i}`, description: `CONCEPTO ${i}`, amount: -10 - i }));
const names = ['Supermercado', 'Otros'];

test('la petición solo lleva concepto, importe y categoría del banco', () => {
  const req = buildRequest([{ id: 'secreto-uuid', description: 'Pago en LIDL', amount: -12.3, bankCategory: 'Alimentación' }], names);
  const body = JSON.stringify(req);
  assert.ok(!body.includes('secreto-uuid'), 'no envía ids internos');
  assert.ok(body.includes('Pago en LIDL') && body.includes('-12.3') && body.includes('Alimentación'));
  assert.deepEqual(req.tools[0].input_schema.properties.results.items.properties.category_name.enum, names);
  assert.equal(req.tool_choice.name, 'categorizar');
});

test('lotes de 40 y traducción de ids', async () => {
  const calls: unknown[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push(body);
    const lines = JSON.parse(body.messages[0].content.split('\n')[1]);
    const results = lines.map((l: { id: string }) => ({ id: l.id, category_name: 'Supermercado', merchant: 'Lidl', confidence: 0.9 }));
    return new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'categorizar', input: { results } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const got: string[] = [];
  const { error } = await categorizeAllWithClaude(items, names, 'k', (r) => got.push(...r.map((x) => x.id)), { fetchImpl });
  assert.equal(error, null);
  assert.equal(calls.length, 2);
  assert.equal(got.length, 45);
  assert.equal(got[44], 'tx-44');
});

test('errores 401 y 429 se convierten en mensajes claros sin romper', async () => {
  for (const [status, kind] of [[401, 'auth'], [429, 'rate'], [500, 'other']] as const) {
    const fetchImpl = (async () => new Response(JSON.stringify({ error: { message: 'x' } }), { status })) as unknown as typeof fetch;
    const { error } = await categorizeAllWithClaude(items, names, 'k', () => {}, { fetchImpl });
    assert.equal(error?.kind, kind);
  }
  const offline = (async () => {
    throw new TypeError('Failed to fetch');
  }) as unknown as typeof fetch;
  const { error } = await categorizeAllWithClaude(items, names, 'k', () => {}, { fetchImpl: offline });
  assert.equal(error?.kind, 'network');
});
