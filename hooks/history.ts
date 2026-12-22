/**
 * Geri tuşu olaylarının tek girişi.
 *
 * Uygulama tek sayfadır, bölümler adresin # kısmında durur. Çatı (vinext) ise
 * bazı geri dönüşleri sayfa geçişi sanıp statik yayında olmayan bir dosyayı
 * ister ve kullanıcıyı /index.txt adresine götürür. Tarayıcı pencere olaylarını
 * kayıt sırasıyla çalıştırdığı için bu betik <head> içinde, çatıdan önce
 * kaydolur; olayı durdurur ve yerine uygulamanın kendi olayını gönderir.
 */
const BACK = 'rota-geri';

export const backScript = `addEventListener('popstate',function(e){e.stopImmediatePropagation();dispatchEvent(new Event('${BACK}'))})`;

export function onPopState(listener: () => void): () => void {
  window.addEventListener(BACK, listener);
  return () => window.removeEventListener(BACK, listener);
}
