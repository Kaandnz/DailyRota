import { emptyState, type State } from '../core/types';
import {
  ActionError,
  performAction,
  type ActionRequest,
} from '../core/actions';
import {
  DEVICE_ID,
  lastDeviceId,
  readDevice,
  removeDevice,
  writeDevice,
  type DeviceRecord,
  type DeviceUser,
} from './device';
import { mergeStates, sameContent } from './merge';

/** Bulut tarafının depodan beklediği işlemler; testte sahtesi takılır. */
export interface Cloud {
  restoreUser(): Promise<DeviceUser | null>;
  currentUser(): DeviceUser | null;
  observeAccount(callback: (uid: string | null) => void): () => void;
  syncFirebase(uid: string, base: State | null, local: State): Promise<State>;
  watchFirebase(
    uid: string,
    onState: (state: State) => void,
    onError: (error: unknown) => void,
  ): () => void;
  emailAccount(
    email: string,
    password: string,
    mode: 'login' | 'register',
  ): Promise<void>;
  logoutFirebase(): Promise<void>;
  storageError(error: unknown): string;
}

export type SyncStatus =
  /** Hesap yok; kayıtlar yalnızca bu cihazda. */
  'local' | 'pending' | 'syncing' | 'synced' | 'offline' | 'error';

export interface Snapshot {
  ready: boolean;
  state: State;
  user: DeviceUser;
  sync: SyncStatus;
  syncError: string;
  /** Hesabın oturumu kapanmış; kayıtlar cihazda, eşitleme durdu. */
  signedOut: boolean;
}

const deviceUser: DeviceUser = {
  id: DEVICE_ID,
  name: '',
  email: '',
  anonymous: true,
};
const blank = (user: DeviceUser = deviceUser): DeviceRecord => ({
  user,
  state: emptyState(),
  base: null,
  dirty: false,
  savedAt: new Date(0).toISOString(),
});

export const initialSnapshot: Snapshot = {
  ready: false,
  state: emptyState(),
  user: deviceUser,
  sync: 'local',
  syncError: '',
  signedOut: false,
};

const online = () =>
  typeof navigator === 'undefined' || navigator.onLine !== false;

const wait = (ms: number) =>
  new Promise<undefined>((resolve) => setTimeout(resolve, ms));

/** Yanıtsız kalan sunucuyu sonsuza dek bekleme; sonra yeniden denenir. */
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          Object.assign(new Error('Sunucu yanıt vermedi.'), {
            code: 'deadline-exceeded',
          }),
        ),
      ms,
    );
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Önce cihaz: her değişiklik anında burada uygulanır ve saklanır; bulut
 * arkadan eşitlenir. `state.version` yalnızca bu cihazın sayacıdır, sunucudaki
 * sürüm `base.version` içinde durur.
 */
export class RotaStore {
  private record = blank();
  private ready = false;
  private status: SyncStatus = 'local';
  private message = '';
  private snapshot = initialSnapshot;
  private listeners = new Set<() => void>();
  private cloud: Cloud | null = null;
  private cloudLoading: Promise<Cloud | null> | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | undefined;
  private again = false;
  private latest: State | null = null;
  private unwatch: (() => void) | undefined;
  private unobserve: (() => void) | undefined;
  private channel: BroadcastChannel | undefined;
  private switching = false;
  private signedOut = false;
  private failures = 0;
  private started = false;
  private stopped = false;
  private saving: Promise<void> = Promise.resolve();

