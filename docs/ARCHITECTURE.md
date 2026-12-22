# Rota mimarisi

## Katmanlar

| Klasör | Görev |
| --- | --- |
| `app/` | Tek statik sayfa, meta bilgiler, stiller (`app/styles/`) |
| `components/` | Ekranlar: `app.tsx` kabuk, `home`, `finance`, `plan`, `house`, `profile`, `assistant`; `ui/` ortak parçalar |
| `hooks/` | React ile çekirdek arasındaki köprü: durum, yönlendirme, ses, bildirim, kurulum |
| `lib/core/` | Arayüzden ve Firebase’den bağımsız kurallar: işlem motoru, doğrulama, tarih, tutar, özetler |
| `lib/storage/` | Cihaz deposu, birleştirme, eşitleme, Firebase |
| `lib/assistant/` | Türkçe komut motoru ve model bağdaştırıcıları |
| `functions/` | İsteğe bağlı bulut kasası (Cloud Function) |

Arayüz Base UI’ın biçimsiz bileşenleri ve düz CSS ile yazıldı; hazır tema veya CSS çerçevesi yoktur. Renkler `app/styles/base.css` içinde açık ve koyu tema için tanımlıdır. Zemin nötrdür; `--hero` üst alanı, yan menüyü ve ana düğmeleri, `--route` rota çizgisini, mikrofonu ve seçili olanı boyar. Çam (yeşil ve turuncu) varsayılandır; Erik ve Grafit Profil’den seçilir, tercih cihazda durur. 900 pikselden geniş ekranda yan menü, üst komut çubuğu ve paneller kullanılır; `Split` bileşeni listeyi sola, özeti sağa koyar.

Sayfalar adres çubuğundaki `#/finance/payments` biçiminde tutulur (`hooks/use-route.ts`). `hooks/use-back.ts` açık panel varken Android geri tuşunun önce paneli kapatmasını sağlar.

## Kayıtlar: önce cihaz

`RotaStore` (`lib/storage/store.ts`) uygulamanın tek veri kaynağıdır.

1. Her işlem anında bellekte uygulanır ve IndexedDB’ye yazılır (`device.ts`). Ekran sunucuyu beklemez.
2. Oturum varsa değişiklik kısa bir gecikmeyle Firestore’a eşitlenir. Bağlantı yoksa bekler, gelince gönderir.
3. Başka cihaz aynı anda yazdıysa üç yönlü birleştirme yapılır (`merge.ts`): son görülen ortak hâl, sunucudaki ve cihazdaki hâl alan alan karşılaştırılır. Aynı dönemin ödemesi iki cihazda yapıldıysa tek sayılır.
4. Sekmeler `BroadcastChannel` ile, cihazlar Firestore aboneliğiyle birbirini görür.

`state.version` yalnızca cihazın sayacıdır ve bekleyen önizlemenin eskiyip eskimediğini anlamaya yarar. Sunucudaki sürüm `base.version` içindedir.

Hesapsız kullanımda bulutta hiçbir şey açılmaz; kayıtlar `cihaz` adlı yerel alanda durur. Hesap açılınca bu kayıtlar hesaba taşınır, girişte taşınıp taşınmayacağı sorulur. Eski sürümün isimsiz Firebase oturumları kendi alanlarıyla eşitlenmeye devam eder.

### Firestore belgesi

`workspaces/{uid}` = `{ schemaVersion: 1, version, payload: JSON.stringify(State), updatedAt }`

Kurallar (`firestore.rules`) sahipliği, biçimi, 850.000 karakter sınırını ve sürümün birer artmasını zorunlu kılar; silmeye izin vermez. İç kurallar uygulama motorunda doğrulanır. Bir alan en fazla 3.000 kayıt tutar.

## İşlem yolu

Form da asistan da aynı `Operation[]` listesini üretir.

1. `needsConfirmation` çoklu işlemleri, silme, ödeme, transfer, hedef katkısı, 5.000 TL ve üzeri kayıtları önizlemeye alır. Modellerden gelen her öneri önizlemeye gider.
2. `performAction` sürümü ve onayı denetler; `applyOperations` kopya üzerinde çalışır. Biri hatalıysa hiçbiri uygulanmaz.
3. Bütün kayıtlar ve bağlantılar doğrulanır, önceki hâller son 100 işlemlik geçmişe yazılır.
4. Bildirimdeki “Geri al” yalnızca sunulduğu işlemi geri alır; araya başka işlem girdiyse reddedilir.

