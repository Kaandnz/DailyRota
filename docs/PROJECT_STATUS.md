# Rota — proje durumu ve ajan devri

Son güncelleme: **8 Eylül 2026**. Durum: **Firebase üzerinde yayınlandı; ürün, veri ve yayın kontrolleri geçti.**

## Nereden devam edilmeli?

- Canlı uygulama: **https://dailyrota.web.app**
- Kaynak depo: `https://github.com/Kaandnz/DailyRota` · `main`
- Kullanıcının özgün isteği: `docs/PRODUCT_REQUIREMENTS.md`
- Özellik/kanıt eşlemesi: `docs/REQUIREMENTS_MATRIX.md`
- Kurulum ve kullanım: `README.md`
- Katmanlar/veri güvenliği: `docs/ARCHITECTURE.md`
- İsteğe bağlı kendi modelini/ses sunucunu kurma: `docs/LOCAL_ASSISTANT.md`

Bu teslim için beklenen kullanıcı ayarı veya açık yayın engeli yok. Yeni çalışmada önce `git status` ve mevcut canlı sürümü kontrol et; bu notu yeni değişiklik/test sonuçlarıyla güncelle. Sadece kaynak dosyası bulunmasını, gerçek cihazda test edilmiş sayma.

## Kullanıcı kararları

- Kullanıcı açıkça **Firebase adresini kullanmaya devam et** dedi. Yeni Sites yayını oluşturma; `.openai/hosting.json` eski Sites kaydını korur.
- Kullanıcı **“ayarları ben yaparım sen kodu yap”** dedi. Konsol ayarlarını değiştirme; gerekiyorsa ne yapması gerektiğini tarif et. Anonymous ve Email/Password yöntemleri kullanıcı tarafından etkinleştirildi ve canlı SDK ile doğrulandı.
- Alt ajan kullanılması istenmedi. Alt ajan başlatma.
- Para kuruş tamsayısı, tarihler Europe/Istanbul; gerçek alana otomatik örnek veri karıştırma. Model doğrudan veritabanı yazamaz.

## Tamamlanan ürün

- Beş ana alan: Ana Sayfa, Finans, Plan, Ev, Profil. Mobil alt navigasyon, ortak sesli/yazılı komut alanı ve mikrofon.
- Gelir/gider, hesap/transfer, aylık/kategori bütçesi, fatura/taksit/abonelik, borç/alacak ve birikim hedefleri.
- Görev/randevu/özel gün, takvim, alt görev, tekrar, günlük/haftalık plan önerisi, alışkanlık, hedef, not ve günlük özetler.
- Alışveriş miktarı/fiyatı/kategorisi/önceliği, stok, bakım/tamir, envanter/garanti bağlantıları, araç giderleri/kilometre ve araçla bağlı planlar.
- Ücretsiz Türkçe kurallar, isteğe bağlı Ollama, tarayıcı Türkçe ses tanıma, yerel Whisper adaptörü, açılıp kapatılan sesli yanıt.
- Kritik/çoklu işlem önizlemesi, onay, son 100 değişiklik ve geri alma. Ödeme ile ilgili gider/gelir atomik kaydedilir.
- Kullanıcıya özel Firebase Auth + Firestore kalıcı kayıtları; misafiri e-posta hesabına bağlama, giriş/çıkış, parola yenileme.
- Eşzamanlı sekmelerde sürüm denetimi, hesap değişiminde eski işlemleri engelleme, başarısız yazıma başarı dememe.
- JSON yedekleme/geri yükleme, onaylı sıfırlama, açıkça seçilen örnek veriler; eski localStorage kaydını silmeden indir/içe aktar.
- Uygulama açıkken bildirim ve dış telefon takvimine ICS aktarımı.

## Son doğrulama kanıtı