  constructor(
    private loadCloud: () => Promise<Cloud>,
    private delay = 900,
    private patience = 20000,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.snapshot;
  get state() {
    return this.record.state;
  }
  get user() {
    return this.record.user;
  }
  get unsynced() {
    return this.record.dirty;
  }

  private emit() {
    this.snapshot = {
      ready: this.ready,
      state: this.record.state,
      user: this.record.user,
      sync: this.status,
      syncError: this.message,
      signedOut: this.signedOut,
    };
    for (const listener of this.listeners) listener();
  }
  private setStatus(status: SyncStatus, message = '') {
    this.status = status;
    this.message = message;
    this.emit();
  }
  private get guest() {
    return this.record.user.id === DEVICE_ID;
  }
  private settle() {
    if (this.signedOut && !this.guest) {
      this.setStatus(
        'error',
        'Oturumun kapanmış. Kayıtların bu cihazda duruyor; eşitlemek için yeniden giriş yap.',
      );
      return;
    }
    this.setStatus(
      this.guest
        ? 'local'
        : !online()
          ? 'offline'
          : this.record.dirty
            ? 'pending'
            : 'synced',
    );
  }
  private persist() {
    this.record = { ...this.record, savedAt: new Date().toISOString() };
    const record = this.record;
    this.saving = this.saving
      .then(() => writeDevice(record))
      .then(() => {
        this.channel?.postMessage(record.user.id);
      })
      .catch(() => {
        /* Bellekteki kopya geçerli; bir sonraki yazma yeniden dener. */
      });
    return this.saving;
  }

  async start() {
    if (this.started) return;
    this.started = true;
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('rota');
      this.channel.onmessage = () => void this.pull();
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.wake);
      window.addEventListener('offline', this.sleep);
      document.addEventListener('visibilitychange', this.visible);
    }
    const id = await lastDeviceId();
    const saved = id ? await readDevice(id) : null;
    if (this.stopped) return;
    if (saved) {
      this.record = saved;
      this.ready = true;
      this.settle();
    }
    const connected = this.connect();
    if (!saved) {
      // Cihazda kopya yok: açık bir oturum olabilir, kısa süre buluta sor.
      await Promise.race([connected.then(() => this.flush()), wait(6000)]);
      if (this.stopped) return;
      this.ready = true;
      this.emit();
    }
    await connected;
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.unwatch?.();
    this.unobserve?.();
    this.channel?.close();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.wake);
      window.removeEventListener('offline', this.sleep);
      document.removeEventListener('visibilitychange', this.visible);
    }
  }

  private wake = () => {
    this.failures = 0;
    if (!this.cloud) void this.connect();
    else this.schedule(0);
    this.settle();
  };
  private sleep = () => {
    if (!this.guest) this.setStatus('offline');
  };
  private visible = () => {
    if (document.visibilityState === 'visible') {
      void this.pull();
      if (this.record.dirty) this.schedule(0);
    } else if (this.record.dirty) void this.flush();
  };

  /** Başka sekmenin yazdığı kopyayı al. */
  private async pull() {
    if (this.switching) return;
    const id = await lastDeviceId();
    if (!id || this.stopped || this.switching) return;
    const record = await readDevice(id);
    if (!record || this.stopped || this.switching) return;
    if (id !== this.record.user.id) {
      this.adopt(record);
      return;
    }
    if (record.savedAt <= this.record.savedAt) return;
    this.record = record;
    this.settle();
    if (record.dirty) this.schedule(10000);
  }

  private async getCloud(): Promise<Cloud | null> {
    if (this.cloud) return this.cloud;
    this.cloudLoading ??= this.loadCloud()
      .then((cloud) => (this.cloud = cloud))
      .catch(() => null)
      .finally(() => {
        this.cloudLoading = undefined;
      });
    return this.cloudLoading;
  }

  private async connect() {
    const cloud = await this.getCloud();
    if (!cloud || this.stopped) {
      if (!this.guest) this.setStatus('offline');
      return;
    }
    const user = await cloud.restoreUser().catch(() => null);
    if (this.stopped) return;
    if (!this.switching) await this.follow(user);
    this.unobserve ??= cloud.observeAccount((uid) => {
      if (this.switching || (uid ?? DEVICE_ID) === this.record.user.id) return;
      void this.follow(cloud.currentUser());
    });
  }

  /** Buluttaki oturum ile cihazdaki alanı eşleştir. */
  private async follow(user: DeviceUser | null) {
    if (!user) {
      if (this.guest) this.settle();
      else {
        const last = await lastDeviceId();
        if (last && last !== this.record.user.id) await this.pull();
        else if (this.record.user.anonymous) {
          // İsimsiz oturuma yeniden girilemez; kayıtlar bu cihazda sürer.
          const { user: lost, state } = this.record;
          this.adopt({ ...blank(), state });
          await this.persist();
          await removeDevice(lost.id);
        } else {
          this.signedOut = true;
          this.settle();
        }
      }
      return;
    }
    this.signedOut = false;
    if (user.id === this.record.user.id) {
      this.record = { ...this.record, user };
      this.watch();
      this.schedule(0);
      this.settle();
      return;
    }
    const existing = await readDevice(user.id);
    const guest = this.guest && !this.record.state.demo ? this.record : null;
    this.adopt(this.carry(existing || blank(user), user, guest));
    if (guest) await removeDevice(DEVICE_ID);
    void this.persist();
  }

  private carry(
    record: DeviceRecord,
    user: DeviceUser,
    guest: DeviceRecord | null,
    settings = true,
  ): DeviceRecord {
    if (!guest || sameContent(guest.state, emptyState()))
      return { ...record, user };
    const local = settings
      ? guest.state
      : { ...guest.state, settings: emptyState().settings };
    const merged = mergeStates(emptyState(), record.state, local);
    return {
      ...record,
      user,
      state: { ...merged, version: record.state.version + 1 },
      dirty: true,
    };
  }

  private adopt(record: DeviceRecord) {
    this.unwatch?.();
    this.unwatch = undefined;
    this.latest = null;
    this.signedOut = false;
    clearTimeout(this.timer);
    this.record = record;
    this.settle();
    if (!this.guest && this.cloud?.currentUser()?.id === record.user.id) {
      this.watch();
      this.schedule(0);
    }
  }

  private watch() {
    this.unwatch?.();
    const uid = this.record.user.id;
    this.unwatch = this.cloud?.watchFirebase(
      uid,
      (remote) => {
        if (this.stopped || uid !== this.record.user.id) return;
        this.latest = remote;
        if (!this.running) this.absorb();
      },
      () => {
        // Dinleme kesilse de yazma yolu ayrıca denenir ve hatayı o bildirir.
        if (uid === this.record.user.id) this.schedule(15000);
      },
    );
  }

  /** Buluttan gelen son hâli cihazdakiyle birleştir. */
  private absorb() {
    const remote = this.latest;
    this.latest = null;
    if (!remote) return;
    const { base, state, dirty } = this.record;
    if (base && remote.version <= base.version) {
      // Bulut belgesi silinmiş: cihazdaki kopyayı yeniden yaz.
      if (!remote.version && base.version) {
        this.record = { ...this.record, dirty: true };
        this.schedule(0);
      }
      return;
    }
    try {
      const merged =
        dirty || !base
          ? mergeStates(base || emptyState(), remote, state)
          : remote;
      this.record = {
        ...this.record,
        base: remote,
        state: sameContent(merged, state)
          ? state
          : { ...merged, version: state.version + 1 },
        dirty: !sameContent(merged, remote),
      };
      void this.persist();
      this.settle();
      if (this.record.dirty) this.schedule();
    } catch (e) {
      this.setStatus('error', this.describe(e));
    }
  }

  private describe(error: unknown) {
    return (
      this.cloud?.storageError(error) ||
      (error instanceof Error ? error.message : 'Eşitleme tamamlanamadı.')
    );
  }

  private schedule(delay = this.delay) {
    if (this.guest || this.stopped) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  /** Bekleyen değişiklikleri buluta yaz. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.push().finally(() => {
      this.running = undefined;
      this.absorb();
      if (this.again) {
        this.again = false;
        if (this.record.dirty) this.schedule(0);
      }
    });
    return this.running;
  }
  private async push() {
    if (this.guest || this.stopped) return;
    if (!online()) {
      this.setStatus('offline');
      return;
    }
    const cloud = await this.getCloud();
    const uid = this.record.user.id;
    if (!cloud) {
      this.setStatus('offline');
      return;
    }
    if (cloud.currentUser()?.id !== uid) return;
    if (!this.record.dirty && this.record.base) {
      this.settle();
      return;
    }
    const sent = this.record.state;
    this.setStatus('syncing');
    try {
      const written = await within(
        this.patience,
        cloud.syncFirebase(uid, this.record.base, sent),
      );
      if (uid !== this.record.user.id) return;
      const now = this.record.state;
      const merged = now === sent ? written : mergeStates(sent, written, now);
      this.record = {
        ...this.record,
        base: written,
        state: sameContent(merged, now)
          ? now
          : { ...merged, version: now.version + 1 },
        dirty: !sameContent(merged, written),
      };
      this.failures = 0;
      await this.persist();
      this.settle();
      if (this.record.dirty) this.again = true;
    } catch (e) {
      if (uid !== this.record.user.id) return;
      const code = (e as { code?: string })?.code || '';
      const temporary =
        !online() ||
        ['unavailable', 'deadline-exceeded', 'aborted'].includes(code);
      this.setStatus(
        temporary ? 'offline' : 'error',
        temporary ? '' : this.describe(e),
      );
      if (!(e instanceof ActionError)) {
        this.failures++;
        this.schedule(Math.min(300000, 5000 * 2 ** this.failures));
      }
    }
  }

  /** İşlemi doğrula, uygula ve cihaza yaz. Geçersizse hata fırlatır. */
  run(
    input: Omit<ActionRequest, 'version'>,
    version = this.record.state.version,
  ): State {
    if (!this.ready) throw new Error('Kayıtların açılıyor, birazdan dene.');
    return this.commit(performAction(this.record.state, { ...input, version }));
  }
  /** Sıfırlama ve yedek yükleme sonrası önceki hâle dönmek için. */
  restore(previous: State) {
    return this.commit({
      ...previous,
      version: this.record.state.version + 1,
    });
  }
  private commit(state: State) {
    this.record = { ...this.record, state, dirty: !this.guest };
    void this.persist();
    this.settle();
    this.schedule();
    return state;
  }

  async account(
    email: string,
    password: string,
    mode: 'login' | 'register',
    keep = true,
  ) {
    const cloud = await this.getCloud();
    if (!cloud || !online())
      throw new Error('Hesap için internet bağlantısı gerekiyor.');
    this.switching = true;
    try {
      const before = this.record;
      try {
        await cloud.emailAccount(email, password, mode);
      } catch (e) {
        throw new Error(cloud.storageError(e), { cause: e });
      }
      const user = cloud.currentUser();
      if (!user) throw new Error('Oturum açılamadı. Tekrar dene.');
      if (user.id === before.user.id)
        this.adopt({ ...this.record, user, dirty: true });
      else {
        const guest =
          before.user.anonymous && keep && !before.state.demo ? before : null;
        const existing = await readDevice(user.id);
        this.adopt(
          this.carry(existing || blank(user), user, guest, mode === 'register'),
        );
        if (guest) await removeDevice(before.user.id);
      }
      await this.persist();
    } finally {
      this.switching = false;
    }
    await Promise.race([this.flush(), wait(8000)]);
  }

  /** Eşitlenmemiş değişiklik varsa `false` döner; `force` ile yine de çıkar. */
  async logout(force = false): Promise<boolean> {
    if (this.guest) return true;
    if (this.record.dirty) await Promise.race([this.flush(), wait(6000)]);
    if (this.record.dirty && !force) return false;
    const cloud = await this.getCloud();
    this.switching = true;
    try {
      await cloud?.logoutFirebase();
      await this.saving;
      await removeDevice(this.record.user.id);
      this.adopt((await readDevice(DEVICE_ID)) || blank());
      await this.persist();
    } finally {
      this.switching = false;
    }
    return true;
  }
}
