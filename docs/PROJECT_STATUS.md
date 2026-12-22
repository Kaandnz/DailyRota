# Rota — proje durumu ve ajan devri

Son güncelleme: **22 Aralık 2026**. Durum: arayüz, veri katmanı ve yerleşik asistan baştan yazıldı; uygulama telefona kurulabilir ve çevrimdışı çalışır.

## Nereden devam edilmeli?

- Canlı uygulama: **https://dailyrota.web.app**
- Kaynak depo: `https://github.com/Kaandnz/DailyRota` · `main`. **`main` dalına her push canlı siteyi günceller** (GitHub Actions).
- Özgün istek: `docs/PRODUCT_REQUIREMENTS.md` · kanıt eşlemesi: `docs/REQUIREMENTS_MATRIX.md`
- Katmanlar ve eşitleme: `docs/ARCHITECTURE.md` · kurulum: `README.md`
- `npx oxfmt` bütün depoyu biçimlendirir; yalnızca değişen dosyaların yolunu ver.

## Kullanıcı kararları

- **Firebase adresinde kalınacak.** Yeni Sites yayını açma; `.openai/hosting.json` eski kaydı korur.
- **Firebase konsol ayarlarını kullanıcı yapar.** Gerekeni tarif et, konsolu değiştirme.
- **Model anahtarları Secret Manager + Cloud Function’da kalır;** başkaları asistanı kullanabilsin ama anahtarı görmesin. Anahtar arayüzden girilmez, veritabanına yazılmaz.
- Birden çok model sağlayıcısı sırayla denenir (öncelik ve yedek) ve bu sıra kullanıcıdadır.
- Ücretsiz yerleşik motor ve Firebase AI Logic (Gemini) seçenekleri korunur.
- Alt ajan başlatma. Para kuruş tamsayısı, tarihler Europe/Istanbul. Gerçek alana örnek veri karıştırma. Model doğrudan veritabanına yazamaz.

## 22 Aralık 2026 yenilemesi

- **Kayıtlar önce cihazda.** Her işlem anında uygulanır, IndexedDB’ye yazılır, arkadan eşitlenir. İki cihazdaki değişiklikler üç yönlü birleştirilir. Hesapsız kullanımda artık isimsiz Firebase kullanıcısı açılmaz; eski isimsiz oturumlar çalışmaya devam eder, oturum kaybolursa kayıtlar cihazda sürer.
- **Yeni arayüz.** Deniz haritası fikri: günün işleri tek rota çizgisi üzerinde. Açık ve koyu tema, 320 pikselden masaüstüne kadar. Tailwind, shadcn ve 14 kullanılmayan paket kaldırıldı.
- **Yeni yetenekler.** Günlük harcama payı, geçen ayla karşılaştırmalı grafik, reyonlu alışveriş ve tek giderle kapatma, gider adından kategori tahmini, hedef hızı, genel arama (Ctrl+K), her işlemde “Geri al”, CSV aktarımı.
- **Asistan motoru yeniden yazıldı.** Yazıyla söylenen tutarlar, doğal tarih ve saat, soru yanıtları, son kayda kısa düzeltmeler, tek cümlede birden çok istek.
- **PWA.** Simgeler, manifest, kısayollar, paylaşım hedefi, çevrimdışı önbellek, güncelleme bildirimi, uygulama simgesinde sayı, service worker üzerinden bildirim.
- **Bağımlılıklar.** React 19.3.1 ve Vite 8.4.5 ile kritik açıklar kapandı. `npm audit --omit=dev` içinde kalan 7 bildirim (`@grpc/grpc-js`, `satori`) yalnızca Node tarafındadır, statik yayına girmez; düzeltmeleri Firebase 13 ve Vinext 1.4 ana sürüm geçişi ister.
- **Bulut kasası sağlamlaştırıldı.** Eski kod, istemcinin yazdığı adrese sunucu anahtarını gönderebiliyordu; artık adresler sabit, istek sayısı ve boyutu sınırlı. Fonksiyon canlıda **kurulu değil** (istek 404 döner), bu yüzden açık canlıda yaşanmadı.

## Doğrulama

- 277 birim testi, `typecheck`, `lint` ve `build` temiz. `functions/` ayrı derlendi, tip hatası yok.
- Tarayıcıda denenenler: 17 kayıt türünün eklenmesi, düzenleme, silme, geri alma, ödeme ve taksit, tahsilat, transfer ve bakiye, alışverişi bitirme, stok, alışkanlık, hedef, takvim, araç, arama, geçmiş, yedek alma ve yükleme, CSV, ICS, asistan ayarları, geri tuşu. 320, 375, 768 ve 1280 piksel; açık ve koyu tema. 2.500 kayıtla sayfa geçişleri 0,3 saniyenin altında (geliştirme sürümü).
- Üretim derlemesinde: sunucu kapalıyken açılış, çevrimdışı kayıt ve yeniden açılış, kısayolla form açma, yeni sürüm bildirimi ve geçişi.
- **Canlı site** (`51926c7` yayını) geçici profilli masaüstü Edge ile denendi: service worker etkin, 21 dosya önbellekte, tarayıcı kurulum engeli bildirmiyor, asistanla kayıt ve bağlantı kesikken açılış çalışıyor, konsolda hata yok. Önbellek ve güvenlik başlıkları doğru.
- Hesap açma, çıkış, giriş ve misafir kayıtlarını taşıma yerel Auth emülatöründe denendi. Canlı Firestore’a yazma ve okuma, var olan isimsiz bir oturumla denendi.

## Denenmeyenler ve sınırlar

- Gerçek telefonda kurulum, gerçek mikrofon, cihazın Türkçe sesi ve gelen bildirim denenmedi (deneme tarayıcısı mikrofon ve bildirime izin vermiyor). Gemini, Ollama ve Whisper canlı denenmedi; bağdaştırıcı testleri geçiyor.
- Firestore emülatör testi (`npm run test:firebase`) bu yenilemede çalıştırılmadı: Java 21+ ve emülatör dosyası gerekiyor. `firestore.rules` değişmedi.
- Hatırlatmalar uygulama açıkken gelir. Kapalıyken kesin hatırlatma için takvim aktarımı var; sunucudan push yok.
- Alan başına 3.000 kayıt, 850.000 karakter ve son 100 işlem. Garanti belgeleri bağlantı olarak tutulur, dosya yüklenmez.
- Yerleşik motor genel bir dil modeli değildir; anlamadığında işlem yapmaz ve örnek gösterir.

## Sıradaki adımlar

1. Uygulamayı gerçek bir Android ve iPhone’a kurup mikrofonu ve bildirimi denemek.
2. Bulut kasası isteniyorsa: Blaze planı, `functions:secrets:set`, `firebase deploy --only functions` (README’de).
3. Java 21+ olan bir makinede `npm run test:firebase`.

## Saklama notları

- Proje `dailyrota`, Firestore `europe-west1`. `lib/storage/firebase-config.ts` genel istemci ayarıdır, sır içermez.
- Canlı kontrol betikleri: `scripts/check-firebase-auth.mjs`, `scripts/smoke-firebase-live.mjs`. Çalıştırmadan önce kapsamlarını oku; geçici hesap açarlar.
- Eski `db/`, `app/api/` ve Sites manifesti korunur; istemci bunları çağırmaz.
