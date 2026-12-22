# Rota — proje durumu ve ajan devri

Son güncelleme: **22 Aralık 2026**. Durum: arayüz, veri katmanı ve yerleşik asistan baştan yazıldı; uygulama telefona kurulabilir ve çevrimdışı çalışır.

## Nereden devam edilmeli?

- Canlı uygulama: **https://dailyrota.web.app**
- Kaynak depo: `https://github.com/Kaandnz/DailyRota` · `main`. **`main` dalına her push canlı siteyi günceller** (GitHub Actions).
- Özgün istek: `docs/PRODUCT_REQUIREMENTS.md` · kanıt eşlemesi: `docs/REQUIREMENTS_MATRIX.md`
- Katmanlar ve eşitleme: `docs/ARCHITECTURE.md` · kurulum: `README.md`
- `npx oxfmt` bütün depoyu biçimlendirir; yalnızca değişen dosyaların yolunu ver.

## Kullanıcı kararları

- **Mavi, krem ve macenta palet beğenilmedi, masaüstü görünümü yetersiz bulundu (22 Aralık 2026).** O renklere dönme.
- **Firebase adresinde kalınacak.** Yeni Sites yayını açma; `.openai/hosting.json` eski kaydı korur.
- **Firebase konsol ayarlarını kullanıcı yapar.** Gerekeni tarif et, konsolu değiştirme.
- **Model anahtarları Secret Manager + Cloud Function’da kalır;** başkaları asistanı kullanabilsin ama anahtarı görmesin. Anahtar arayüzden girilmez, veritabanına yazılmaz.
- Birden çok model sağlayıcısı sırayla denenir (öncelik ve yedek) ve bu sıra kullanıcıdadır.
- Ücretsiz yerleşik motor ve Firebase AI Logic (Gemini) seçenekleri korunur.
- Alt ajan başlatma. Para kuruş tamsayısı, tarihler Europe/Istanbul. Gerçek alana örnek veri karıştırma. Model doğrudan veritabanına yazamaz.

## 22 Aralık 2026 yenilemesi

- **Kayıtlar önce cihazda.** Her işlem anında uygulanır, IndexedDB’ye yazılır, arkadan eşitlenir. İki cihazdaki değişiklikler üç yönlü birleştirilir. Hesapsız kullanımda artık isimsiz Firebase kullanıcısı açılmaz; eski isimsiz oturumlar çalışmaya devam eder, oturum kaybolursa kayıtlar cihazda sürer.
- **Yeni arayüz.** Günün işleri tek rota çizgisi üzerinde. Varsayılan renk çam yeşili ve turuncu; Profil’den Erik ve Grafit seçilebilir. Masaüstünde koyu yan menü, üstte komut çubuğu ve paneller var. Açık ve koyu tema, 320 pikselden masaüstüne kadar. Tailwind, shadcn ve 14 kullanılmayan paket kaldırıldı.
- **Yeni yetenekler.** Günlük harcama payı, geçen ayla karşılaştırmalı grafik, reyonlu alışveriş ve tek giderle kapatma, gider adından kategori tahmini, hedef hızı, genel arama (Ctrl+K), her işlemde “Geri al”, CSV aktarımı.
- **Asistan motoru yeniden yazıldı.** Yazıyla söylenen tutarlar, doğal tarih ve saat, soru yanıtları, son kayda kısa düzeltmeler, tek cümlede birden çok istek.
- **PWA.** Simgeler, manifest, kısayollar, paylaşım hedefi, çevrimdışı önbellek, güncelleme bildirimi, uygulama simgesinde sayı, service worker üzerinden bildirim.
- **Bağımlılıklar.** React 19.3.1 ve Vite 8.4.5 ile kritik açıklar kapandı. `npm audit --omit=dev` içinde kalan 7 bildirim (`@grpc/grpc-js`, `satori`) yalnızca Node tarafındadır, statik yayına girmez; düzeltmeleri Firebase 13 ve Vinext 1.4 ana sürüm geçişi ister.
- **Bulut kasası sağlamlaştırıldı.** Eski kod, istemcinin yazdığı adrese sunucu anahtarını gönderebiliyordu; artık adresler sabit, istek sayısı ve boyutu sınırlı. Fonksiyon canlıda **kurulu değil** (istek 404 döner), bu yüzden açık canlıda yaşanmadı.

## Doğrulama

