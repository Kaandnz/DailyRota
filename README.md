# Rota

Türkçe, telefon öncelikli kişisel yaşam uygulaması. Para, planlar, alışveriş ve ev düzeni tek yerde durur; konuşarak ya da yazarak söylediklerin doğrulanmış kayıtlara dönüşür. İnternet olmadan da açılır ve çalışır.

**Canlı:** https://dailyrota.web.app

| Bugün | Asistan | Finans | Takvim |
| --- | --- | --- | --- |
| ![Günün rotası](public/screenshots/bugun.jpg) | ![Asistan önizlemesi](public/screenshots/asistan.jpg) | ![Aylık gider](public/screenshots/finans.jpg) | ![Takvim](public/screenshots/takvim.jpg) |

## Neler yapar?

- **Bugün:** günün işleri, randevuları ve ödemeleri saat sırasıyla tek bir rota üzerinde. Bütçe girildiyse bekleyen ödemeler düşülüp o gün harcayabileceğin tutar gösterilir.
- **Finans:** gelir, gider, hesaplar ve transfer, fatura, taksit, abonelik, borç ve alacak, aylık bütçe ve kategori sınırları, aylık karşılaştırma.
- **Plan:** ajanda, tekrarları da gösteren takvim, alışkanlıklar, hedefler, notlar.
- **Ev:** reyonlara ayrılan alışveriş listesi, alışverişi tek giderle kapatma, evdeki ürünler, ev işleri, garanti takibi, araç masrafları ve kilometre.
- **Asistan:** “Yarın 3’te kuaför var, peynir ve zeytin lazım, markete 350 lira verdim” gibi cümleleri ayrı kayıtlara böler. Birden çok veya kritik işlemi önce gösterir, onaydan sonra kaydeder. Son 100 işlem geri alınabilir.
- **Telefonda uygulama gibi:** ana ekrana eklenir, çevrimdışı açılır, kısayolları ve paylaşım hedefi vardır, yeni sürüm hazır olunca haber verir.

Hesap açmak zorunlu değildir. Hesapsız kullanımda kayıtlar yalnızca cihazda durur; hesap açılınca Firebase üzerinden cihazlar arasında eşitlenir.

## Asistanı kim çalıştırır?

Profil > Asistan bölümünden seçilir. Hangisi seçilirse seçilsin, model yalnızca işlem önerir; her öneri uygulamanın motorunda doğrulanır ve onayla kaydedilir.

1. **Yerleşik motor (varsayılan):** ücretsiz, çevrimdışı, kayıtlar cihazdan çıkmaz.
2. **Google Gemini:** Firebase AI Logic üzerinden ücretsiz kota.
3. **Bulut kasası:** anahtarlar Secret Manager’da kalır, istekler Cloud Function üzerinden gider. Kurulumu aşağıda.
4. **Kendi sıran:** Groq, OpenRouter, OpenAI, DeepSeek, xAI, Google AI Studio. Biri yanıt vermezse sıradaki denenir.
5. **Kendi bilgisayarın:** Ollama ve whisper.cpp. Kurulum: [docs/LOCAL_ASSISTANT.md](docs/LOCAL_ASSISTANT.md)

## Geliştirme

Node 22.13+ gerekir.

```sh
npm ci
npm run dev        # http://localhost:3000
npm test
npm run typecheck
npm run lint
npm run build      # dist/client ve çevrimdışı çalışma dosyası (sw.js)
```

Service worker yalnızca üretim derlemesinde çalışır. Yayındaki hâlini yerelde denemek için derledikten sonra:

```sh
npx firebase-tools emulators:start --only hosting --project demo-rota
```

Hesap akışını canlı sisteme dokunmadan denemek için Auth emülatörünü açıp geliştirme sunucusunu portuyla başlat:

```sh
npx firebase-tools emulators:start --only auth --project dailyrota
NEXT_PUBLIC_FIREBASE_EMULATOR=9099 npm run dev
```

Firestore kuralları ve gerçek eşitleme testi Java 21+ ister:

```sh
firebase emulators:exec --only firestore,auth --project demo-rota 'npm run test:firebase'
```

Uygulama simgeleri `scripts/build-icons.mjs` ile tek çizimden üretilir.

### Model anahtarları

“Kendi sıran” seçeneği anahtarları yalnızca geliştirme bilgisayarındaki `.env.local` dosyasından okur; veritabanına yazılmaz. `NEXT_PUBLIC_` ile başlayan değerler tarayıcı paketine girer, bu yüzden **anahtarlı bir makinede üretilen derlemeyi yayınlama**. Yayın GitHub Actions üzerinde, anahtarsız yapılır.

```env
NEXT_PUBLIC_GEMINI_API_KEY=
NEXT_PUBLIC_GROQ_API_KEY=
NEXT_PUBLIC_OPENROUTER_API_KEY=
NEXT_PUBLIC_OPENAI_API_KEY=
NEXT_PUBLIC_DEEPSEEK_API_KEY=
NEXT_PUBLIC_XAI_API_KEY=
```

## Yayın

`main` dalına her push, GitHub Actions ile Firebase Hosting’e **canlı** olarak yayınlanır. Firestore kuralları ve Cloud Function ayrıca dağıtılır:

```sh
firebase deploy --only firestore:rules,firestore:indexes --project dailyrota
```

### Bulut kasası (isteğe bağlı)

1. Projeyi Blaze planına geçir.
2. Kullanacağın anahtarları ekle: `firebase functions:secrets:set GROQ_API_KEY` (ve `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, `XAI_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY`).
3. Dağıt: `firebase deploy --only functions --project dailyrota`

Fonksiyon oturum ister, kişi başı dakikada 20 istekle sınırlıdır ve anahtarları yalnızca kendi listesindeki sabit adreslere gönderir.

## Belgeler

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): katmanlar, eşitleme, asistan, PWA
- [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md): güncel durum ve kullanıcı kararları
- [docs/PRODUCT_REQUIREMENTS.md](docs/PRODUCT_REQUIREMENTS.md): özgün ürün kapsamı
- [docs/REQUIREMENTS_MATRIX.md](docs/REQUIREMENTS_MATRIX.md): gereksinim ve kanıt eşlemesi
