# Rute langkah

Perencana rute jalan kaki dari target langkah atau jarak. Pilih titik mulai, pilih jenis rute (memutar, pulang-pergi, satu arah), lalu halaman menggambar rute di peta, menghitung jarak, langkah dan waktu, dan membuka rutenya di Google Maps.

- Peta: Leaflet + OpenStreetMap
- Rute jalan kaki: OSRM (routing.openstreetmap.de, profil foot); kalau server routing tidak bisa dihubungi, rute dibuat sebagai perkiraan dan jalannya diatur Google Maps
- Pencarian tempat: Nominatim
- Langkah = jarak ÷ (tinggi badan × 0,413)

Terinspirasi dari aplikasi StepRoute (React Native). Kode ini ditulis ulang dari nol untuk web statis, tanpa build step: cukup `index.html`, `app.js`, `style.css`, siap untuk GitHub Pages.
