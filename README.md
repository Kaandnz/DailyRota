# Rota · DailyTracker

Türkçe, mobil öncelikli kişisel yaşam yönetim merkezi. Finans, planlar, alışveriş, ev stokları, hedefler, alışkanlıklar, araç ve notlar aynı alanda; sesli ve yazılı komutlar doğrulanmış uygulama işlemlerine dönüşür.

**Canlı Uygulama:** https://dailyrota.web.app  
**Ajan Devri Dokümanı:** [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) · [Ürün Gereksinimleri](docs/PRODUCT_REQUIREMENTS.md) · [Gereksinim Matrisi](docs/REQUIREMENTS_MATRIX.md)

---

## Özellikler ve Kullanım

1. **Hayat Dashboard'u:** Tek ekranda günün görevleri, bütçe durumu, yaklaşan faturalar, stok/alışveriş ihtiyaçları ve finansal özet.
2. **Sesli ve Yazılı Asistan:** Her ekrandan erişilebilen mikrofon veya yazılı komut alanı:
   - *“Bugün marketten süt ve deterjan aldım, 350 TL tuttu.”* (Harcamayı kaydeder, alışveriş listesini günceller, ev stoğuna ekler).
   - *“Banka hesabımda Yapı Kredi'de 51.000 TL var, Akbank kartına 13.000 TL borcum var, telefon faturam 500 TL.”* (Bileşik finansal durumu tek seferde ayrıştırıp önizleme sunar).
3. **İşlem Önizlemesi ve Güvenli Onay:** Kritik, çoklu veya finansal işlemlerde sistem önce ne yapacağını gösterir. Kullanıcı onayladığında işlemler atomik olarak gerçekleşir.
4. **Son 100 İşlem ve Geri Alma:** Hatalı bir işlem anında *"Geri al"* komutuyla veya profil geçmişinden tek tıkla eski haline döndürülebilir.
5. **Kişisel Veri Bağımsızlığı:** Misafir oturumu, e-posta hesabı bağlama, tam JSON yedeği indirme/yükleme ve dış takvimlere (Google Calendar, Apple Takvim) ICS aktarımı.

---

## Akıllı Asistan Seçenekleri

Rota, kullanıcıyı tek bir modele veya ücretli servise mecbur bırakmaz:

1. **Rota Komut Motoru (Ücretsiz & Çevrimdışı):** Türkçe günlük niyetleri yerel kurallarla anlar. API anahtarı veya internet gerektirmez.
2. **Gemini Developer API (Firebase AI Logic):** Sabit model `gemini-3.5-flash`. Firebase App Check (reCAPTCHA Enterprise) ile korunur, kodda anahtar gerektirmez.
3. **Özel API Zinciri (Öncelik & Fallback):**
   - Groq, OpenRouter, OpenAI, DeepSeek, xAI (Grok), Google AI Studio vb. sağlayıcıları destekler.
   - **Öncelik Sıralaması (↑ / ↓):** Modelleri istediğin sırada dizebilirsin.
   - **Akıllı Fallback:** Birinci sıradaki sağlayıcı kota aşımı (429) veya ağ hatası verirse, asistan kesintiye uğramadan otomatik olarak yedek modele geçer.
4. **Bulut Kasası (Firebase Secret Manager & Cloud Function):**
   - API anahtarlarını tarayıcıya veya kod içerisine indirmeden, Google Cloud Secret Manager kasasında tutar.
   - Başkaları siteni ziyaret ettiğinde anahtarlarını asla göremez veya çalamaz.
5. **Kendi Modelim (Ollama & Yerel Whisper):**
   - Bilgisayarındaki yerel Ollama (`qwen3:8b` vb.) ve Whisper.cpp sunucularını doğrudan bağlayabilirsin.

---

## Kurulum ve Yerel Geliştirme

Node 22.13+ ve npm gerekir:

```sh
# Bağımlılıkları yükle
npm ci

# Geliştirme sunucusunu başlat
npm run dev

# Tip kontrolü ve linter
npm run typecheck
npm run lint

# Birim testleri (150 test)
npm test

# Üretim derlemesi
npm run build
```

