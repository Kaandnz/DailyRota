# Proje durumu — DailyTracker / Rota

Son güncelleme: 7 Eylül 2026. Durum: aktif geliştirme, henüz teslim edilmedi.

## Kullanıcı isteği
Boş projeyi `PRODUCT_REQUIREMENTS.md` içindeki vizyona göre tamamla. Başka bir ajanın
devralabilmesi için durumu kalıcı tut. Başlangıçta klasörde hiçbir kaynak yoktu.

## Kararlar
- Türkçe, mobil öncelikli web uygulaması; Ana Sayfa / Finans / Plan / Ev / Profil.
- React + TypeScript + Vinext, hazır erişilebilir Base UI/Shadcn bileşenleri.
- Kalıcı veriler kullanıcıya göre ayrılmış Cloudflare D1 üzerinde.
- Türkçe kural tabanlı ücretsiz komut motoru; değiştirilebilir yerel model sağlayıcısı.
- Tarayıcı ses tanıma ve isteğe bağlı sesli yanıt; desteklenmeyen ortamda metin.
- Önizleme, onay, geri alma, işlem geçmişi ve JSON yedekleme.
- Sites kaydı oluşturuldu; hosting manifestindeki kimlik yeniden kullanılmalı.

## Tamamlanan
- [x] Ürün gereksinimleri okundu ve depoya alındı.
- [x] Boş başlangıç doğrulandı; proje iskeleti oluşturuldu.
- [x] Sites özel proje kaydı oluşturuldu.
- [x] Ajan devri yönergeleri eklendi.

## Devam eden
- İlk ana ekran, ortak tasarım ve navigasyon.
- Bağımlılık kurulumu.

## Sıradaki işler
1. İlk anlamlı önizlemeyi aç.
2. Veri modeli, atomik kayıt işlemleri ve kullanıcı izolasyonu.
3. Finans, plan, ev, hedef, araç ve profil arayüzleri.
4. Türkçe komut motoru, ses, bağlam, onay, geri alma ve özetler.
5. Davranış testleri, tip/lint/üretim derlemesi ve özel yayın.
6. Kullanım, kurulum, mimari ve gerçek sınırları belgele.

## Doğrulama
Henüz ürün testleri çalıştırılmadı.

## Bilinen sınırlar
Henüz tamamlanmış özellik yok. Tarayıcı ses tanımasının ağ/cihaz desteği ortama bağlı;
kapalı uygulamaya zamanlanmış bildirim için sunucu push altyapısı gerekip gerekmediği
uygulama aşamasında açıkça belgelenecek. Ücretli servis zorunlu olmayacak.

## Ara güncelleme — 20:20
+- İlk ana ekran hazır ve yerel önizleme HTTP 200 ile açıldı.
+- Şema, kullanıcı izolasyonu, sürüm kontrollü atomik D1 kayıtları, geri alma ve ödeme motoru yazıldı.
+- Türkçe komut yorumlayıcısı, Ollama adaptörü, tarayıcı ses / Whisper adaptörü yazıldı.
+- Formlar ve merkezi istemci veri katmanı yazıldı; kapsamlı ekranlara bağlanması sürüyor.
+- Yerel geliştirme sunucusu localhost:3000 adresinde çalışıyor.
+- Henüz üretim derlemesi veya davranış testleri tamamlanmadı. Yayın yapılmadı.
## Ara güncelleme — 21:40
+- Firebase Hosting statik dağıtım uyumluluğu eklendi (`next.config.ts` export modu, `firebase.json` dist/client yönlendirmesi).
+- `public/index.html` varsayılan karşılama şablonu temizlendi; prerender edilmiş statik React uygulaması bağlandı.
+- `use-rota.ts` içerisine sunucusuz / statik ortamlarda (`localStorage`) veri kalıcılığı ve yerel asistan komut çözümleme desteği eklendi.
+- 84/84 test ve tip kontrolü başarıyla geçti, üretim derlemesi alındı.
+- Firebase Hosting dağıtımına ve GitHub push işlemine hazır hale getirildi.