- **114/114 test geçti:** çekirdek işlemler, verilen Türkçe örnekler, bir günlük kabul akışı, tüm modül yüzeylerinin boş/dolu SSR çıktısı, ses/model adaptörü ve WebMCP sözleşmesi.
- **10/10 Firebase emülatör testi geçti:** ayrı kullanıcı erişimi, listeleme/yazım biçimi/sürüm kuralları, eşzamanlı yazma, misafir hesabını koruyarak e-posta kaydı, çevrimdışı koruma, ödeme/geri alma.
- `npm run typecheck`, `npm run lint`, `git diff --check` geçti.
- Son kaynaklarla `npm run build` geçti; `/` statik export edildi. Prerender geçici yerel port için sandbox dışı izin gerektirdi.
- Firebase CLI, `firestore:rules`, `firestore:indexes` ve `hosting` dağıtımını **başarılı** tamamladı.
- Canlı `/` HTML dosyası yerel build ile **birebir aynı**. Bağlı **7 JavaScript/CSS dosyası** HTTP 200 ve SHA-256 eşitliğiyle doğrulandı.
- Canlı Firebase'de ayrı geçici kullanıcıyla kayıt → yeniden okuma → eski sürümü reddetme → geri alma → kimliksiz erişimi reddetme testleri geçti. **Geçici belge ve hesap temizlendi.**
- Canlı Anonymous ve Email/Password/misafir bağlama testleri geçti; geçici hesap temizlendi, e-posta gönderilmedi.
- Üretim bağımlılıkları için `npm audit --omit=dev`: **0 bilinen açık**. React 19.2.8, Vinext beta.9, Vite 8.2.2 ve RSC plugin 0.5.34 kullanılıyor. Geliştirme araçlarının tamamını kapsayan audit'te ayrıca 10 bildirim bulunuyor; bunlar statik yayının çalışma zamanı değildir. Körlemesine `audit fix --force` kullanma.

## Yayın ve doğrulama komutları

```sh
npm ci
npm run typecheck
npm test
npm run lint
npm run build
firebase deploy --only firestore:rules,firestore:indexes,hosting --project dailyrota
```

Yerel Firebase testi için Java 21+ ve Firebase CLI gerekir. Bu makinede:

```sh
PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH firebase emulators:exec --only firestore,auth --project demo-rota 'npm run test:firebase'
```

Emülatörler son testten sonra kapandı. Eski terminal handle'ları canlı varsayma. Canlı test scriptleri `scripts/check-firebase-auth.mjs` ve `scripts/smoke-firebase-live.mjs`; çalıştırmadan kapsamlarını oku. Yalnız kendi geçici hesap/alanlarını kullanırlar. Kayıt testinin temizliği Firebase CLI yetkisi ister.

## Saklama ve mimari notları

- Proje `dailyrota`; Firestore `(default)` bölgesi `europe-west1`. Public SDK ayarları `lib/storage/firebase-config.ts` içinde. Servis hesabı/özel anahtar istemcide yok.
- `workspaces/{uid}` tek belge + sürüm/JSON payload; `firestore.rules` sahiplik ve belge biçimini kontrol eder. Normal istemci listeleme veya ham belge silme yapamaz.
- `lib/core/actions.ts` ortak işlem kapısı; `lib/core/engine.ts` atomik değişiklik, bağlantı ve geri alma mantığı.
- Eski `db/`, `app/api/` ve Sites manifesti korunuyor; **birincil Firebase istemcisi `/api/*` çağırmaz**. API kaynaklarının varlığı ikinci bir canlı servis olduğu anlamına gelmez.

## Gerçek sınırlar ve isteğe bağlı cihaz kontrolleri

- Gerçek mikrofon, cihazın Türkçe ses sentezi ve kullanıcının kendi Ollama/Whisper kurulumu denenmedi. Adaptör/protokol testleri geçti; gerçek cihaz testi yapıldı iddiasında bulunma. Tarayıcı desteği/izin/ağ koşulları değişebilir; metin girişi kullanılabilir.
- Uygulama kapalıyken hatırlatma dış takvim ICS aktarımıyla sağlanır. Sunucu push altyapısı ve dış takvimle canlı senkronizasyon yok.
- Bulut verisi internet gerektirir. Misafir oturumu tarayıcı temizliğinde kaybolabilir; e-posta hesabına bağlama ve yedekleme UI'da önerilir.
- Alan başına 3.000 kayıt, son 100 işlem, 850 KB belge sınırı var. Sınırda açık hata verir. İçe aktarma/sıfırlama onay ister ve geri alınamaz; önce yedek indirilebilir.
- Garanti belgeleri URL ile bağlanır; uygulama dosya barındırmaz. Hedef ilerlemesi banka/hesap bakiyesini değiştirmez.
- Varsayılan komut motoru genel dil modeli değildir; tanımlı Türkçe günlük niyetleri kapsar. Belirsiz komutta işlem yapmaz; farklı model isteğe bağlıdır.
- Tarayıcı görsel QA kullanıcı tarafından istenmediği için yapılmadı. Responsive CSS, SSR ve derleme kontrolleri var.
- WebMCP desteği isteğe bağlı ve sözleşmesi birim testli; gerçek destekli tarayıcı bağlamı test edilmedi.
