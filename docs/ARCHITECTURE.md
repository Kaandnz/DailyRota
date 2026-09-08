# Rota mimarisi

## İstemci ve kalıcı veri

React/Vinext sayfası statik export edilir. Beş ana yüzey `components/*-view.tsx`, ana gösterge paneli `components/dashboard.tsx`, navigasyon/komut/önizleme `components/daily-app.tsx` içindedir. Base UI/Shadcn primitive'leri erişilebilir diyalog, sekme, seçim ve form kontrolü sağlar. Tema ve mobil kırılımlar `app/globals.css` içindedir.

`hooks/use-rota.ts` ekranı, oturumu, devam eden işlemi ve kısa konuşma bağlamını yönetir. Firebase SDK `lib/storage/firebase.ts` ile sınırlıdır. Yeni oturumda boş alan açılır; demo veya eski yerel kayıt otomatik eklenmez.

Her kullanıcı için Firestore `workspaces/{uid}` belgesi:

```
{ schemaVersion: 1, version: integer, payload: JSON.stringify(State), updatedAt: serverTimestamp() }
```

Tek kullanıcı belgesi, küçük kişisel veri setinde ilişkili birden fazla kaydı atomik değiştirmeyi ve geri almayı kolaylaştırır. 850 KB / 3.000 kayıt sınırı kullanıcıya açık hata verir. Büyük veri seti için gelecek sürümde ayrı koleksiyonlara ve sunucu işlem katmanına geçilmeli; sınırı sessizce aşmaya çalışma. `payload` indekslenmez. Belgeler diğer kullanıcılara listelenemez.

Firebase kuralları sahiplik, üst seviye belge şeması, boyut, sunucu zamanı ve artan sürümü zorunlu kılar. İç JSON iş kuralları ortak uygulama motorunda doğrulanır; bu kurallar ayrı kullanıcıların verisini koruyan Firestore yetkilendirmesinin yerine geçmez. Hesap sahibi kendi belgesini değiştirebilir; başka kullanıcı verisine erişemez.

## İşlem yolu

1. Form veya asistan `Operation[]` üretir.
2. `needsConfirmation` çoklu, silme, ödeme, transfer, katkı, ≥5.000 TL oluşturma ve önemli finans değişikliklerini önizlemeye alır. Ollama'nın tüm yazım önerileri onaya gider.
3. Onay bekleyen öneri oluşturulduğu `version` ile tutulur. Arada veri değiştiyse eski onay uygulanmaz; yeni durumla yeniden komut gerekir.
4. Firestore transaction belgeyi yeniden okur. `performAction` sürümü ve onayı denetler; `applyOperations` kopyada çalışır. Sonraki işlem hatalıysa önceki işlemler de kaydedilmez.
5. Tüm kayıtlar ve bağlantılar doğrulanır. Değişen öğelerin önceki halleri işlem geçmişine yazılır; belge sürümü bir artar.
6. UI yalnız sunucu işlemi başarılı olduğunda “Kaydedildi” der. Farklı hesaba ait sonuçlar yok sayılır. Canlı abonelik sekmeler arasındaki değişiklikleri yansıtır.

E-posta kaydı misafir kullanıcıya `linkWithCredential` ile bağlanır; UID ve kayıtlar korunur. Var olan farklı hesaba giriş kayıtları birleştirmez: UI önce misafir yedeği ve açık geçiş onayı sunar. Oturum değişiminde veri, konuşma bağlamı, önizleme, editör ve ses işlemleri temizlenir.

## Model ve ses bağımsızlığı

`lib/assistant/parser.ts` ücretsiz Türkçe kuralları; `lib/assistant/providers.ts` değiştirilebilir `AssistantProvider` sözleşmesini içerir. Model yalnız niyet/işlem önerir; Firebase nesnesi veya yönetici anahtarı almaz. Kaydı, görev metnini ve notu talimat saymaması model isteminde belirtilir. Çıktı ayrıca motorla doğrulanır; bu tek başına modelin niyeti doğru anladığının garantisi değildir, bu yüzden önizleme zorunludur.

`lib/voice/speech.ts` tarayıcı tanıma yaşam döngüsü, PCM16 WAV ve Whisper HTTP adaptörünü kapsar. Geçici/interim metin çalıştırılmaz; son metin yalnız bir kez gönderilir. `hooks/use-voice.ts` mikrofonu, iptali, 60 saniyelik sınırı ve hesap değişiminde iptali yönetir. Mikrofon izni reddedilirse metinle devam edilir.

Destekleyen tarayıcılarda `document.modelContext` üzerinden günlük özet okuma ve komutu önizlemeye hazırlama araçları vardır. Kayıt yazımı görünür onayı atlamaz. Gerçek WebMCP tarayıcı bağlamı doğrulanmadı; sözleşme birim testi mevcuttur. Destek yoksa normal arayüz çalışır.

## Finans ve tekrarlar

Para kuruş tamsayısıdır. Hesap bakiyesi başlangıç + gelir − gider − çıkış transferi + giriş transferi ile hesaplanır. Transfer gelir/gider toplamını şişirmez. Hedefe ilerleme eklemek hesap hareketi üretmez.

Fatura/abonelik/borç ödeme işlemi gelir veya gideri oluşturup kaynak kayda bağlar; dönemi `paidDates` ile bir kez işler. Ay sonu tekrarları `anchorDay` ile 31 Ocak → 28 Şubat → 31 Mart zincirini korur. Tamamlanan tekrar eden görev bir sonraki öğeyi oluşturur. Aynı tamamlamayı aç/kapat yaparak kopyalar üretmek engellenir; geri alma her iki öğeyi birlikte düzeltir.

Son 100 işlem, değişen kayıtların önceki hallerini saklar. Geri alma sırayla çalışır; yeni işlemden sonra en yeni geri alınmamış kayıt hedeflenir. İçe aktarma/sıfırlama geçmişi değiştirir ve ayrı açık onay gerektirir.

## Eski Sites yolu

`db/`, `app/api/`, D1 migration ve `.openai/hosting.json` mevcut geçmiş mimariyi korur. API action route aynı `performAction` motoruna yönlendirilir. **Birincil Firebase istemcisi bu API'leri çağırmaz.** Kaynakların bulunması Sites üzerinde çalışan ikinci bir yayın olduğu anlamına gelmez. Kullanıcının seçimi Firebase'dir.
