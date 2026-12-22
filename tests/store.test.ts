import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, type State } from '../lib/core/types';
import { RotaStore, type Cloud } from '../lib/storage/store';
import { mergeStates, sameContent } from '../lib/storage/merge';
import {
  DEVICE_ID,
  readDevice,
  removeDevice,
  writeDevice,
  type DeviceUser,
} from '../lib/storage/device';

/** Firestore yerine geçen, aynı sürüm kurallarını uygulayan sahte bulut. */
class FakeCloud implements Cloud {
  docs = new Map<string, State>();
  user: DeviceUser | null = null;
  accounts = new Map<string, string>();
  fail: Error | null = null;
  writes = 0;
  private observers = new Set<(uid: string | null) => void>();
  private watchers = new Map<string, Set<(state: State) => void>>();

  restoreUser = () => Promise.resolve(this.user);
  currentUser = () => this.user;
  observeAccount = (callback: (uid: string | null) => void) => {
    this.observers.add(callback);
    return () => this.observers.delete(callback);
  };
  put(uid: string, state: State) {
    this.docs.set(uid, state);
    for (const notify of this.watchers.get(uid) || []) notify(state);
  }
  // eslint-disable-next-line typescript/require-await
  syncFirebase = async (uid: string, base: State | null, local: State) => {
    if (this.fail) throw this.fail;
    const remote = this.docs.get(uid) || emptyState();
    const merged =
      base && base.version === remote.version
        ? local
        : mergeStates(base || emptyState(), remote, local);
    if (this.docs.has(uid) && sameContent(merged, remote)) return remote;
    const next = { ...merged, version: remote.version + 1 };
    this.writes++;
    this.put(uid, next);
    return next;
  };
  watchFirebase = (uid: string, onState: (state: State) => void) => {
    const set = this.watchers.get(uid) || new Set();
    this.watchers.set(uid, set.add(onState));
    queueMicrotask(() => {
      if (!this.fail) onState(this.docs.get(uid) || emptyState());
    });
    return () => set.delete(onState);
  };
  // eslint-disable-next-line typescript/require-await
  emailAccount = async (
    email: string,
    _password: string,
    mode: 'login' | 'register',
  ) => {
    const id =
      mode === 'login' ? this.accounts.get(email) : this.user?.id || 'yeni-uid';
    if (!id) throw new Error('E-posta veya parola hatalı.');
    this.accounts.set(email, id);
    this.user = { id, name: '', email, anonymous: false };
  };
  // eslint-disable-next-line typescript/require-await
  logoutFirebase = async () => {
    this.user = null;
    for (const notify of this.observers) notify(null);
  };
  storageError = (error: unknown) =>
    error instanceof Error ? error.message : 'hata';
}
const tick = (ms = 15) => new Promise((resolve) => setTimeout(resolve, ms));
const task = (title: string) => ({
  operations: [
    { type: 'create' as const, item: { kind: 'task' as const, title } },
  ],
});
const titles = (s: State | undefined) =>
  (s?.items || []).map((i) => i.title).sort();
async function open(t: TestContext, cloud: FakeCloud, clean = true) {
  if (clean)
    for (const id of [DEVICE_ID, 'uid', 'yeni-uid']) await removeDevice(id);
  const store = new RotaStore(() => Promise.resolve(cloud), 1);
  t.after(() => store.stop());
  await store.start();
  return store;
}

void test('a guest works entirely on the device', async (t) => {
  const cloud = new FakeCloud();
  const store = await open(t, cloud);
  store.run(task('Su al'));
  await tick();
  assert.equal(store.getSnapshot().sync, 'local');
  assert.deepEqual(titles(store.state), ['Su al']);
  assert.equal(cloud.writes, 0);
  assert.deepEqual(titles((await readDevice(DEVICE_ID))?.state), ['Su al']);
});

void test('changes reach the cloud and return to the device', async (t) => {
  const cloud = new FakeCloud();
  cloud.user = { id: 'uid', name: '', email: 'a@b.c', anonymous: false };
  const store = await open(t, cloud);
  store.run(task('Bir'));
  assert.equal(store.getSnapshot().sync, 'pending');
  await tick();
  assert.equal(store.getSnapshot().sync, 'synced');
  assert.deepEqual(titles(cloud.docs.get('uid')), ['Bir']);
  const remote = cloud.docs.get('uid')!;
  cloud.put('uid', {
    ...remote,
    version: remote.version + 1,
    items: [
      ...remote.items,
      { ...remote.items[0], id: 'telefon', title: 'Telefondan' },
    ],
  });
  await tick();
  assert.deepEqual(titles(store.state), ['Bir', 'Telefondan']);
});

void test('offline edits are kept and merged when the cloud is back', async (t) => {
  const cloud = new FakeCloud();
  cloud.user = { id: 'uid', name: '', email: 'a@b.c', anonymous: false };
  const store = await open(t, cloud);
  store.run(task('Ortak'));
  await tick();
  cloud.fail = Object.assign(new Error('yok'), { code: 'unavailable' });
  store.run(task('Çevrimdışı'));
  await tick();
  assert.equal(store.getSnapshot().sync, 'offline');
  const remote = cloud.docs.get('uid')!;
  cloud.docs.set('uid', {
    ...remote,
    version: remote.version + 1,
    items: [
      ...remote.items,
      { ...remote.items[0], id: 'x', title: 'Bilgisayar' },
    ],
  });
  cloud.fail = null;
  await store.flush();
  assert.deepEqual(titles(cloud.docs.get('uid')), [
    'Bilgisayar',
    'Ortak',
    'Çevrimdışı',
  ]);
  assert.deepEqual(titles(store.state), titles(cloud.docs.get('uid')));
  assert.equal(store.getSnapshot().sync, 'synced');
});

