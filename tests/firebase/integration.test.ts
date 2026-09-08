import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  initializeTestEnvironment,
  assertFails,
} from '@firebase/rules-unit-testing';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
  serverTimestamp,
  disableNetwork,
  enableNetwork,
} from 'firebase/firestore';

void test(
  'Firebase persists isolated accounts, upgrades guests and rejects stale or unsafe writes',
  { timeout: 90000 },
  async (t) => {
    assert.ok(
      process.env.FIRESTORE_EMULATOR_HOST,
      'Run through firebase emulators:exec',
    );
    assert.ok(
      process.env.FIREBASE_AUTH_EMULATOR_HOST,
      'Auth emulator required',
    );
    const projectId = 'demo-rota';
    const env = await initializeTestEnvironment({
      projectId,
      firestore: {
        host: '127.0.0.1',
        port: 8085,
        rules: await readFile('firestore.rules', 'utf8'),
      },
    });
    const app = initializeApp(
      { projectId, apiKey: 'emulator-key', authDomain: 'localhost' },
      'rota',
    );
    const auth = getAuth(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', {
      disableWarnings: true,
    });
    const db = getFirestore(app);
    connectFirestoreEmulator(db, '127.0.0.1', 8085);
    const otherApp = initializeApp(
      { projectId, apiKey: 'emulator-key', authDomain: 'localhost' },
      'other-test-user',
    );
    const otherAuth = getAuth(otherApp);
    connectAuthEmulator(otherAuth, 'http://127.0.0.1:9099', {
      disableWarnings: true,
    });
    const otherDb = getFirestore(otherApp);
    connectFirestoreEmulator(otherDb, '127.0.0.1', 8085);
    const storage = await import('../../lib/storage/firebase');
    assert.equal(storage.db.app.options.projectId, projectId);
    try {
      const initial = await storage.loadFirebase();
      const uid = initial.user.id;
      assert.equal(initial.user.anonymous, true);
      assert.equal(initial.state.items.length, 0);
      assert.equal(initial.state.demo, false);
      const item = { kind: 'shopping' as const, title: 'Süt', quantity: 2 };
      let current = await storage.writeFirebase(
        { version: 0, operations: [{ type: 'create', item }] },
        uid,
      );
      await t.test('reload reads committed data', async () => {
        const read = await storage.loadFirebase();
        assert.equal(read.state.version, 1);
        assert.equal(read.state.items[0].title, 'Süt');
      });
      await t.test(
        'another user cannot read, replace or enumerate personal records',
        async () => {
          await signInAnonymously(otherAuth);
          await assertFails(getDocFromServer(doc(otherDb, 'workspaces', uid)));
          await assertFails(
            setDoc(doc(otherDb, 'workspaces', uid), {
              schemaVersion: 1,
              version: 2,
              payload: '{}',
              updatedAt: serverTimestamp(),
            }),
          );
          await assertFails(getDocs(collection(db, 'workspaces')));
          const unauth = env.unauthenticatedContext().firestore();
          await assertFails(unauth.doc(`workspaces/${uid}`).get());
        },
      );
      await t.test(
        'write format, version and hard delete are protected by deployed rules',
        async () => {
          await assertFails(
            setDoc(doc(db, 'workspaces', uid), {
              schemaVersion: 1,
              version: 1,
              payload: '{}',
              updatedAt: serverTimestamp(),
            }),
          );
          await assertFails(
            setDoc(doc(db, 'workspaces', uid), {
              schemaVersion: 1,
              version: 2,
              payload: '{}',
              updatedAt: serverTimestamp(),
              public: true,
            }),
          );
          await assertFails(
            setDoc(doc(db, 'workspaces', uid), {
              schemaVersion: 1,
              version: 2,
              payload: 42,
              updatedAt: serverTimestamp(),
            }),
          );
          await assertFails(deleteDoc(doc(db, 'workspaces', uid)));
        },
      );
      await t.test(
        'two tabs cannot overwrite the same expected version',
        async () => {
          const outcomes = await Promise.allSettled(
            ['Ekmek', 'Kahve'].map((title) =>
              storage.writeFirebase(
                {
                  version: 1,
                  operations: [{ type: 'create', item: { ...item, title } }],
                },
                uid,
              ),
            ),
          );
          assert.equal(
            outcomes.filter((r) => r.status === 'fulfilled').length,
            1,
          );
          assert.equal(
            outcomes.filter((r) => r.status === 'rejected').length,
            1,
          );
          current = (await storage.loadFirebase()).state;
          assert.equal(current.items.length, 2);
          assert.equal(current.version, 2);
        },
      );
      await t.test(
        'confirmations and invalid compound writes leave remote state unchanged',
        async () => {
          await assert.rejects(
            storage.writeFirebase({ version: 2, type: 'reset' }, uid),
            /onay/,
          );
          await assert.rejects(
            storage.writeFirebase(
              {
                version: 2,
                operations: [
                  { type: 'create', item },
                  {
                    type: 'create',
                    item: { kind: 'expense', title: 'Hata', amount: -1 },
                  },
                ],
                confirmed: true,
              },
              uid,
            ),
          );
          assert.equal((await storage.loadFirebase()).state.version, 2);
        },
      );
      await t.test(
        'guest registration retains its UID and records across login',
        async () => {
          const email = `test-${Date.now()}@example.invalid`;
          await storage.emailAccount(email, 'Emulator-only-4839!', 'register');
          assert.equal(auth.currentUser?.uid, uid);
          assert.equal(auth.currentUser?.isAnonymous, false);
          await signOut(auth);
          await signInWithEmailAndPassword(auth, email, 'Emulator-only-4839!');
          const read = await storage.loadFirebase();
          assert.equal(read.user.id, uid);
          assert.equal(read.state.items.length, 2);
        },
      );
      await t.test(
        'stale identity cannot save into a newly signed-in account',
        async () => {
          await assert.rejects(
            storage.writeFirebase(
              { version: 2, operations: [{ type: 'create', item }] },
              'old-user',
            ),
            /Hesabın değişti/,
          );
        },
      );
      await t.test(
        'offline transactions cannot claim success or change remote data',
        async () => {
          await disableNetwork(db);
          const navigatorDescriptor = Object.getOwnPropertyDescriptor(
            globalThis,
            'navigator',
          );
          Object.defineProperty(globalThis, 'navigator', {
            configurable: true,
            value: { onLine: false },
          });
          try {
            await assert.rejects(
              storage.writeFirebase(
                { version: 2, operations: [{ type: 'create', item }] },
                uid,
              ),
            );
          } finally {
            if (navigatorDescriptor)
              Object.defineProperty(
                globalThis,
                'navigator',
                navigatorDescriptor,
              );
            else Reflect.deleteProperty(globalThis, 'navigator');
            await enableNetwork(db);
          }
          assert.equal((await storage.loadFirebase()).state.version, 2);
        },
      );
      await t.test(
        'undo restores a committed operation, subscriptions synchronize with expenses',
        async () => {
          current = await storage.writeFirebase(
            { version: 2, type: 'undo' },
            uid,
          );
          assert.equal(current.items.length, 1);
          current = await storage.writeFirebase(
            {
              version: 3,
              operations: [
                {
                  type: 'create',
                  item: {
                    kind: 'subscription',
                    title: 'Spotify',
                    amount: 9990,
                    date: '2026-09-08',
                    repeat: 'monthly',
                  },
                },
              ],
            },
            uid,
          );
          const id = current.items.find((i) => i.kind === 'subscription')!.id;
          current = await storage.writeFirebase(
            { version: 4, operations: [{ type: 'pay', id }], confirmed: true },
            uid,
          );
          assert.equal(
            current.items.find((i) => i.kind === 'expense')?.amount,
            9990,
          );
          assert.equal(
            current.items.find((i) => i.id === id)?.date,
            '2026-10-08',
          );
          current = await storage.writeFirebase(
            { version: 5, type: 'undo' },
            uid,
          );
          assert.equal(
            current.items.filter((i) => i.kind === 'expense').length,
            0,
          );
          assert.equal(
            current.items.find((i) => i.id === id)?.date,
            '2026-09-08',
          );
        },
      );
    } finally {
      await Promise.all([deleteApp(app), deleteApp(otherApp), env.cleanup()]);
    }
  },
);
