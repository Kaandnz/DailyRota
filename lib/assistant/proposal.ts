import {
  categories,
  kinds,
  type Context,
  type Kind,
  type Operation,
  type Plan,
  type State,
} from '../core/types';
import { spendingCategory } from '../core/categorize';
import { applyOperations } from '../core/engine';
import { itemKeys } from '../core/validation';

// Modellerin aynı şeye verdiği başka adlar (Gemini "dueDate" yazıyor).
const synonyms: Record<string, string> = {
  dueDate: 'date',
  due_date: 'date',
  deadline: 'date',
  startDate: 'date',
  dueTime: 'time',
  startTime: 'time',
  name: 'title',
  description: 'notes',
  note: 'notes',
  details: 'notes',
  installments: 'installmentCount',
  installment_count: 'installmentCount',
  recurrence: 'repeat',
  frequency: 'repeat',
  warrantyEnd: 'endDate',
};
// Uygulamanın kendi tuttuğu alanlar; model yazamaz.
const internal = new Set([
  'id',
  'createdAt',
  'referenceId',
  'paidDates',
  'paidCount',
  'anchorDay',
]);
const allowed = ['create', 'update', 'delete', 'complete', 'pay', 'contribute'];

function repairFields(
  raw: Record<string, unknown>,
  state: State,
  creating: boolean,
): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    const name = itemKeys.has(key) ? key : synonyms[key];
    if (!name || internal.has(name) || (name in fields && key !== name))
      continue;
    // Yeni kayıtta boş alan "yok" demektir; güncellemede alanı siler.
    if (value === undefined || (value === null && creating)) continue;
    fields[name] = value;
  }
  if (typeof fields.time === 'string') fields.time = fields.time.slice(0, 5);
  if (fields.priority === 'medium') fields.priority = 'normal';
  if (fields.repeat === '' || fields.repeat === false) fields.repeat = 'none';
  if (
    typeof fields.category === 'string' &&
    ['expense', 'budget'].includes(String(fields.kind)) &&
    !categories.includes(fields.category) &&
    !state.items.some((i) => i.category === fields.category)
  )
    fields.category =
      spendingCategory(`${String(fields.title)} ${fields.category}`) || 'Diğer';
  return fields;
}
function repair(raw: unknown, state: State): Operation {
  const operation = raw as { type?: string; item?: unknown; changes?: unknown };
  if (!operation || !allowed.includes(String(operation.type)))
    throw new Error('Model desteklenmeyen bir işlem önerdi.');
  if (operation.type === 'create') {
    const item = repairFields(
      { ...(operation.item as Record<string, unknown>) },
      state,
      true,
    );
    if (!kinds.includes(item.kind as Kind))
      throw new Error('Model bilinmeyen bir kayıt türü önerdi.');
    return { type: 'create', item } as Operation;
  }
  if (operation.type === 'update')
    return {
      ...operation,
      changes: repairFields(
        { ...(operation.changes as Record<string, unknown>) },
        state,
        false,
      ),
    } as Operation;
  return operation as Operation;
}

/**
 * Model yanıtını denetler: biçimi düzeltir, işlemleri kayıtların kopyası
 * üzerinde uygulayıp doğrular, bağlamı sınırlar. Burada hiçbir şey kaydedilmez.
 */
export function acceptProposal(
  raw: unknown,
  state: State,
  context: Context,
  invalid = 'Model yanıtının biçimi geçersiz.',
): Plan {
  const plan = raw as Partial<Plan> | null;
  if (
    !plan ||
    typeof plan.reply !== 'string' ||
    !Array.isArray(plan.operations) ||
    plan.operations.length > 100
  )
    throw new Error(invalid);
  const operations = plan.operations.map((o) => repair(o, state));
  if (operations.length)
    applyOperations(
      state,
      operations,
      'assistant',
      'Model önerisi doğrulaması',
    );
  const proposed =
    plan.context && typeof plan.context === 'object' ? plan.context : context;
  const safe: Context = {};
  for (const key of ['lastId', 'lastProduct', 'topic'] as const)
    if (typeof proposed[key] === 'string')
      safe[key] = proposed[key].slice(0, 200);
  return {
    reply: plan.reply.slice(0, 10000),
    operations,
    context: safe,
    recognized: plan.recognized !== false,
    draftDetails: plan.draftDetails || undefined,
  };
}
