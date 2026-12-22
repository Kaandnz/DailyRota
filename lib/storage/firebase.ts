import { initializeApp, getApps } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  signInAnonymously,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  linkWithCredential,
  EmailAuthProvider,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  doc,
  getDocFromServer,
  runTransaction,
  serverTimestamp,
  onSnapshot,
} from 'firebase/firestore';
import { firebaseConfig } from './firebase-config';
import { emptyState, type State } from '../core/types';
import { validateStoredState } from '../core/validation';
import type { DeviceUser } from './device';
import { mergeStates, sameContent } from './merge';
import {
  performAction,
  type ActionRequest,
  ActionError,
} from '../core/actions';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from 'firebase/app-check';
export const app =
  getApps().find((a) => a.name === 'rota') ||
  initializeApp(firebaseConfig, 'rota');
export const auth = getAuth(app);
auth.languageCode = 'tr';
export const db = getFirestore(app);
// Yerel deneme: NEXT_PUBLIC_FIREBASE_EMULATOR=9099 (Auth emülatörünün portu)
// verilirse canlı hesaplara ve verilere dokunulmaz.
const emulator = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR;
if (emulator) {
  connectAuthEmulator(auth, `http://127.0.0.1:${emulator}`, {
    disableWarnings: true,
  });
  connectFirestoreEmulator(db, '127.0.0.1', 8085);
}
let appCheckStarted = false;
export function initAppCheck() {
  if (typeof window === 'undefined' || appCheckStarted) return;
  if (firebaseConfig.appCheckSiteKey) {
    try {
      initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(
          firebaseConfig.appCheckSiteKey,
        ),
        isTokenAutoRefreshEnabled: true,
      });
      appCheckStarted = true;
    } catch {
      /* App Check initialization */
    }
  }
}
export type RotaUser = DeviceUser;
const describe = (user: User): RotaUser => ({
  id: user.uid,
  name: user.displayName || '',
  email: user.email || '',
  anonymous: user.isAnonymous,
});
let signingIn: Promise<User> | undefined;
export async function ensureUser(): Promise<User> {
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  if (!signingIn)
    signingIn = signInAnonymously(auth)
      .then((r) => r.user)
      .finally(() => {
        signingIn = undefined;
      });
  return signingIn;
}
export const observeAccount = (callback: (uid: string | null) => void) =>
  onAuthStateChanged(auth, (user) => callback(user?.uid || null));
const ref = (uid: string) => doc(db, 'workspaces', uid);
export function decodeState(data: Record<string, unknown> | undefined): State {
  if (!data) return emptyState();
  if (typeof data.payload !== 'string' || typeof data.version !== 'number')
    throw new Error('Kayıt biçimi geçersiz. Mevcut verilerin korunuyor.');
  const value = JSON.parse(data.payload);
  validateStoredState(value);
  if (value.version !== data.version) throw new Error('Kayıt sürümü tutarsız.');
  return value;
}
export async function loadFirebase() {
  const user = await ensureUser();
  const snapshot = await getDocFromServer(ref(user.uid));
  return {
    state: decodeState(snapshot.data()),
    user: describe(user),
  };
}
export async function writeFirebase(
  input: ActionRequest,
  expectedUid: string,
): Promise<State> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false)
    throw new Error(
      'Çevrimdışısın. Bağlantın gelince tekrar dene; değişiklik kaydedilmedi.',
    );
  const user = await ensureUser();
  if (user.uid !== expectedUid)
    throw new ActionError(
      409,
      'Hesabın değişti. Güncel alanı kontrol edip tekrar dene.',
    );
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref(user.uid));
    if (auth.currentUser?.uid !== expectedUid)
      throw new ActionError(409, 'Hesabın değişti.');
    const current = decodeState(snapshot.data());
    const next = performAction(current, input);
    const payload = JSON.stringify(next);
    if (new TextEncoder().encode(payload).length > 850000)
      throw new ActionError(
        413,
        'Kayıt alanı doldu. Yedek alıp eski kayıtları azaltabilirsin.',
      );
    transaction.set(ref(user.uid), {
      schemaVersion: 1,
      version: next.version,
      payload,
      updatedAt: serverTimestamp(),
    });
    return next;
  });
}
/**
 * Cihazdaki değişiklikleri buluta yazar. Sunucu bu arada değiştiyse iki taraf
 * birleştirilir; yazılacak bir fark yoksa belgeye dokunulmaz.
 */
