// Checks enabled sign-in providers using one temporary account, then deletes it.
// No email is sent and no workspace documents are read or written.
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  linkWithCredential,
  EmailAuthProvider,
  deleteUser,
} from 'firebase/auth';
import { firebaseConfig } from '../lib/storage/firebase-config.ts';
const app = initializeApp(firebaseConfig, `rota-auth-check-${Date.now()}`);
const auth = getAuth(app);
try {
  const result = await signInAnonymously(auth);
  console.log('Anonymous giriş: etkin');
  await linkWithCredential(
    result.user,
    EmailAuthProvider.credential(
      `rota-check-${crypto.randomUUID()}@example.invalid`,
      crypto.randomUUID() + 'Aa1!',
    ),
  );
  console.log('Email/Password ve misafir bağlama: etkin');
} catch (e) {
  console.error(e.code || e.message);
  process.exitCode = 1;
} finally {
  if (auth.currentUser) {
    await deleteUser(auth.currentUser);
    console.log('Geçici test hesabı temizlendi.');
  }
  await deleteApp(app);
}
