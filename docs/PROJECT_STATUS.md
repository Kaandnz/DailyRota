# Rota — proje durumu ve ajan devri

Son güncelleme: **9 Eylül 2026**. Durum: **Kullanıcı kararı doğrultusunda Senaryo 1 (Firebase Secret Manager + Cloud Functions Proxy mimarisi) kuruldu. `functions/` paketi (Firebase Functions v2, Node 22, `assistantChat`), Google Cloud Secret Manager entegrasyonu, Firebase Auth ID token koruması, Firebase Hosting rewrite (`/api/assistant/chat`), `CloudProxyAssistantProvider` ve `cloud_proxy` ayar modu tamamlandı. 150/150 test, functions tsc build, root typecheck, oxlint (0 hata/0 uyarı) ve vinext build başarıyla doğrulandı.**

## Nereden devam edilmeli?

- Canlı uygulama: **https://dailyrota.web.app**
- Kaynak depo: `https://github.com/Kaandnz/DailyRota` · `main`
- Kullanıcının özgün isteği: `docs/PRODUCT_REQUIREMENTS.md`
- Özellik/kanıt eşlemesi: `docs/REQUIREMENTS_MATRIX.md`
- Kurulum ve kullanım: `README.md`
- Katmanlar/veri güvenliği: `docs/ARCHITECTURE.md`
- İsteğe bağlı kendi modelini/ses sunucunu kurma: `docs/LOCAL_ASSISTANT.md`

Bu teslim için beklenen kullanıcı ayarı: Kullanıcı Firebase konsolundan projeyi **Blaze** planına geçirecek ve `firebase functions:secrets:set GROQ_API_KEY` vb. komutlarla Secret Manager anahtarlarını yükleyecektir. Yeni çalışmada önce `git status` ve mevcut canlı sürümü kontrol et; bu notu yeni değişiklik/test sonuçlarıyla güncelle.

## Kullanıcı kararları

- Kullanıcı açıkça **Firebase adresini kullanmaya devam et** dedi. Yeni Sites yayını oluşturma; `.openai/hosting.json` eski Sites kaydını korur.
- Kullanıcı **“ayarları ben yaparım sen kodu yap”** dedi. Konsol ayarlarını değiştirme; gerekiyorsa ne yapması gerektiğini tarif et. Anonymous ve Email/Password yöntemleri kullanıcı tarafından etkinleştirildi ve canlı SDK ile doğrulandı.
- Kullanıcı **Senaryo 1 (Anahtarlar bende kalsın - Secret Manager + Cloud Function, başkaları kullansın ama görmesin)** mimarisini seçti.
- Ücretsiz Firebase AI Logic üzerinden Gemini Developer API (`gemini-3.5-flash`) seçeneği ve yerel Rota komut motoru korunmaktadır.
- Kullanıcı çoklu API sağlayıcı (Groq, OpenRouter, OpenAI vb.) anahtarlarını sıralı olarak belirleyebilmeyi, asistanın bu sırayla çağrı yapmasını (öncelik & fallback) istedi.
- Alt ajan kullanılması istenmedi. Alt ajan başlatma.
- Para kuruş tamsayısı, tarihler Europe/Istanbul; gerçek alana otomatik örnek veri karıştırma. Model doğrudan veritabanı yazamaz.

## Tamamlanan ürün