void test('a reopened device shows its copy before the cloud answers', async (t) => {
  const cloud = new FakeCloud();
  cloud.user = { id: 'uid', name: '', email: 'a@b.c', anonymous: false };
  const first = await open(t, cloud);
  first.run(task('Kayıtlı'));
  await tick();
  first.stop();
  const store = new RotaStore(() => new Promise(() => {}), 1);
  t.after(() => store.stop());
  void store.start();
  await tick();
  assert.equal(store.getSnapshot().ready, true);
  assert.deepEqual(titles(store.state), ['Kayıtlı']);
});

void test('registering carries guest records into the account', async (t) => {
  const cloud = new FakeCloud();
  const store = await open(t, cloud);
  store.run(task('Misafir kaydı'));
  await store.account('a@b.c', 'parola123', 'register');
  await tick();
  assert.equal(store.user.id, 'yeni-uid');
  assert.deepEqual(titles(cloud.docs.get('yeni-uid')), ['Misafir kaydı']);
  assert.equal(await readDevice(DEVICE_ID), null);
});

void test('signing in merges or leaves guest records as chosen', async (t) => {
  const cloud = new FakeCloud();
  cloud.accounts.set('a@b.c', 'uid');
  cloud.docs.set('uid', {
    ...emptyState(),
    version: 4,
    settings: { ...emptyState().settings, name: 'Hesaptaki ad' },
    items: [
      {
        id: 'h',
        kind: 'task',
        title: 'Hesaptaki',
        createdAt: '2026-01-01T08:00:00.000Z',
      },
    ],
  });
  const store = await open(t, cloud);
  store.run(task('Cihazdaki'));
  await store.account('a@b.c', 'parola123', 'login', false);
  await tick();
  assert.deepEqual(titles(store.state), ['Hesaptaki']);
  assert.ok(await store.logout());
  assert.deepEqual(titles(store.state), ['Cihazdaki']);
  await store.account('a@b.c', 'parola123', 'login', true);
  await tick();
  assert.deepEqual(titles(store.state), ['Cihazdaki', 'Hesaptaki']);
  assert.equal(store.state.settings.name, 'Hesaptaki ad');
});

void test('sign-out warns when changes have not reached the cloud', async (t) => {
  const cloud = new FakeCloud();
  cloud.user = { id: 'uid', name: '', email: 'a@b.c', anonymous: false };
  const store = await open(t, cloud);
  await tick();
  cloud.fail = Object.assign(new Error('kapalı'), {
    code: 'permission-denied',
  });
  store.run(task('Bekleyen'));
  assert.equal(await store.logout(), false);
  assert.equal(store.getSnapshot().sync, 'error');
  assert.equal(await store.logout(true), true);
  assert.equal(store.user.id, DEVICE_ID);
  assert.deepEqual(titles(store.state), []);
});

void test('an expired session keeps the records and says so', async (t) => {
  const cloud = new FakeCloud();
  await writeDevice({
    user: { id: 'uid', name: '', email: 'a@b.c', anonymous: false },
    state: { ...emptyState(), version: 3 },
    base: null,
    dirty: false,
    savedAt: '2026-01-01T00:00:00.000Z',
  });
  const store = await open(t, cloud, false);
  store.run(task('Hâlâ burada'));
  await tick();
  assert.equal(store.getSnapshot().sync, 'error');
  assert.match(store.getSnapshot().syncError, /yeniden giriş/);
  assert.deepEqual(titles(store.state), ['Hâlâ burada']);
});

void test('undo targets only the action it was offered for', async (t) => {
  const store = await open(t, new FakeCloud());
  const first = store.run(task('Bir')).history[0].id;
  store.run(task('İki'));
  assert.throws(
    () => store.run({ type: 'undo', activityId: first }),
    /başka bir değişiklik/,
  );
  const second = store.state.history[0].id;
  store.run({ type: 'undo', activityId: second });
  assert.deepEqual(titles(store.state), ['Bir']);
});

void test('a lost anonymous session continues as a device-only space', async (t) => {
  await tick(); // önceki testin son yazması bitsin
  await removeDevice(DEVICE_ID);
  await writeDevice({
    user: { id: 'uid', name: '', email: '', anonymous: true },
    state: { ...emptyState(), version: 4 },
    base: { ...emptyState(), version: 2 },
    dirty: false,
    savedAt: new Date().toISOString(),
  });
  const store = await open(t, new FakeCloud(), false);
  await tick();
  assert.equal(store.user.id, DEVICE_ID);
  assert.equal(store.getSnapshot().sync, 'local');
  store.run(task('Çöpü çıkar'));
  await tick();
  assert.deepEqual(titles((await readDevice(DEVICE_ID))?.state), ['Çöpü çıkar']);
  assert.equal(await readDevice('uid'), null);
});

void test('a silent server does not leave syncing stuck', async (t) => {
  await tick();
  const cloud = new FakeCloud();
  cloud.user = { id: 'uid', name: '', email: 'a@b.c', anonymous: false };
  for (const id of [DEVICE_ID, 'uid']) await removeDevice(id);
  cloud.syncFirebase = () => new Promise(() => {});
  const store = new RotaStore(() => Promise.resolve(cloud), 1, 20);
  t.after(() => store.stop());
  const seen: string[] = [];
  store.subscribe(() => seen.push(store.getSnapshot().sync));
  await store.start();
  store.run(task('Bekleyen'));
  await tick(80);
  assert.ok(seen.includes('syncing'));
  assert.equal(store.getSnapshot().sync, 'offline');
  assert.equal(store.unsynced, true);
  assert.deepEqual(titles(store.state), ['Bekleyen']);
});
