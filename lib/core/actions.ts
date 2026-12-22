import { emptyState, type State, type Operation } from './types';
import { applyOperations, undo, needsConfirmation } from './engine';
import { validateImport } from './validation';
import { demoState } from './demo';
export interface ActionRequest {
  version: number;
  type?: 'undo' | 'demo' | 'import' | 'reset';
  operations?: Operation[];
  state?: unknown;
  confirmed?: boolean;
  source?: 'manual' | 'assistant';
  summary?: string;
  /** Yalnızca bu işlem hâlâ en sondaysa geri al. */
  activityId?: string;
}
export class ActionError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function performAction(state: State, input: ActionRequest): State {
  if (!input || input.version !== state.version)
    throw new ActionError(
      409,
      'Veriler başka bir sekmede değişti. Güncel listeyi kontrol edip tekrar dene.',
    );
  if (input.type === 'undo') return undo(state, input.activityId);
  if (input.type === 'demo') {
    if (state.items.length)
      throw new ActionError(
        400,
        'Örnek veriler yalnızca boş bir alana yüklenebilir.',
      );
    return { ...demoState(), version: state.version + 1 };
  }
  if (input.type === 'import') {
    if (input.confirmed !== true)
      throw new ActionError(422, 'Yedek yüklemeden önce onay gerekli.');
    validateImport(input.state);
    return {
      ...emptyState(),
      items: input.state.items,
      settings: input.state.settings,
      version: state.version + 1,
      demo: false,
    };
  }
  if (input.type === 'reset') {
    if (input.confirmed !== true)
      throw new ActionError(422, 'Tüm kayıtları silmeden önce onay gerekli.');
    return { ...emptyState(), version: state.version + 1 };
  }
  if (input.type !== undefined)
    throw new ActionError(400, 'Desteklenmeyen işlem.');
  if (!Array.isArray(input.operations))
    throw new ActionError(400, 'İşlemler eksik.');
  if (needsConfirmation(input.operations, state) && input.confirmed !== true)
    throw new ActionError(
      422,
      'Bu işlem uygulanmadan önce önizleme onayı gerekli.',
    );
  return applyOperations(
    state,
    input.operations,
    input.source === 'assistant' ? 'assistant' : 'manual',
    typeof input.summary === 'string' ? input.summary : 'Kayıt güncellendi.',
  );
}
