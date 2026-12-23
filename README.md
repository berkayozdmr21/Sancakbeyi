<div align="center">

<img src="docs/simge.png" width="112" alt="Sancakbeyi simgesi">

# Sancakbeyi

**Bir kale, bir avuç atlı ve bilinmeyen koca bir kıta. Gerisi kılıcının ucunda.**

Telefon ve tarayıcı için üç boyutlu atlı savaş ve fetih oyunu

<a href="https://github.com/user-attachments/assets/87419dd1-f38d-43f2-9ea0-a4ce5c63faa2"><img src="docs/oynanis.webp" width="800" alt="Oynanıştan kısa görüntüler"></a>

</div>

## Fragman

https://github.com/user-attachments/assets/87419dd1-f38d-43f2-9ea0-a4ce5c63faa2

## Oyun

Küçük bir uç beyliğinin başındasın. Köylerden asker topla, haritada ordunu yürüt, eşkıyayı dağıt, gözüne kestirdiğin kaleyi kuşat. Savaş başladığında kamera omzunun arkasına iner: atı sen sürer, kılıcı sen savurur, yayı sen gerersin.

| ![Meydan savaşı](docs/savas.jpg) | ![At üstünde okçuluk](docs/okcu.jpg) |
|:---:|:---:|
| **Meydan savaşı.** Yüzlerce asker, süvari hücumu, saf ve hilal düzeni | **At üstünde yay.** Ok yayının düşüşü ve atının hızı isabeti etkiler |
| ![Kale kuşatması](docs/kusatma.jpg) | ![Kale savunması](docs/savunma.jpg) |
| **Kuşatma.** Koçbaşını kapıya sür ya da surda gedik aç | **Savunma.** Kar altında, avluda son saf |

![Sefer haritası](docs/harita.jpg)

**Sefer haritası.** Kurgusal bir kıta, 43 kale ve şehir, 95 köy, 11 rakip beylik. Bir yere dokun ve oraya git.

## Neler var

- **Savaş:** kılıç, kargı, yay ve kalkan; ata binme ve inme; piyade, okçu ve süvariye ayrı emir; beş farklı düzen
- **Beylik:** asker toplama ve yükseltme, garnizon, yapılar, ulufe, erzak ve moral
- **Siyaset:** savaş ilanı, barış, ittifak, haraç, esir ve fidye
- **Ani olaylar:** boğazda pusu, gece baskını, düğün daveti, ordugâhta humma; her biri seçim isteyen 35 olay
- **Canlı dünya:** gece ve gündüz, dört mevsim, yağmur, kar ve sis
- **Üç zorluk:** Rahat, Dengeli, Acımasız
- **Dört grafik kademesi:** cihaza göre kendiliğinden seçilir, takılırsa çözünürlük düşer

## Bilgisayarda aç

[Node.js](https://nodejs.org) yeterli, kurulum gerekmez:

```bash
git clone https://github.com/berkayozdmr21/Sancakbeyi.git
cd Sancakbeyi
node tools/serve.mjs 5173
```

Sonra tarayıcıda <http://localhost:5173> adresini aç. Dövüşe hemen girmek için **Tek savaş**, asıl oyun için **Yeni sefer**.

## Kumanda

| Bilgisayar | Telefon | Ne yapar |
|---|---|---|
| W A S D | Sol kol | Atı sür, yürü |
| Fare | Boş alanda kaydır | Etrafa bak, nişan al |
| Sol tık | Büyük düğme | Vur; yayda basılı tut, bırakınca ok çıkar |
| Sağ tık | Kalkan düğmesi | Savun |
| Q | Silah düğmesi | Kılıç, yay, kargı |
| E | At düğmesi | Bin, in |
| F | Emir | Askerlere emir ver |
| Boşluk | Çift ok düğmesi | Zıpla |

## Telefona kur

<details>
<summary><b>Android</b></summary>

Android Studio kurulu olmalı. `JAVA_HOME` onun `jbr` klasörünü, `ANDROID_HOME` SDK klasörünü göstermeli.

```bash
npm install
npx cap sync android
cd android
./gradlew assembleDebug
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`

</details>

<details>
<summary><b>iPhone ve iPad</b> (Mac ve Xcode gerekir)</summary>

```bash
npm install
npx cap sync ios
npx cap open ios
```

Xcode'da *Signing & Capabilities* altında Apple hesabını seç, telefonu bağla ve çalıştır. iOS sürümü henüz gerçek cihazda denenmedi.

</details>

## Nasıl yapıldı

Oyun [Three.js](https://threejs.org) ve WebGL 2 ile düz JavaScript modülleri olarak yazıldı; derleme adımı yok. [Capacitor](https://capacitorjs.com) aynı kodu Android ve iOS uygulamasına sarar. Modeller, dokular, harita ve sesler hazır paketlerden değil, bu depodaki betiklerden ve koddan üretilir.

| Yer | İçinde ne var |
|---|---|
| `www/js/battle.js` | Savaş, asker yapay zekâsı, fizik |
| `www/js/campaign.js` | Sefer, ekonomi, rakip beylikler |
| `www/js/events.js` | Ani olaylar |
| `www/js/map.js`, `terrain.js`, `castle.js` | Harita, arazi, kaleler |
| `www/js/ui.js`, `hud.js` | Pencereler ve savaş göstergeleri |
| `tools/` | Model, doku, harita ve simge üreten betikler |

## Lisans

[Apache 2.0](LICENSE). Three.js [MIT](www/vendor/LICENSE), Alegreya Sans ve Alegreya SC yazı tipleri [SIL Open Font](www/fonts/LICENSE-alegreya-sans) lisanslıdır.