## Asistan

`lib/assistant/parser.ts` ücretsiz ve çevrimdışı Türkçe motorudur:

- `core/phrase.ts` metinden parça çıkarır, yazıyla söylenen tutarları rakama çevirir, fiili yalın hâle getirir.
- `core/when.ts` gün, saat, tekrar ve hatırlatma süresini okur (“haftaya salı 14:30”, “3’ü çeyrek geçe”, “her ayın 5’inde”). Geçmiş anlatımda günleri geriye doğru yorumlar.
- `answers.ts` soruları yalnızca okuyarak yanıtlar. Model seçili olsa da kayıtlardan yanıtlanabilen soru önce buraya sorulur.
- `match.ts` ek almış kayıt adlarını bulur; kararsızsa sorar, tahmin etmez.
- `purchase.ts` ürün ürün anlatılan alışverişi, `setup.ts` hesap, borç, maaş ve faturaların bir arada anlatıldığı ilk kurulumu çözer.
- Fiil sonda olduğundan, fiilsiz parçalar sonrakine eklenerek cümle isteklere bölünür. Parçalardan biri bile anlaşılmazsa bölme uygulanmaz.

Ses tanıma virgül koymadığı için “kuaför var peynir lazım” gibi dizilerde fiil sonları da ayraç sayılır.

`proposal.ts` model yanıtını doğrulamadan önce düzeltir (örneğin `dueDate` → `date`, uydurma kategori), bilinmeyen işlemleri reddeder. `providers.ts` Gemini, Ollama, kendi sıran ve bulut kasası bağdaştırıcılarını içerir. Buluttaki modellere not içerikleri ve e-posta gönderilmez; hiçbir model veritabanına erişemez. Seçili model yanıt vermezse komut yerleşik motorla yorumlanır ve bu kullanıcıya söylenir.

`lib/voice/speech.ts` tarayıcı ses tanımasını ve whisper.cpp bağlantısını yönetir. Ara metinler çalıştırılmaz, yalnızca son metin gönderilir.

## PWA

`scripts/build.mjs` derlemeden sonra çıktı dosyalarını listeleyip `scripts/sw.template.js` ile `dist/client/sw.js` üretir. Sürüm, dosya içeriklerinin özetidir.

- Sayfa ve dosyalar önbellekten açılır; `/api/` ve Firebase yolları her zaman ağa gider.
- Yeni sürüm arkada iner, kullanıcı “Yenile” deyince ya da bütün sekmeler kapanınca geçer.
- Hatırlatmalar uygulama açıkken `hooks/use-reminders.ts` ile gelir. Destekleyen tarayıcılarda (kurulu Chrome/Edge) uygulama kapalıyken günde bir özet gösterilebilir; zamanını tarayıcı seçer. Kesin hatırlatma için takvim aktarımı vardır.

## Para ve tekrarlar

Tutarlar kuruş cinsinden tam sayıdır. Hesap bakiyesi: başlangıç + gelir − gider ± transfer. Transferler gelir veya gider sayılmaz. Ödeme, ilgili gelir ya da gideri oluşturup kaynak kayda bağlar ve dönemi `paidDates` ile bir kez işler. `anchorDay`, ay sonu tekrarlarının 31 Ocak → 28 Şubat → 31 Mart diye sürmesini sağlar.

Günlük pay: aylık bütçeden dünkü güne kadarki gider ve ay sonuna kadar bekleyen ödemeler düşülür, kalan günlere bölünür.

## Bulut kasası

`functions/src/` oturum jetonunu doğrular, kişi başı istek sayısını ve istem boyutunu sınırlar, sağlayıcı sırasını dener. İstemcinin gönderdiği adres kullanılmaz; anahtarlar yalnızca koddaki sabit adreslere gider.

## Eski Sites yolu

`db/`, `app/api/`, D1 göçleri ve `.openai/hosting.json` eski mimariyi korur. Firebase istemcisi bu API’leri çağırmaz.