- 292 birim testi, `typecheck`, `lint` ve `build` temiz. `functions/` ayrı derlendi, tip hatası yok.
- Tarayıcıda denenenler: 17 kayıt türünün eklenmesi, düzenleme, silme, geri alma, ödeme ve taksit, tahsilat, transfer ve bakiye, alışverişi bitirme, stok, alışkanlık, hedef, takvim, araç, arama, geçmiş, yedek alma ve yükleme, CSV, ICS, asistan ayarları, geri tuşu. 320, 375, 768 ve 1280 piksel; açık ve koyu tema. 2.500 kayıtla sayfa geçişleri 0,3 saniyenin altında (geliştirme sürümü).
- Üretim derlemesinde: sunucu kapalıyken açılış, çevrimdışı kayıt ve yeniden açılış, kısayolla form açma, yeni sürüm bildirimi ve geçişi.
- **Canlı site** (`51926c7` yayını) geçici profilli masaüstü Edge ile denendi: service worker etkin, 21 dosya önbellekte, tarayıcı kurulum engeli bildirmiyor, asistanla kayıt ve bağlantı kesikken açılış çalışıyor, konsolda hata yok. Önbellek ve güvenlik başlıkları doğru.
- **Gerçek ses:** Türkçe konuşma üretilip Chrome’un ses tanımasına verildi; 16 cümlenin 13’ü doğru kaydedildi veya yanıtlandı, kalan üçünde tanıma sözü yanlış ya da eksik yazdı. Whisper yolu gerçek kayıtla (16 kHz tek kanal WAV) denendi.
- **Bildirim:** hatırlatma, uygulama kapalı özeti, bir kez gösterme ve Türkçe sesli yanıt gerçek Chrome’da denendi. Uygulama kuruldu, açıldı ve kaldırıldı.
- **Gemini** canlıda gerçek istekle denendi; kota doluyken yerleşik motora geçti. **Ollama** sunucusuna bağlanıldı; makinede yüklü model olmadığından yanıt akışı aynı arayüzü taklit eden sunucuyla denendi.
- 320–1920 piksel arasında on genişlikte 21 sayfada taşma yok. Metin kontrastı üç renkte ve iki temada en az 4,5:1.
- **Dokunmatik tur:** Android kimliği ve gerçek dokunma olaylarıyla (360×740, klavye açıkken 360×430, yatay 740×360) sekmeler, form, asistan, onay, geri tuşu ve geri alma denendi. Çıkan üç kusur düzeltildi: ana sayfada alınan ürünün geri alınamaması, yatayda “Ekle” düğmesinin zeminde kaybolması, dar “Ekle” bağlantısı.
- **Bütün özellikler yayın derlemesinde yeniden denendi** (telefon ve bilgisayar genişliği, 39’ar adım): 17 kayıt türü, düzenleme, ödeme, tahsilat, hedef, stok, alışverişi bitirme, araç, bütçe, takvim, arama, silme, geri alma, yedek, CSV, ICS, 17 sayfa. Çıkan ciddi hata düzeltildi: bildirime dokunup sekme değiştirdikten sonra bir panel kapatılınca sayfa ham `/index.txt` dosyasına gidiyordu (`hooks/history.ts`). Bu hata `npm run dev` ile görünmez; gezinme değişikliklerini `npm run build` çıktısında dene.
- **Canlı veritabanı** girişsiz okuma, listeleme ve yazmayı 403 ile reddediyor.
- Hesap açma, çıkış, giriş ve misafir kayıtlarını taşıma yerel Auth emülatöründe denendi. Canlı Firestore’a yazma ve okuma, var olan isimsiz bir oturumla denendi.

## Denenmeyenler ve sınırlar

- Fiziksel Android veya iPhone üzerinde denenmedi; yukarıdaki ses, bildirim, kurulum ve dokunma denemeleri masaüstü Chrome’dadır.
- Firestore emülatör testi (`npm run test:firebase`) bu yenilemede çalıştırılmadı: Java 21+ ve emülatör dosyası gerekiyor. `firestore.rules` değişmedi.
- Hatırlatmalar uygulama açıkken gelir. Kapalıyken kesin hatırlatma için takvim aktarımı var; sunucudan push yok.
- Alan başına 3.000 kayıt, 850.000 karakter ve son 100 işlem. Garanti belgeleri bağlantı olarak tutulur, dosya yüklenmez.
- Yerleşik motor genel bir dil modeli değildir; anlamadığında işlem yapmaz ve örnek gösterir.

## Sıradaki adımlar

1. Uygulamayı gerçek bir Android ve iPhone’a kurup kısa bir deneme yapmak.
2. Bulut kasası isteniyorsa: Blaze planı, `functions:secrets:set`, `firebase deploy --only functions` (README’de).
3. Java 21+ olan bir makinede `npm run test:firebase`.

## Saklama notları

- Proje `dailyrota`, Firestore `europe-west1`. `lib/storage/firebase-config.ts` genel istemci ayarıdır, sır içermez.
- Canlı kontrol betikleri: `scripts/check-firebase-auth.mjs`, `scripts/smoke-firebase-live.mjs`. Çalıştırmadan önce kapsamlarını oku; geçici hesap açarlar.
- Eski `db/`, `app/api/` ve Sites manifesti korunur; istemci bunları çağırmaz.