export async function syncFirebase(
  expectedUid: string,
  base: State | null,
  local: State,
): Promise<State> {
  if (auth.currentUser?.uid !== expectedUid)
    throw new ActionError(409, 'Hesabın değişti.');
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref(expectedUid));
    const remote = decodeState(snapshot.data());
    // Bulut belgesi geriye gittiyse (silinmişse) eski taban karşılaştırılamaz;
    // aksi hâlde cihazdaki her kayıt "silinmiş" sayılırdı.
    const seen = base && remote.version >= base.version ? base : null;
    const merged =
      seen && remote.version === seen.version
        ? local
        : mergeStates(seen || emptyState(), remote, local);
    if (snapshot.exists() && sameContent(merged, remote)) return remote;
    const next = { ...merged, version: remote.version + 1 };
    const payload = JSON.stringify(next);
    if (new TextEncoder().encode(payload).length > 850000)
      throw new ActionError(
        413,
        'Bulut alanın doldu. Yedek alıp eski kayıtları azaltabilirsin.',
      );
    transaction.set(ref(expectedUid), {
      schemaVersion: 1,
      version: next.version,
      payload,
      updatedAt: serverTimestamp(),
    });
    return next;
  });
}
export function currentUser(): RotaUser | null {
  const user = auth.currentUser;
  return user ? describe(user) : null;
}
/** Cihazda kayıtlı oturumu bulur; yoksa yeni bir hesap açmaz. */
export async function restoreUser(): Promise<RotaUser | null> {
  await auth.authStateReady();
  return currentUser();
}
export function watchFirebase(
  uid: string,
  onState: (state: State) => void,
  onError: (error: unknown) => void,
) {
  return onSnapshot(
    ref(uid),
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache)
        return;
      try {
        onState(decodeState(snapshot.data()));
      } catch (e) {
        onError(e);
      }
    },
    onError,
  );
}
export async function emailAccount(
  email: string,
  password: string,
  mode: 'login' | 'register',
) {
  await auth.authStateReady();
  if (mode === 'register' && password.length < 8)
    throw new Error('Parolan en az 8 karakter olmalı.');
  if (mode === 'register' && auth.currentUser?.isAnonymous)
    await linkWithCredential(
      auth.currentUser,
      EmailAuthProvider.credential(email.trim(), password),
    );
  else if (mode === 'register')
    await createUserWithEmailAndPassword(auth, email.trim(), password);
  else await signInWithEmailAndPassword(auth, email.trim(), password);
}
export async function logoutFirebase() {
  await signOut(auth);
}
export async function resetPassword(email: string) {
  await sendPasswordResetEmail(auth, email.trim());
}
export function storageError(error: unknown): string {
  const code = (error as { code?: string })?.code;
  if (
    [
      'auth/invalid-credential',
      'auth/wrong-password',
      'auth/user-not-found',
    ].includes(code || '')
  )
    return 'E-posta veya parola hatalı.';
  if (code === 'auth/email-already-in-use')
    return 'Bu e-posta kayıtlı. Hesabına giriş yapabilirsin.';
  if (code === 'auth/weak-password') return 'Parolan en az 8 karakter olmalı.';
  if (code === 'auth/invalid-email') return 'Geçerli bir e-posta gir.';
  if (code === 'auth/too-many-requests')
    return 'Çok sayıda deneme yapıldı. Biraz sonra tekrar dene.';
  if (code === 'permission-denied')
    return 'Bu kayda erişim iznin yok. Hesabını ve bağlantını kontrol et.';
  if (code === 'auth/operation-not-allowed')
    return 'Bu giriş yöntemi kapalı. Kayıtların bu cihazda duruyor.';
  if (code === 'unavailable' || code === 'auth/network-request-failed')
    return 'Bağlantı kurulamadı. Verilerin değiştirilmedi; tekrar deneyebilirsin.';
  return error instanceof Error
    ? error.message
    : 'İşlem tamamlanamadı. Tekrar deneyebilirsin.';
}
