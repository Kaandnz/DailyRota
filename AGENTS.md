# DailyTracker / Rota — ajan devri

İşe başlamadan `docs/PROJECT_STATUS.md` ve `docs/PRODUCT_REQUIREMENTS.md` dosyalarını oku.
Her anlamlı aşamadan sonra PROJECT_STATUS dosyasını güncelle: tamamlananlar, devam eden iş,
test sonuçları, bilinen sınırlar ve sıradaki somut adım. Bitmeyen özelliği tamamlandı işaretleme.

Ürün Türkçe, mobil öncelikli kişisel yaşam yönetim merkezidir. Ücretli AI bağımlılığı ekleme.
Tüm değişiklikler doğrulanmış uygulama işlemlerinden geçmeli; model veritabanına erişemez.
Finans tutarlarını kuruş olarak sakla. Tarihleri Europe/Istanbul takvimine göre yorumla.
Her API uç noktasında kullanıcı sahipliğini kontrol et. Gerçek veriye örnek veri karıştırma.
Kritik/çoklu asistan işlemlerinde önizleme, geçmiş ve geri alma korunmalı.

Kullanıcı Firebase (dailyrota.web.app) ile devam edilmesini seçti. `.openai/hosting.json` eski Sites kaydını korur; yeni Sites yayını açma. Sites becerilerinin ilgili kurallarını bu kullanıcı kararıyla birlikte uygula. Firebase konsol ayarlarını kullanıcı kendisi yapacak; gerekli ayarı tarif et, konsol ayarı değiştirme.
Kullanıcı istemedikçe alt ajan başlatma. Kaynak dosyaları bu depoda tut.
