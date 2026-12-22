import type { State } from '../core/types';
import { validateImport } from '../core/validation';
export const LEGACY_KEY = 'dailyrota_local_state';
/** İlk sürümün localStorage'da bıraktığı kayıtlar; okunur ama silinmez. */
export function legacyState(): State | null {
  const raw = localStorage.getItem(LEGACY_KEY);
  if (!raw) return null;
  try {
    const state: unknown = JSON.parse(raw);
    validateImport(state);
    return state;
  } catch {
    throw new Error(
      'Eski tarayıcı yedeğin okunamadı. Veri silinmedi; ham yedeği indirebilirsin.',
    );
  }
}