- Beş ana alan: Ana Sayfa, Finans, Plan, Ev, Profil. Mobil alt navigasyon, ortak sesli/yazılı komut alanı ve mikrofon.
- Gelir/gider, hesap/transfer, aylık/kategori bütçesi, fatura/taksit/abonelik, borç/alacak ve birikim hedefleri.
- **Özel API Zinciri ve Çoklu Sağlayıcı Öncelik / Fallback Mekanizması (`ChainAssistantProvider`, `custom_chain`):**
  - Kullanıcı istediği sayıda OpenAI-uyumlu API sağlayıcısını (Groq, OpenRouter, OpenAI, DeepSeek, Google Gemini API vb.) tanımlayabilir.
  - Öncelik sıralaması: Yukarı (↑) ve Aşağı (↓) butonlarıyla birincil (#1) ve yedek (#2, #3, ...) modeller kolayca yeniden sıralanabilir.
  - Akıllı Fallback zinciri: Kullanıcı bir komut gönderdiğinde sistem öncelikle 1. sıradaki modeli çağırır; eğer o model kota aşımı (429 Rate Limit), sunucu hatası (500) veya ağ kesintisi yaşarsa işlem kesilmeden otomatik olarak 2. modele, gerekirse 3. modele geçer.
  - Profil > Asistan ayarlarında:
    - Hızlı Şablon butonları: Tek tıkla Groq, OpenRouter, OpenAI, DeepSeek veya Gemini API şablonu ekleme.
    - Her sağlayıcı için isim, endpoint, model adı ve şifrelenmiş/maskeli API anahtarı girişi.
    - "Bağlantıyı Test Et" butonu ile anahtar ve model geçerliliğini anında doğrulama.
    - Tek tek etkinleştirme/devre dışı bırakma ve silme kontrolleri.
- **Bileşik Finansal Durum ve Çoklu Hesap/Borç/Fatura Ayrıştırma (`parseFinancialSetupFlow`):** Kullanıcı tek bir konuşma metninde (ör: *"banka hesabimda yapikredide 51000 tl var akbankta 14000 tl akbank kredii kartina 13000 tl borcluyum maasim her ayin son is gunu icinde yatiyor telefon faturam 500 tl internet 900"*) yazdığında:
  - Banka hesapları bakiyeleriyle (`Yapı Kredi` 51.000 TL, `Akbank` 14.000 TL) ayrıştırılır; mevcut hesap varsa bakiye güncellenir, yoksa yeni hesap açılır.
  - Kredi kartı ve kişisel borçlar (`Akbank Kredi Kartı` 13.000 TL) ayrıştırılır; borçlu olunan tutarlar kuruş tamsayısı olarak atanır.
  - Maaş ve düzenli gelirler: ayın son iş günü Europe/Istanbul takvimine (`lastBusinessDayOfMonth`) göre otomatik hesaplanır (ör: `2026-09-30`), tutar belirtilmediğinde aylık tekrarlı maaş günü hatırlatıcısı/etkinliği oluşturulur, tutar belirtildiğinde düzenli gelir kaydı açılır.
  - Faturalar: `telefon 500 tl`, `internet 900`, `kira 15000`, `aidat 750` gibi ifadelerdeki tutarlar TL/kuruş cinsinden okunur ve aylık tekrarlı fatura olarak eklenir/güncellenir.
  - Tüm işlemler tek bir atomik eylem grubu ve `financial_setup` taslağı olarak önizleme kartında sunulur; kullanıcı tek tıkla veya sesle onaylayabilir ya da tek adımda geri alabilir.
- **Alışveriş Kalemleri (`purchaseLines`):** Gider kayıtlarına bağlı alt ürün kalemleri (başlık, kuruş tutar, kategori, miktar, birim).
- **Kategori Dağılımı ve Artan Tutar:** `finance()` seçicisi kalemleri kategorilerine dağıtır; açıklanmayan fark otomatik "Diğer" kategorisine yazılır. Toplam harcama kuruşu kuruşuna kategori toplamına eşittir.
- **Bileşik Alışveriş Akışı ve Taslak Önizleme:** “Bugün 1.000 TL alışveriş yaptım. 100 TL elma, 199 TL sünger aldım.” komutunda: Finans tek gider (1.000 TL), ürün detayları (Elma 100 TL, Sünger 199 TL), açıklanmayan bölüm (701 TL — Diğer), alışveriş listesi (alındı/eklendi), ev stoğu (“Miktar bilinmiyor”) tek onay kartında düzenlenebilir girdilerle sunulur.
- **Anlık Sesli/Yazılı Düzeltme:** Onay bekleyen taslakta “Sünger 199 değil, 149 TL” komutu kalemi 149 TL yapar, açıklanmayan tutarı 751 TL'ye çıkarır, 1.000 TL toplamı korur.
- **Bütçe Aşımı ve Çoklu Eşleşme Güvenliği:** Kalem toplamı harcamayı aştığında veya stokta birden fazla sünger eşleştiğinde mutasyon durdurulur ve kullanıcıdan açıklama istenir.
- **Çoklu Eylem Grubu ve Atomik Geri Alma:** Finans, alışveriş listesi ve ev stoğu tek bir atomik eylem grubu olarak onaylanır; `undo()` ile tek adımda tümüyle geri alınır.
- **Firebase AI Logic / Gemini Provider:** `@firebase/ai` ile `GoogleAIBackend` (`gemini-3.5-flash` sabit model) entegre edildi. Kullanıcı arayüzünden model giriş alanı kaldırılarak model sabitlendi. reCAPTCHA Enterprise App Check Site Key (`6LebpLEtAAAAAEgjF2fWC_WgVBA8AN3KhP3azQhU`) yapılandırıldı. Gizlilik korumalı istem (not içerikleri/e-postalar modele gönderilmez), JSON çıktı doğrulama (`applyOperations`), 429 kota limiti ve App Check hata yakalama. Profil ayarlarında konsol adımları belgelendi.
- Görev/randevu/özel gün, takvim, alt görev, tekrar, günlük/haftalık plan önerisi, alışkanlık, hedef, not ve günlük özetler.
- Alışveriş miktarı/fiyatı/kategorisi/önceliği, stok, bakım/tamir, envanter/garanti bağlantıları, araç giderleri/kilometre ve araçla bağlı planlar.
- Ücretsiz Türkçe kurallar, isteğe bağlı Ollama, isteğe bağlı Gemini, tarayıcı Türkçe ses tanıma, yerel Whisper adaptörü, açılıp kapatılan sesli yanıt.
- Kritik/çoklu işlem önizlemesi, onay, son 100 değişiklik ve geri alma. Ödeme ile ilgili gider/gelir atomik kaydedilir.
- Kullanıcıya özel Firebase Auth + Firestore kalıcı kayıtları; misafiri e-posta hesabına bağlama, giriş/çıkış, parola yenileme.
- Eşzamanlı sekmelerde sürüm denetimi, hesap değişiminde eski işlemleri engelleme, başarısız yazıma başarı dememe.
- JSON yedekleme/geri yükleme, onaylı sıfırlama, açıkça seçilen örnek veriler; eski localStorage kaydını silmeden indir/içe aktar.
- Uygulama açıkken bildirim ve dış telefon takvimine ICS aktarımı.

## Son doğrulama kanıtı

- **147/147 test geçti (`npm test`):**
  - Çekirdek işlemler, verilen Türkçe örnekler, tam günlük akış.
  - API anahtarlarının `.env.local` ortam değişkenlerinden okunması ve veritabanına kaydedilmeme testleri:
    - `getEnvVarNameForEntry` ile model sağlayıcısına özel değişken eşlemesi (`NEXT_PUBLIC_GEMINI_API_KEY`, `NEXT_PUBLIC_OPENROUTER_API_KEY`, vb.).
    - `getEffectiveApiKey` ve `maskApiKey` ile güvenli değer okuma ve maskeli gösterim.
    - `sanitizeChainForStorage` ile tüm zincir anahtarlarının arındırılması.
    - `lib/core/engine.ts` ayar mutasyonlarında `apiKey: ""` ile derinlemesine savunma (defense-in-depth).
  - Tarayıcı CORS ve endpoint ayrıştırma testleri:
    - `isGeminiEndpoint` ayrımı: Google AI Studio vs üçüncü parti sağlayıcılar (OpenRouter, Groq).
    - Gemini bağlantısının `?key=...` ve `Content-Type: application/json` ile çağrılıp `Authorization: Bearer` preflight 403 engeline takılmaması.
    - CORS kaynaklı `fetch` ağ hatalarının kullanıcı dostu Türkçe mesaja dönüştürülmesi.
  - Özel API zinciri ve çoklu sağlayıcı öncelik/fallback testleri (`tests/chain-provider.test.ts`):
    - Boş veya pasif zincirde bilgilendirici Türkçe hata fırlatma.
    - Birincil sağlayıcının başarıyla çağrılıp doğrulanan plan üretmesi.
    - 429 kota aşımında otomatik olarak 2. sıradaki sağlayıcıya fallback geçişi.
    - Ağ veya 500 sunucu hatasında sıradaki modele geçiş.
    - Özel sıralama (reordering) ile 1. sıraya alınan modelin ilk olarak çağrılması.
    - Markdown JSON kod bloklarının (` ```json ... ``` `) temizlenip ayrıştırılması.
    - Tüm modeller hata verdiğinde ayrıntılı toplu hata mesajı üretilmesi.
    - Ayarlar doğrulamasında `custom_chain` ve girdi URL/anahtar kuralları.
    - Tekil sağlayıcı bağlantı testi (`testCustomApiConnection`).
  - Bileşik finansal durum ve hesap/borç/fatura/maaş ayrıştırma testleri (`tests/financial-setup.test.ts`):
    - `lastBusinessDayOfMonth` hafta sonuna denk gelen aylarda Cuma gününe doğru kaydırma doğrulaması.
    - Çoklu banka hesabı, kredi kartı borcu, son iş günü maaş hatırlatıcısı ve faturaların tam ayrıştırması.
    - Mevcut hesap bakiyesini mükerrer açmadan güncelleme doğrulaması.
    - Tutarı belirtilen maaşın aylık tekrarlı gelir (`income`) olarak kaydedilmesi.
    - Tekil banka hesabı bildirimlerinin `account` türüne eşlenmesi.
    - Gemini sistem isteminde bileşik finansal durum yönergelerinin varlığı.
  - Bileşik alışveriş akışı: 1.000 TL toplam, 100 TL Elma, 199 TL Sünger, 701 TL Diğer.
  - Kategori toplamının harcama tutarına kuruşu kuruşuna eşitliği.
  - Bütçe aşan kalemlerde açıklama isteme ve mutasyon engeli.
  - Birden fazla stok eşleşmesinde belirsizlik uyarısı.
  - Taslak içi düzeltme: “Sünger 199 değil, 149 TL” -> 149 TL ve 751 TL Diğer.
  - Doğrulama kuralları: `validateItem` ve `applyOperations` ile kalem toplamı aşımı engeli, pozitif kuruş tutarı zorunluluğu.
  - Model gizlilik koruması ve istem yapısı.
  - GeminiProvider: geçerli JSON yanıttan işlem üretimi, HTTP 429 kota limiti dostça Türkçe hata eşlemesi, App Check / izin hatası eşlemesi, ağ hatası eşlemesi.
  - Tüm modül yüzeylerinin SSR render testleri, ses adaptörleri ve WebMCP sözleşmesi.
- **`npm run typecheck` (tsc) sıfır hata ile geçti.**
- **`npm run lint` (oxlint) sıfır hata, sıfır uyarı ile geçti.**
- **`npm run build` (vinext) başarıyla tamamlandı; `/` statik export edildi.**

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
