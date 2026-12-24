(() => {
  // ---------- geometry ----------
  const R = 6371000, rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const dest = ([lat, lng], brg, d) => {
    const a = rad(lat), b = rad(lng), t = rad(brg), dr = d / R;
    const la = Math.asin(Math.sin(a) * Math.cos(dr) + Math.cos(a) * Math.sin(dr) * Math.cos(t));
    const lo = b + Math.atan2(Math.sin(t) * Math.sin(dr) * Math.cos(a), Math.cos(dr) - Math.sin(a) * Math.sin(la));
    return [deg(la), deg(lo)];
  };
  const hav = (p, q) => {
    const dl = rad(q[0] - p[0]), dn = rad(q[1] - p[1]);
    const h = Math.sin(dl / 2) ** 2 + Math.cos(rad(p[0])) * Math.cos(rad(q[0])) * Math.sin(dn / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const length = pts => pts.reduce((s, p, i) => i ? s + hav(pts[i - 1], p) : 0, 0);

  // Straight-line shape whose length × f ≈ target. f = how much longer real paths are.
  const shape = (s, target, brg, type, f) => {
    const straight = target / f;
    if (type === 'back') return [s, dest(s, brg, straight / 2), s];
    if (type === 'one') return [s, dest(s, brg, straight)];
    const n = 4, r = straight / (n * 2 * Math.sin(Math.PI / n));
    const c = dest(s, brg, r), pts = [s];
    for (let k = 1; k < n; k++) pts.push(dest(c, brg + 180 + k * 360 / n, r));
    pts.push(s);
    return pts;
  };

  // ---------- routing (works where the page may reach the routing server) ----------
  const ROUTER = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot/';
  let routerOk = true;
  const route = async pts => {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 9000);
    try {
      const url = ROUTER + pts.map(p => p[1].toFixed(6) + ',' + p[0].toFixed(6)).join(';') + '?overview=full&geometries=geojson';
      const res = await fetch(url, { signal: ctl.signal });
      if (!res.ok) throw new Error('http ' + res.status);
      const j = await res.json();
      const r0 = j.routes && j.routes[0];
      if (!r0) throw new Error('no route');
      return { dist: r0.distance, line: r0.geometry.coordinates.map(c => [c[1], c[0]]) };
    } finally { clearTimeout(tm); }
  };

  // ---------- state ----------
  const $ = id => document.getElementById(id);
  const PLACES = [
    { name: 'GBK, Pintu 1', at: [-6.2185712, 106.7986774] },
    { name: 'Monas', at: [-6.1753924, 106.8271528] }
  ];
  const PRESETS = { steps: [5000, 7000, 10000, 15000], km: [3, 5, 8, 10] };
  const st = { start: PLACES[0].at, startName: PLACES[0].name, brg: 90, last: null };
  const store = {
    get(k, d) { try { const v = localStorage.getItem('rute-langkah.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('rute-langkah.' + k, JSON.stringify(v)); } catch {} }
  };
  const val = name => document.querySelector('input[name=' + name + ']:checked').value;
  const stride = () => (Math.min(230, Math.max(100, +$('height').value || 165)) / 100) * 0.413;
  const targetM = () => {
    const v = Math.max(0, +String($('target').value).replace(',', '.') || 0);
    return val('unit') === 'km' ? v * 1000 : v * stride();
  };
  const factor = type => store.get('f.' + type, type === 'one' ? 1.3 : 1.25);
  const note = t => { $('note').textContent = t; };
  const fmt = n => n.toLocaleString('id-ID');

  // ---------- map ----------
  const map = L.map('map', { zoomControl: true, attributionControl: true }).setView(st.start, 15);
  let tilesSeen = false;
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '© OpenStreetMap'
  }).on('tileload', () => { tilesSeen = true; $('map').classList.remove('notiles'); })
    .on('tileerror', () => { if (!tilesSeen) $('map').classList.add('notiles'); })
    .addTo(map);
  const icon = cls => L.divIcon({ className: '', html: '<div class="' + cls + '"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });
  const startMk = L.marker(st.start, { icon: icon('pin'), keyboard: false }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  const ro = new ResizeObserver(() => map.invalidateSize());
  ro.observe($('map'));

  const setStart = (at, name) => {
    st.start = at; st.startName = name || (at[0].toFixed(5) + ', ' + at[1].toFixed(5));
    startMk.setLatLng(at);
    $('startLbl').textContent = 'Mulai dari: ' + st.startName;
    document.querySelectorAll('#places button').forEach(b => b.classList.toggle('on', b.textContent === name));
  };
  map.on('click', e => { setStart([e.latlng.lat, e.latlng.lng]); generate(false); });

  // ---------- UI builders ----------
  const drawPresets = () => {
    const u = val('unit');
    $('unitLbl').textContent = u === 'km' ? 'km' : 'langkah';
    $('presets').innerHTML = PRESETS[u].map(v => '<button type="button" data-v="' + v + '">' + fmt(v) + (u === 'km' ? ' km' : '') + '</button>').join('');
  };
  $('presets').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    $('target').value = b.dataset.v; generate(false);
  });
  $('places').innerHTML = PLACES.map((p, i) => '<button type="button" data-i="' + i + '">' + p.name + '</button>').join('');
  $('places').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const p = PLACES[+b.dataset.i]; setStart(p.at, p.name); map.setView(p.at, 15); generate(false);
  });
  document.querySelectorAll('input[name=unit]').forEach(r => r.addEventListener('change', () => {
    // convert the current value to the new unit so the goal stays the same
    const u = val('unit'), cur = +String($('target').value).replace(',', '.') || 0;
    $('target').value = u === 'km' ? (cur * stride() / 1000).toFixed(1) : String(Math.round(cur * 1000 / stride() / 100) * 100);
    drawPresets();
  }));
  const showStride = () => { $('strideLbl').textContent = 'Panjang langkah ' + stride().toFixed(2).replace('.', ',') + ' m, jadi 1 km ≈ ' + fmt(Math.round(1000 / stride())) + ' langkah.'; };
  $('height').addEventListener('input', showStride);

  // ---------- output ----------
  const gmUrl = pts => {
    const ll = p => p[0].toFixed(6) + ',' + p[1].toFixed(6);
    const p = new URLSearchParams({ api: '1', origin: ll(pts[0]), destination: ll(pts[pts.length - 1]), travelmode: 'walking' });
    const mid = pts.slice(1, -1);
    if (mid.length) p.set('waypoints', mid.map(ll).join('|'));
    return 'https://www.google.com/maps/dir/?' + p.toString();
  };
  const render = r => {
    layer.clearLayers();
    L.polyline(r.line, { color: '#ff4d1a', weight: 6, opacity: .9, dashArray: r.routed ? null : '10 8' }).addTo(layer);
    r.pts.slice(1, -1).forEach(p => L.marker(p, { icon: icon('wp'), keyboard: false }).addTo(layer));
    if (r.type === 'one') L.marker(r.pts[r.pts.length - 1], { icon: icon('pin end'), keyboard: false }).addTo(layer);
    map.fitBounds(L.latLngBounds(r.line.concat([st.start])), { padding: [30, 30] });
    const steps = Math.round(r.dist / stride());
    $('sKm').textContent = (r.dist / 1000).toFixed(2).replace('.', ',');
    $('sSteps').textContent = fmt(Math.round(steps / 10) * 10);
    $('sMin').textContent = fmt(Math.round(r.dist / 1000 / 4.8 * 60));
    $('gm').href = gmUrl(r.pts);
    $('out').hidden = false;
    $('cal').hidden = r.routed;
    note(r.routed
      ? 'Rute mengikuti jalan dan jalur pejalan kaki. Klik peta untuk memindahkan titik mulai.'
      : 'Garis putus-putus adalah perkiraan: jalannya diatur Google Maps saat dibuka. Kalau jarak di Google Maps meleset, masukkan angkanya di bawah supaya rutenya disesuaikan.');
  };

  // ---------- generate ----------
  let busy = 0;
  const generate = async newDir => {
    const T = targetM();
    if (T < 300) { note('Targetnya terlalu kecil. Coba minimal 500 langkah atau 0,5 km.'); return; }
    if (T > 60000) { note('Targetnya terlalu jauh untuk satu rute. Coba di bawah 60 km.'); return; }
    const type = val('type');
    const d = $('dir').value;
    if (d !== 'rand') st.brg = +d; else if (newDir || st.brg == null) st.brg = Math.random() * 360;
    const job = ++busy;
    $('go').disabled = true; $('go').textContent = 'Menyusun rute…';
    let f = factor(type), best = null;
    try {
      if (routerOk) {
        for (let i = 0; i < 3; i++) {
          const pts = shape(st.start, T, st.brg, type, f);
          const r = await route(pts);
          if (job !== busy) return;
          const cand = { pts, line: r.line, dist: r.dist, routed: true, type, straight: length(pts) };
          if (!best || Math.abs(cand.dist - T) < Math.abs(best.dist - T)) best = cand;
          f = Math.min(2.5, Math.max(1, r.dist / cand.straight));
          if (Math.abs(r.dist - T) / T < 0.04) break;
        }
        store.set('f.' + type, f);
      }
    } catch (err) {
      routerOk = false;
    }
    if (job !== busy) return;
    if (!best) {
      const pts = shape(st.start, T, st.brg, type, f);
      best = { pts, line: pts, dist: length(pts) * f, routed: false, type, straight: length(pts) };
    }
    st.last = best;
    render(best);
    $('go').disabled = false; $('go').textContent = 'Buat rute';
  };

  $('form').addEventListener('submit', e => { e.preventDefault(); generate(true); });
  $('again').addEventListener('click', () => { if ($('dir').value !== 'rand') { $('dir').value = 'rand'; } generate(true); });
  document.querySelectorAll('input[name=type]').forEach(r => r.addEventListener('change', () => generate(false)));
  $('dir').addEventListener('change', () => generate(false));

  $('fit').addEventListener('click', () => {
    const real = +String($('real').value).replace(',', '.');
    const r = st.last;
    if (!r || !(real > 0)) { note('Masukkan jarak dari Google Maps dalam km, misalnya 5,6.'); return; }
    const f = Math.min(2.5, Math.max(1, real * 1000 / r.straight));
    store.set('f.' + r.type, f);
    $('real').value = '';
    generate(false);
  });

  // ---------- start point: search, coordinates, my location ----------
  const parseCoords = s => {
    const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || s.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
    if (!m) return null;
    const a = [+m[1], +m[2]];
    return Math.abs(a[0]) <= 90 && Math.abs(a[1]) <= 180 ? a : null;
  };
  const search = async () => {
    const q = $('q').value.trim(); if (!q) return;
    const c = parseCoords(q);
    if (c) { setStart(c); map.setView(c, 15); generate(false); return; }
    note('Mencari tempat…');
    try {
      const res = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=id&q=' + encodeURIComponent(q));
      const j = await res.json();
      if (!j.length) { note('Tempat itu tidak ketemu. Coba nama lain, atau tempel koordinat dari Google Maps.'); return; }
      const at = [+j[0].lat, +j[0].lon];
      setStart(at, j[0].display_name.split(',').slice(0, 2).join(','));
      map.setView(at, 15); generate(false);
    } catch {
      note('Pencarian nama tempat tidak bisa dipakai di halaman ini. Tempel koordinat atau link Google Maps yang berisi koordinat, misalnya -6.2185, 106.7987.');
    }
  };
  $('qBtn').addEventListener('click', search);
  $('q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
  $('locBtn').addEventListener('click', () => {
    if (!navigator.geolocation) { note('Browser ini tidak bisa membaca lokasi.'); return; }
    note('Membaca lokasimu…');
    navigator.geolocation.getCurrentPosition(
      p => { const at = [p.coords.latitude, p.coords.longitude]; setStart(at, 'Lokasi saya'); map.setView(at, 15); generate(false); },
      () => note('Lokasi tidak bisa dibaca di sini. Pilih tempat, klik peta, atau tempel koordinat.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  // ---------- GPX ----------
  const inFrame = (() => { try { return window.self !== window.top; } catch { return true; } })();
  if (inFrame) $('gpx').textContent = 'Salin GPX';
  $('gpx').addEventListener('click', async () => {
    const r = st.last; if (!r) return;
    const pts = r.line.map(p => '<trkpt lat="' + p[0].toFixed(6) + '" lon="' + p[1].toFixed(6) + '"></trkpt>').join('');
    const gpx = '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Rute langkah" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Rute ' + (r.dist / 1000).toFixed(1) + ' km</name><trkseg>' + pts + '</trkseg></trk></gpx>';
    if (!inFrame) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
      a.download = 'rute-' + (r.dist / 1000).toFixed(1) + 'km.gpx';
      document.body.appendChild(a); a.click(); a.remove();
      return;
    }
    try { await navigator.clipboard.writeText(gpx); $('gpx').textContent = 'GPX tersalin'; setTimeout(() => { $('gpx').textContent = 'Salin GPX'; }, 2000); }
    catch { note('GPX tidak bisa disalin di sini.'); }
  });

  // ---------- boot ----------
  drawPresets(); showStride(); setStart(PLACES[0].at, PLACES[0].name);
  generate(false);
})();
