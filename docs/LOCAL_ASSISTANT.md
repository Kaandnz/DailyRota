# Kendi modelin ve ses sunucun

Yerleşik Rota komut motoru kurulum olmadan ücretsiz çalışır. Aşağıdakiler isteğe bağlıdır; bulut uygulamasının çalışması bunlara bağlı değildir.

## Ollama

Ollama'yı kendi cihazına kurup donanımına uygun bir model indir. Örnek:

```sh
ollama pull qwen3:8b
OLLAMA_ORIGINS=https://dailyrota.web.app ollama serve
```

Önceden çalışan Ollama uygulamasını aynı portta ikinci kez başlatma; mevcut servisin izinli origin ayarını güncelle. Profil → Asistan & ses → Kendi modelim seç. Model adını indirdiğin adla eşleştir; aynı cihazdaysan adres `http://localhost:11434`.

Rota, Ollama `/api/chat` JSON arayüzünü `stream:false` ve `format:json` ile kullanır. Kişisel kayıtların seçtiğin model sunucusuna gönderilir. Yalnız kendi güvendiğin sunucuyu kullan. Telefonda `localhost` telefonun kendisini ifade eder; bilgisayarındaki modele erişmek için HTTPS ile erişilebilen kendi sunucu adresin gerekir. HTTP uzak sunucular reddedilir. Tarayıcı yerel ağ/karma içerik erişimini engelliyorsa metin komut motoruna geç veya kendi HTTPS proxy'ni yapılandır.

Kaynak: [Ollama chat API](https://docs.ollama.com/api/chat), [Ollama origin ve ağ ayarları](https://docs.ollama.com/faq).

## Whisper.cpp

Whisper.cpp'nin Türkçe destekleyen çok dilli bir modeliyle `whisper-server` kur. `.en` modelleri Türkçe için uygun değildir. Varsayılan beklenen adres `http://localhost:8080/inference`; Profil'den değiştirebilirsin.

Rota mikrofon kaydını mono 16 kHz PCM WAV'a dönüştürür ve `multipart/form-data` içinde `file`, `language=tr`, `response_format=json` gönderir. Sunucu `{ "text": "..." }` dönmelidir. Çapraz origin kullanımında `https://dailyrota.web.app` için CORS izni gerekir. Sunucuyu kimlik doğrulaması olmadan internete açma; uzak adres HTTPS olmalı.

Kaynak: [Whisper.cpp HTTP sunucusu](https://github.com/ggml-org/whisper.cpp/tree/master/examples/server).

## Sesli yanıt ve hatırlatma

Profil'deki sesli yanıt anahtarı tarayıcı `speechSynthesis` özelliğini açıp kapatır; Türkçe ses bulunması işletim sistemine bağlıdır. Asistan yanıtındaki ses kapatma düğmesi o anki okumayı durdurur.

Tarayıcı bildirim izni yalnız kullanıcı anahtarı açtığında istenir. Rota açıkken hatırlatır. Uygulama kapalıyken bildirim için ICS dosyasını telefon takvimine aktar; dış takvimin bildirim izinleri ayrıca açık olmalıdır.
