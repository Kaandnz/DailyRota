# Rota · DailyTracker

Türkçe, mobil öncelikli kişisel yaşam yönetim merkezi. Finans, planlar, alışveriş, ev stokları, hedefler, alışkanlıklar, araç ve notlar aynı alanda; sesli ve yazılı komutlar gerçek kayıtlara dönüşür.

**Uygulama:** https://dailyrota.web.app

**Ajan devri:** [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md). Başka bir ajan önce bu dosyayı, ardından [ürün gereksinimlerini](docs/PRODUCT_REQUIREMENTS.md) ve [kapsam/kanıt matrisini](docs/REQUIREMENTS_MATRIX.md) okumalı.

## Kullanım

1. Uygulamayı aç. Boş bir misafir alanıyla başlarsın. Profil → Tercihler’den ücretsiz hesap oluşturarak bu alandaki kayıtlarını e-postana bağla; başka cihazdan aynı hesapla giriş yapabilirsin.
2. `+ Hızlı ekle` ile kayıt oluştur veya mikrofon/yazı alanını kullan: “450 TL market harcadım”, “Yarın saat 3’te dişçi randevum var”, “Kahve bitti”.
3. Çoklu, yüksek tutarlı veya geçmişi etkileyen işlemlerde önizlemeyi kontrol et. “Tamam” de veya Onayla’ya bas. “Geri al” son işlemi geri çevirir.
4. Profil → Verilerim’den JSON yedeğini indir. Eski sürümün tarayıcı kayıtları varsa aynı bölümden önce indirip ardından onayla içe aktarabilirsin; eski kopya otomatik silinmez.
5. Uygulama kapalıyken hatırlatma için Profil → Tercihler’den takvimi ICS olarak telefon takvimine aktar.

Örnek veriler yalnızca kullanıcı isteyince ve boş alana yüklenir; görünür biçimde işaretlenir. Misafir oturumu bu tarayıcıya bağlıdır: tarayıcı verilerini temizlemeden önce hesap oluştur veya yedek al.

## Geliştirme

Node 22.13+ ve npm gerekir. Kilit dosyası depodadır.

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run lint
npm run build
```

Vinext statik export çıktısı `dist/client` dizinidir. Firebase Hosting bunu sunar. Uygulama doğrudan Firebase Auth + Firestore SDK kullanır; Firebase yayını `/api/*` sunucusu gerektirmez. Kaynakta tutulan D1/API kodu eski Sites seçeneğidir ve birincil Firebase yolunda kullanılmaz.

## Firebase kurulumu ve yayın

Mevcut hedef `dailyrota` projesi. Web uygulaması public SDK ayarı `lib/storage/firebase-config.ts` içindedir; bu ayar bir sunucu sırrı değildir. Gerçek veri erişimi `firestore.rules` ile kullanıcı UID'sine kısıtlanır. Servis hesabı veya yönetici anahtarı tarayıcıya konmaz.

- Firebase Console → Authentication → Sign-in method: Email/Password ve Anonymous etkin olmalı. Email link, Identity Platform yükseltmesi veya ücretli AI gerekmez.
- Firestore `(default)` oluşturulmuş durumda, bölge `europe-west1`.
- Kendi projen için `.firebaserc` ve public SDK config'i değiştir; Auth alan adlarını kendi yayınınla eşleştir.
- Firebase CLI ile kendi hesabında giriş yaptıktan sonra:

```sh
npm run build
firebase deploy --only firestore:rules,firestore:indexes,hosting --project dailyrota
```

Kullanıcı bu görevde Firebase konsol ayarlarını kendisi üstlendi; sonraki ajan konsol üzerinde değişiklik yapmak yerine gereken ayarı açıkça tarif etmeli.

## Veri ve güvenlik testleri

```sh
npm test
npm run typecheck
npm run lint
firebase emulators:exec --only firestore,auth --project demo-rota 'npm run test:firebase'
```

Firebase CLI ve Java 21+ gerekir. Bu makinede varsayılan Java 17 olduğu için emülatörü şu şekilde başlat:

```sh
PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH firebase emulators:exec --only firestore,auth --project demo-rota 'npm run test:firebase'
```

Emülatör testleri üretim verilerine dokunmaz: ayrı kullanıcı erişimi, yetkisiz listeleme, yazım biçimi, aynı sürümden eşzamanlı yazma, çevrimdışı kontrolü, misafir/e-posta geçişi, ödeme ve geri alma sınanır. `scripts/check-firebase-auth.mjs` canlı Auth'u **tek geçici hesap oluşturup silerek** doğrular; e-posta göndermez, belge okumaz/yazmaz.

## Ücretsiz asistan ve ses

Varsayılan Rota komut motoru istemcide çalışır; API anahtarı ve ücretli model gerektirmez. Türkçe günlük niyetleri kurallarla yorumlar; belirsiz istek işlem oluşturmaz. Genel amaçlı bir dil modeli olduğu iddia edilmez.

Profil → Asistan & ses bölümünde Ollama seçilerek kendi cihazındaki/ağındaki açık model kullanılabilir. Örnek model `qwen3:8b`; donanımına uygun bir model seçebilirsin. Model değiştirildiğinde finans/plan/ev katmanını yeniden yazmak gerekmez. Model önerileri aynı doğrulayıcıdan ve kullanıcı önizlemesinden geçer.

Tarayıcı ses tanıması `tr-TR` ile çalışır; destek/izin/ağ durumu tarayıcıya bağlıdır. Bazı tarayıcılar sesi kendi servislerine gönderir. Metin alanı her zaman alternatif olarak sunulur. Yerel ses için Whisper.cpp sunucusunun `/inference` adresi yapılandırılabilir; kayıt mono 16 kHz WAV'a çevrilir. Sağlayıcı kurulumu için [docs/LOCAL_ASSISTANT.md](docs/LOCAL_ASSISTANT.md).

## Sınırlar

- Bulut okuma/yazma internet gerektirir; hata veya çevrimdışı durumunda yazım başarı sayılmaz. Misafir hesabı temizlenmiş tarayıcıdan geri getirilemez; e-posta hesabı veya yedek kullan.
- Alan başına 3.000 kayıt, son 100 işlem ve 850 KB belge sınırı vardır. Kayıt dolduğunda açık hata verir; veriyi sessizce atmaz.
- İçe aktarma mevcut alanı ve geçmişi değiştirir; sıfırlama tüm alanı boşaltır. İkisi de onay ister ve geri alınamaz.
- Hedef ilerlemesi hesap bakiyesini değiştirmez. Araç/ev işlemleri kayıt ve hatırlatma takibidir; bankaya veya resmi kuruma otomatik işlem gönderilmez.
- Garanti belgeleri bağlantı olarak tutulur; bu sürüm dosya barındırma servisi içermez.
- Uygulama açıkken tarayıcı bildirimi, kapalıyken dış takvime ICS aktarımı kullanılır. Takvime aktarılan dosya canlı senkronizasyon değildir; değişikliklerde yeniden aktarılır.
- Gerçek mikrofon/yerel model kurulumu cihaza bağlıdır. Otomatik testler ses protokolünü ve model adaptörünü sınar; gerçek mikrofon denemesi yapılmış gibi değerlendirilmemeli.

## Mimari

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), katmanları, veri akışını, onay/geri alma kurallarını ve sağlayıcı değiştirmeyi açıklar.
