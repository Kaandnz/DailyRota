'use client';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Panel } from './view-shared';
import { download } from '@/lib/core/calendar';
import { resetPassword, storageError } from '@/lib/storage/firebase';
import type { Rota } from '@/hooks/use-rota';
export function AccountPanel({ rota }: { rota: Rota }) {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  const [approvedSwitch, setApprovedSwitch] = useState(false);
  const guestRecords = rota.user.anonymous && rota.state.items.length > 0;
  const blocked = working || rota.busy || !!rota.pending;
  const submit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setMessage('');
    setWorking(true);
    try {
      if (mode === 'login' && guestRecords && !approvedSwitch)
        throw new Error(
          'Önce misafir kayıtlarını yedekle ve hesap değişimini onayla.',
        );
      if (await rota.account(email, password, mode)) {
        setPassword('');
        setApprovedSwitch(false);
        setMessage(
          mode === 'register'
            ? 'Hesabın hazır. Bu alandaki kayıtların korundu.'
            : 'Hesabına giriş yaptın.',
        );
      }
    } catch (e) {
      setMessage(storageError(e));
    } finally {
      setWorking(false);
    }
  };
  return (
    <Panel title="Hesabın">
      <div className="settings-content">
        {rota.user.id && !rota.user.anonymous ? (
          <>
            <p>
              <b>{rota.user.email}</b> hesabına bağlısın. Aynı hesapla başka
              cihazda kayıtlarına erişebilirsin.
            </p>
            <button
              className="secondary-button"
              disabled={blocked}
              onClick={() => void rota.logout()}
            >
              Çıkış yap
            </button>
          </>
        ) : (
          <form onSubmit={submit} className="account-form">
            <p>
              Ücretsiz hesap oluşturduğunda misafir alanındaki kayıtların
              korunur. Misafir erişimi yalnızca bu tarayıcıdaki oturumuna
              bağlıdır.
            </p>
            <div className="button-row">
              <button
                type="button"
                className={
                  mode === 'register' ? 'primary-button' : 'secondary-button'
                }
                disabled={blocked}
                onClick={() => {
                  setMode('register');
                  setMessage('');
                }}
              >
                Hesap oluştur
              </button>
              <button
                type="button"
                className={
                  mode === 'login' ? 'primary-button' : 'secondary-button'
                }
                disabled={blocked}
                onClick={() => {
                  setMode('login');
                  setMessage('');
                }}
              >
                Giriş yap
              </button>
            </div>
            <label className="form-field">
              <span>E-posta</span>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                maxLength={254}
              />
            </label>
            <label className="form-field">
              <span>
                Parola{mode === 'register' ? ' · en az 8 karakter' : ''}
              </span>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === 'register' ? 8 : 1}
                maxLength={128}
                autoComplete={
                  mode === 'register' ? 'new-password' : 'current-password'
                }
              />
            </label>
            {mode === 'login' && guestRecords && (
              <div className="notice warning">
                <p>
                  Giriş yaptığında mevcut hesabının kayıtları açılır. Buradaki{' '}
                  {rota.state.items.length} misafir kaydı birleştirilmez. Önce
                  yedeğini indir; hesabına girdikten sonra Verilerim’den
                  yükleyebilirsin.
                </p>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() =>
                    download(
                      JSON.stringify(rota.state, null, 2),
                      'rota-misafir-yedek.json',
                    )
                  }
                >
                  Misafir yedeğini indir
                </button>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={approvedSwitch}
                    onChange={(e) => setApprovedSwitch(e.target.checked)}
                  />
                  Misafir alanından ayrılmayı onaylıyorum.
                </label>
              </div>
            )}
            <button
              className="primary-button"
              disabled={
                blocked || (mode === 'login' && guestRecords && !approvedSwitch)
              }
            >
              {working
                ? 'Bekle…'
                : mode === 'register'
                  ? 'Kayıtlarımı hesabıma bağla'
                  : 'Hesabıma gir'}
            </button>
            {mode === 'login' && (
              <button
                type="button"
                className="text-button"
                disabled={blocked || !email.trim()}
                onClick={async () => {
                  setWorking(true);
                  setMessage('');
                  try {
                    await resetPassword(email);
                    setMessage(
                      'E-posta adresin kayıtlıysa parola yenileme bağlantısı gönderildi. Gelen kutunu kontrol et.',
                    );
                  } catch (e) {
                    setMessage(storageError(e));
                  } finally {
                    setWorking(false);
                  }
                }}
              >
                Parolamı unuttum
              </button>
            )}
          </form>
        )}
        {message && <output className="notice">{message}</output>}
      </div>
    </Panel>
  );
}
