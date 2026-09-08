// Production smoke: creates only its own temporary anonymous workspace and cleans it up.
// Requires a logged-in Firebase CLI with permission to delete that temporary document.
import assert from 'node:assert/strict';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { deleteUser } from 'firebase/auth';
import { deleteApp, getApps } from 'firebase/app';
if (getApps().length)
  throw new Error('Smoke must run in a fresh isolated Node process.');
const storage = await import('../lib/storage/firebase.ts');
const cli = promisify(execFile);
let uid;
let wrote = false;
try {
  const initial = await storage.loadFirebase();
  uid = initial.user.id;
  assert.equal(initial.user.anonymous, true);
  assert.equal(initial.state.version, 0);
  assert.equal(initial.state.items.length, 0);
  const first = await storage.writeFirebase(
    {
      version: 0,
      operations: [
        {
          type: 'create',
          item: {
            kind: 'shopping',
            title: 'Rota geçici yayın kontrolü',
            quantity: 1,
          },
        },
      ],
    },
    uid,
  );
  wrote = true;
  assert.equal(first.items.length, 1);
  const loaded = await storage.loadFirebase();
  assert.equal(loaded.state.items[0].id, first.items[0].id);
  await assert.rejects(
    storage.writeFirebase({ version: 0, type: 'undo' }, uid),
    /başka bir sekmede/,
  );
  const undone = await storage.writeFirebase({ version: 1, type: 'undo' }, uid);
  assert.equal(undone.items.length, 0);
  const response = await fetch(
    `https://firestore.googleapis.com/v1/projects/dailyrota/databases/(default)/documents/workspaces/${uid}`,
  );
  assert.equal(response.status, 403, 'Unauthenticated access must be denied.');
  console.log(
    'Canlı Firestore: kayıt, tekrar okuma, eski sürüm reddi, geri alma ve yetkisiz erişim reddi doğrulandı.',
  );
} finally {
  if (uid && wrote) {
    await cli('firebase', [
      'firestore:delete',
      `workspaces/${uid}`,
      '--project',
      'dailyrota',
      '--force',
      '--non-interactive',
    ]);
    console.log('Yalnızca bu testin geçici belgesi temizlendi.');
  }
  if (storage.auth.currentUser) {
    await deleteUser(storage.auth.currentUser);
    console.log('Geçici test hesabı temizlendi.');
  }
  await deleteApp(storage.db.app);
}
