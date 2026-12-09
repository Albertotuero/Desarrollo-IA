// Capa 3: categorización con Claude (API de Anthropic) directamente desde el navegador.
// Solo se envía concepto, importe y la categoría del banco (si la hay). Nunca IBAN, saldos ni nombres de cuentas.

export const DEFAULT_MODEL = 'claude-haiku-5-5';
export const AI_BATCH = 40;

export interface AiItem {
  id: string;
  description: string;
  amount: number;
  bankCategory?: string | null;
}

export interface AiResult {
  id: string;
  category_name: string;
  merchant: string;
  confidence: number;
}

export type AiErrorKind = 'auth' | 'rate' | 'credit' | 'network' | 'other';

export class AiError extends Error {
  constructor(public kind: AiErrorKind, message: string, public status?: number) {
    super(message);
  }
}

const SYSTEM = `Eres un asistente que categoriza movimientos bancarios de una persona en España.
Para cada movimiento elige UNA categoría de la lista (usa el nombre exacto), un nombre de comercio limpio y corto
(sin códigos, fechas, ciudades ni "COMPRA TARJ.") y tu confianza entre 0 y 1.
Importe negativo = gasto, positivo = ingreso. "Transferencia interna" solo si es claramente entre cuentas propias.
Si no tienes pistas suficientes, usa "Otros" (u "Otros ingresos" si es positivo) con confianza baja.`;

export function buildRequest(items: AiItem[], categoryNames: string[], model = DEFAULT_MODEL) {
  const lines = items.map((it, i) => ({
    id: String(i),
    concepto: it.description,
    importe: it.amount,
    ...(it.bankCategory ? { categoria_banco: it.bankCategory } : {}),
  }));
  return {
    model,
    max_tokens: 4096,
    system: SYSTEM,
    tools: [
      {
        name: 'categorizar',
        description: 'Devuelve la categoría de cada movimiento.',
        input_schema: {
          type: 'object',
          properties: {
            results: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  category_name: { type: 'string', enum: categoryNames },
                  merchant: { type: 'string' },
                  confidence: { type: 'number', minimum: 0, maximum: 1 },
                },
                required: ['id', 'category_name', 'merchant', 'confidence'],
              },
            },
          },
          required: ['results'],
        },
      },
    ],
    tool_choice: { type: 'tool', name: 'categorizar' },
    messages: [{ role: 'user', content: `Categoriza estos movimientos:\n${JSON.stringify(lines)}` }],
  };
}

/** Traduce la respuesta (ids cortos "0".."39") a los ids reales. */
export function parseResponse(json: unknown, items: AiItem[]): AiResult[] {
  const content = (json as { content?: Array<{ type: string; name?: string; input?: { results?: AiResult[] } }> })?.content ?? [];
  const block = content.find((b) => b.type === 'tool_use' && b.name === 'categorizar');
  const results = block?.input?.results ?? [];
  const out: AiResult[] = [];
  for (const r of results) {
    const item = items[Number(r.id)];
    if (!item || typeof r.category_name !== 'string') continue;
    out.push({ id: item.id, category_name: r.category_name, merchant: String(r.merchant ?? ''), confidence: Number(r.confidence) || 0 });
  }
  return out;
}

async function errorFrom(res: Response): Promise<AiError> {
  let msg = '';
  try {
    msg = (await res.json())?.error?.message ?? '';
  } catch {
    /* sin cuerpo */
  }
  if (res.status === 401 || res.status === 403) return new AiError('auth', 'La clave de Claude no es válida. Revísala en Ajustes.', res.status);
  if (res.status === 429 || res.status === 529) return new AiError('rate', 'Claude está saturado ahora mismo. Los dudosos quedan en «Revisar».', res.status);
  if (res.status === 402 || /credit|billing|balance/i.test(msg)) return new AiError('credit', 'Tu cuenta de Anthropic no tiene saldo. Los dudosos quedan en «Revisar».', res.status);
  return new AiError('other', `Claude ha devuelto un error (${res.status}). Los dudosos quedan en «Revisar».`, res.status);
}

export async function categorizeBatchWithClaude(
  items: AiItem[],
  categoryNames: string[],
  apiKey: string,
  opts: { fetchImpl?: typeof fetch; model?: string; signal?: AbortSignal } = {},
): Promise<AiResult[]> {
  const f = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        // Necesario para llamar desde el navegador; la clave es del propio usuario y vive solo en su equipo.
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(buildRequest(items, categoryNames, opts.model)),
      signal: opts.signal,
    });
  } catch {
    throw new AiError('network', 'No se ha podido conectar con Claude. Los dudosos quedan en «Revisar».');
  }
  if (!res.ok) throw await errorFrom(res);
  return parseResponse(await res.json(), items);
}

/** Todos los pendientes en lotes de 40. Si un lote falla, para y devuelve lo conseguido junto con el error. */
export async function categorizeAllWithClaude(
  items: AiItem[],
  categoryNames: string[],
  apiKey: string,
  onBatch: (results: AiResult[], done: number) => void,
  opts: { fetchImpl?: typeof fetch; model?: string; signal?: AbortSignal } = {},
): Promise<{ error: AiError | null }> {
  for (let i = 0; i < items.length; i += AI_BATCH) {
    const batch = items.slice(i, i + AI_BATCH);
    try {
      onBatch(await categorizeBatchWithClaude(batch, categoryNames, apiKey, opts), Math.min(items.length, i + AI_BATCH));
    } catch (e) {
      return { error: e instanceof AiError ? e : new AiError('other', String(e)) };
    }
  }
  return { error: null };
}
