'use client';
import { useState } from 'react';
import { Field, TextInput, Tick } from '@/components/ui/fields';
import { askConfirm } from '@/components/ui/confirm';
import { notify } from '@/components/ui/toast';
import type { Rota } from '@/hooks/use-rota';

export const syncText: Record<Rota['sync'], string> = {
  local: 'Yalnızca bu cihazda',
  pending: 'Eşitlenecek',
  syncing: 'Eşitleniyor',
  synced: 'Eşitlendi',
  offline: 'Çevrimdışı, bağlantı gelince eşitlenecek',
  error: 'Eşitlenemedi',
};

export function AccountPanel({ rota }: { rota: Rota }) {
  const { user, sync, syncError, signedOut, busy, state } = rota;
  if (!user.anonymous)
    return (
      <div className="account">
        <div className="setting">
          <div>
            <b className="email">{user.email}</b>
            <p className={sync === 'error' ? 'late' : undefined}>
              {sync === 'error' ? syncError : syncText[sync]}
            </p>
          </div>
          {!signedOut && ['error', 'pending', 'offline'].includes(sync) && (
            <button className="button small quiet" onClick={rota.retrySync}>
              Şimdi eşitle
            </button>
          )}
        </div>
        {signedOut && <AccountForm rota={rota} mode="login" />}
        <button
          className="link-button danger-text"
          disabled={busy}
          onClick={() => {
            void rota.logout().then(async (left) => {
              if (left) {
                notify('Çıkış yapıldı');
                return;
              }
              const force = await askConfirm({
                title: 'Eşitlenmemiş değişiklikler var',
                body: 'Şu an çıkarsan bu cihazdaki son değişiklikler kaybolur. İnternet bağlantını kontrol edip biraz sonra yeniden dene ya da önce yedek al.',
                action: 'Yine de çık',
                danger: true,
              });
              if (force) await rota.logout(true);
            });
          }}
        >
          Çıkış yap
        </button>
      </div>
    );
  return (
    <div className="account">
      <p>
        {state.items.length
          ? 'Kayıtlarına yalnızca bu cihazdan ulaşabilirsin. Hesap açarsan telefonunda ve bilgisayarında aynı kayıtları görürsün, cihaz değişince de kaybolmaz.'
          : 'Hesabın varsa giriş yap, kayıtların bu cihaza gelsin. Hesap açmadan da kullanabilirsin.'}
      </p>
      <AccountForm rota={rota} mode="register" />
    </div>
  );
}

function AccountForm({
  rota,
  mode: first,
}: {
  rota: Rota;
  mode: 'login' | 'register';
}) {
  const [mode, setMode] = useState(first);
  const [email, setEmail] = useState(rota.user.email);
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [keep, setKeep] = useState(true);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const guestCount =
    rota.user.anonymous && !rota.state.demo ? rota.state.items.length : 0;
  const submit = async (event: React.SyntheticEvent) => {
    event.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('E-posta ve parolanı yaz.');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setError('Parolan en az 8 karakter olmalı.');
      return;
    }
    try {
      await rota.account(email, password, mode, keep);
      notify(mode === 'register' ? 'Hesabın açıldı' : 'Giriş yapıldı');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Oturum açılamadı.');
    }
  };
  const reset = async () => {
    setError('');
    if (!email.trim()) {
      setError('Önce e-posta adresini yaz.');
      return;
    }
    const done =
      'Bu adrese kayıtlı hesap varsa parola yenileme e-postası gelir.';
    try {
      const { resetPassword, storageError } =
        await import('@/lib/storage/firebase');
      try {
        await resetPassword(email);
        setSent(done);
      } catch (e) {
        // Adresin kayıtlı olup olmadığını dışarıya belli etme.
        if ((e as { code?: string }).code === 'auth/user-not-found')
          setSent(done);
        else setError(storageError(e));
      }
    } catch {
      setError('Bağlantı kurulamadı. Biraz sonra yeniden dene.');
    }
  };
  return (
    <form className="form" onSubmit={(event) => void submit(event)} noValidate>
      <fieldset className="switcher" aria-label="Hesap işlemi">
        <button
          type="button"
          aria-pressed={mode === 'register'}
          onClick={() => setMode('register')}
        >
          Hesap aç
        </button>
        <button
          type="button"
          aria-pressed={mode === 'login'}
          onClick={() => setMode('login')}
        >
          Giriş yap
        </button>
      </fieldset>
      <Field label="E-posta">
        {(id) => (
          <TextInput
            id={id}
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
      </Field>
      <Field
        label="Parola"
        hint={mode === 'register' ? 'En az 8 karakter.' : undefined}
      >
        {(id) => (
          <span className="password">
            <TextInput
              id={id}
              type={visible ? 'text' : 'password'}
              autoComplete={
                mode === 'register' ? 'new-password' : 'current-password'
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="link-button"
              aria-pressed={visible}
              onClick={() => setVisible(!visible)}
            >
              {visible ? 'Gizle' : 'Göster'}
            </button>
          </span>
        )}
      </Field>
      {mode === 'login' && guestCount > 0 && (
        <label className="check-line">
          <Tick
            checked={keep}
            label="Bu cihazdaki kayıtları hesaba ekle"
            onChange={setKeep}
          />
          Bu cihazdaki {guestCount} kaydı hesabıma ekle
        </label>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="button" type="submit" disabled={rota.busy}>
        {rota.busy ? 'Bekle…' : mode === 'register' ? 'Hesap aç' : 'Giriş yap'}
      </button>
      {mode === 'login' && (
        <button
          type="button"
          className="link-button"
          onClick={() => void reset()}
        >
          Parolamı unuttum
        </button>
      )}
      {sent && <output className="hint">{sent}</output>}
    </form>
  );
}
