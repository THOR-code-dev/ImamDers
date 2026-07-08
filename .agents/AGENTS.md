# Proje Kuralları ve Geliştirme Yönergeleri

Bu dosya, projede yapılacak geliştirmeler ve canlıya güncelleme gönderimi (EAS Update) süreçlerinde uyulması gereken kritik kuralları içerir.

## 1. Canlı Güncelleme ve EAS Ayarları
* **EAS Update Şubesi:** Bu projede canlı uygulamalar (EAS preview kanalı) **`master`** şubesiyle eşleşmiştir. Bu nedenle güncellemeler canlıya gönderilirken `--branch main` **kesinlikle kullanılmamalı**, her zaman **`--branch master`** parametresi kullanılmalıdır.
* **Ortam Değişkeni (Polyfill):** Metro-config paketinin Node v18 üzerinde `toReversed` hatası vermemesi için EAS Update derlemesi öncesinde Powershell ortamında `NODE_OPTIONS` değişkeni setlenerek komut çalıştırılmalıdır:
  `$env:NODE_OPTIONS="--require D:/projeler/ImamDers/polyfill.js"`

## 2. Çalıştırma Yöntemi (Local Runner)
* Metro Bundler başlatılırken varsayılan `npx expo start` komutu uyumluluk sorunlarına neden olmaktadır. Projeyi yerelde çalıştırırken her zaman `npm start` (yani `node expo-runner.js start`) komutu tercih edilmelidir.

## 3. Terminoloji Kuralı
* Arayüzlerde ve kullanıcılara dönük tüm metinlerde:
  * **"öğretmen"** / **"Öğretmen"** terimleri -> **"hoca"** / **"Hoca"**
  * **"öğrenci"** / **"Öğrenci"** terimleri -> **"talebe"** / **"Talebe"** (ve Türkçe ek çekimleri) olarak kullanılmalıdır.

## 4. Agent Rules
* Her zaman türkçe konuş.