### Ortam Değişkenleri (`.env.local`)

Yerel geliştirme sırasında API anahtarlarını `.env.local` dosyasında tanımlayabilirsin. Bu anahtarlar veritabanına yazılmaz:

```env
# Google AI Studio
NEXT_PUBLIC_GEMINI_API_KEY=AIzaSy...

# Groq Inc. (LPU)
NEXT_PUBLIC_GROQ_API_KEY=gsk_...

# OpenRouter
NEXT_PUBLIC_OPENROUTER_API_KEY=sk-or-v1-...

# OpenAI
NEXT_PUBLIC_OPENAI_API_KEY=sk-proj-...

# DeepSeek
NEXT_PUBLIC_DEEPSEEK_API_KEY=sk-...

# xAI (Elon Musk - Grok)
NEXT_PUBLIC_XAI_API_KEY=xai-...
```

---

## Firebase & Bulut Dağıtımı

Uygulama **Firebase Hosting** (statik client) ve isteğe bağlı **Firebase Cloud Functions** (bulut proxy kasası) mimarisiyle çalışır.

### 1. Statik Dağıtım (Hosting + Firestore Kuralları)

```sh
npm run build
firebase deploy --only firestore:rules,firestore:indexes,hosting --project dailyrota
```

* `lib/storage/firebase-config.ts` genel SDK yapılandırmasıdır (sunucu sırrı değildir).
* Veri güvenliği `firestore.rules` ile sağlanır; her kullanıcı yalnızca kendi `workspaces/{uid}` belgesine erişebilir.

### 2. Bulut Kasası Dağıtımı (Secret Manager + Cloud Functions)

API anahtarlarını tarayıcıdan tamamen gizlemek istediğinde:

1. Firebase projesini **Blaze (Kullandıkça Öde)** planına geçirin *(aylık ilk 2 milyon çağrı ücretsizdir)*.
2. Anahtarları Secret Manager'a ekleyin:
   ```sh
   firebase functions:secrets:set GROQ_API_KEY
   firebase functions:secrets:set OPENAI_API_KEY
   firebase functions:secrets:set DEEPSEEK_API_KEY
   firebase functions:secrets:set XAI_API_KEY
   ```
3. Fonksiyonları derleyip dağıtın:
   ```sh
   npm --prefix functions run build
   firebase deploy --only functions,hosting --project dailyrota
   ```
4. `firebase.json` içerisindeki rewrite kuralı sayesinde istekler `dailyrota.web.app/api/assistant/chat` üzerinden aynı etki alanında (CORS'suz) çalışır.

---

## Testler ve Kalite Güvencesi

Proje kapsamlı otomatik testlerle korunmaktadır:

```sh
# Tüm birim testleri (150/150)
npm test

# Functions TypeScript kontrolü
npm --prefix functions run build

# Firebase emülatör güvenlik ve kurallar testi (Java 21+)
PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH firebase emulators:exec --only firestore,auth --project demo-rota 'npm run test:firebase'
```

- **Birim Testleri (`tests/`):** Çekirdek matematik/kuruş işlemleri, bileşik finans/harcama ayrıştırması, API zincir öncelik/fallback mantığı, Cloud Proxy yetkilendirmesi, ses adaptörleri ve SSR render testleri.
- **Emülatör Testleri (`tests/firebase/`):** Ayrı kullanıcı izolasyonu, yetkisiz yazma engeli, eşzamanlı sürüm koruması ve çevrimdışı işlem güvenliği.

---

## Mimari ve Dokümantasyon

* [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): Katmanlar, motor mantığı ve veri akışı.
* [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md): Güncel durum, ajan devri ve kullanıcı kararları.
* [docs/PRODUCT_REQUIREMENTS.md](docs/PRODUCT_REQUIREMENTS.md): Orijinal ürün vizyonu ve kapsamı.
* [docs/LOCAL_ASSISTANT.md](docs/LOCAL_ASSISTANT.md): Yerel Ollama ve Whisper kurulum rehberi.
