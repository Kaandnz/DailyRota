import {
  identity,
  readState,
  saveState,
  json,
  failure,
  body,
  ApiError,
} from '@/db';
import { applyOperations, undo, needsConfirmation } from '@/lib/core/engine';
import { validateImport } from '@/lib/core/validation';
import { emptyState } from '@/lib/core/types';
import { demoState } from '@/lib/core/demo';
export async function POST(request: Request) {
  try {
    const user = await identity();
    const input = await body(request);
    const state = await readState(user.userId);
    if (input.version !== state.version)
      throw new ApiError(
        409,
        'Veriler değişti. Güncel liste yüklendikten sonra tekrar dene.',
      );
    let next;
    if (input.type === 'undo') next = undo(state);
    else if (input.type === 'demo') {
      if (state.items.length)
        throw new ApiError(
          400,
          'Örnek veriler yalnızca boş bir alana yüklenebilir.',
        );
      next = demoState();
      next.version = state.version + 1;
    } else if (input.type === 'import') {
      if (input.confirmed !== true)
        throw new ApiError(400, 'Yedek yüklemeden önce onay gerekli.');
      validateImport(input.state);
      next = {
        ...emptyState(),
        items: input.state.items,
        settings: input.state.settings,
        version: state.version + 1,
        demo: false,
      };
    } else if (input.type === 'reset') {
      if (input.confirmed !== true)
        throw new ApiError(400, 'Tüm kayıtları silmeden önce onay gerekli.');
      next = { ...emptyState(), version: state.version + 1 };
    } else {
      if (!Array.isArray(input.operations))
        throw new ApiError(400, 'İşlemler eksik.');
      if (needsConfirmation(input.operations) && input.confirmed !== true)
        return json({ requiresConfirmation: true }, 422);
      next = applyOperations(
        state,
        input.operations,
        input.source === 'assistant' ? 'assistant' : 'manual',
        typeof input.summary === 'string' ? input.summary : 'Kayıt güncellendi',
      );
    }
    await saveState(user.userId, state, next);
    return json({ state: next });
  } catch (e) {
    return failure(e);
  }
}
