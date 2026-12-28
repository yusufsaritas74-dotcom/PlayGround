/* ŞANTİYE — İzometrik şantiye çizimi (Canvas 2D) */
(function () {
  'use strict';
  const D = window.SantiyeData;
  const { clamp, lerp, smooth } = D;

  // ── İzometrik dünya sabitleri ────────────────────────────────
  const TW = 58, TH = 29, OX = 520, OY = 326;
  const CX = 525, CY = 386;
  const X0 = 3.15, X1 = 8.25, Y0 = 2.55, Y1 = 7.25;
  const ROAD_X = 10.48;

  const P = (x, y, z) => [OX + (x - y) * (TW / 2), OY + (x + y) * (TH / 2) - (z || 0)];

  // ── Renk yardımcıları ────────────────────────────────────────
  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgb(arr, a) {
    return `rgba(${Math.round(arr[0])},${Math.round(arr[1])},${Math.round(arr[2])},${a == null ? 1 : a})`;
  }
  function mix(c1, c2, t) {
    const a = hexToRgb(c1), b = hexToRgb(c2);
    return `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
  }
  function shade(hex, amt) {
    const c = hexToRgb(hex);
    const t = amt < 0 ? 0 : 255, k = Math.abs(amt);
    return rgb([lerp(c[0], t, k), lerp(c[1], t, k), lerp(c[2], t, k)]);
  }
  function rgba(hex, a) { return rgb(hexToRgb(hex), a); }

  function poly(ctx, pts, fill, stroke, lw) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  }
  function line(ctx, a, b, color, lw, cap) {
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = color; ctx.lineWidth = lw || 1; ctx.lineCap = cap || 'round'; ctx.stroke();
  }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function lerpPt(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; }
  function lerp3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

  // Deterministik rastgele sayı üretici (sahne her karede aynı görünsün)
  function prng(seed) {
    let s = seed % 2147483647; if (s <= 0) s += 2147483646;
    return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }
  const rnd = prng(4172);
  const GRAVEL = Array.from({ length: 110 }, () => ({ x: 0.9 + rnd() * 9.2, y: 0.9 + rnd() * 10.1, r: 0.8 + rnd() * 1.9, c: rnd() }));
  const GRASS_TUFTS = Array.from({ length: 34 }, () => {
    const side = rnd() < 0.5 ? 'x' : 'y';
    const v = 0.1 + rnd() * 0.48, w = 0.4 + rnd() * 11.1;
    return side === 'x' ? { x: v, y: w, s: 0.7 + rnd() * 0.6 } : { x: w, y: v, s: 0.7 + rnd() * 0.6 };
  });
  const ROAD_SPECKS = Array.from({ length: 26 }, () => ({ x: 10.62 + rnd() * 1.25, y: 0.3 + rnd() * 11.4 }));
  const STARS = Array.from({ length: 46 }, () => ({ x: rnd(), y: rnd(), s: 0.6 + rnd() * 1.5, p: rnd() * 6.28 }));
  const RAIN = Array.from({ length: 95 }, () => ({ x: rnd(), y: rnd(), l: 12 + rnd() * 22, s: 0.65 + rnd() * 0.7 }));
  const LIT_SEED = Array.from({ length: 90 }, () => rnd());

  // ── İzometrik kutu ───────────────────────────────────────────
  // Renkler: { top, left (y=y1), right (x=x1) }
  function isoBox(ctx, x0, y0, x1, y1, z0, z1, col, opt) {
    opt = opt || {};
    const top = [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)];
    const left = [P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0)];
    const right = [P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), P(x1, y0, z0)];
    if (!opt.noRight) poly(ctx, right, col.right || col.side, col.edge, 1);
    if (!opt.noLeft) poly(ctx, left, col.left || col.side, col.edge, 1);
    if (!opt.noTop) poly(ctx, top, col.top || col.side, col.edge, 1);
  }
  const CONC = { top: '#dad6cc', left: '#c7c2b7', right: '#a8a398', edge: 'rgba(45,55,52,.16)' };
  const CONC_RAW = { top: '#cfcbc0', left: '#bdb8ac', right: '#9f9a8e', edge: 'rgba(45,55,52,.2)' };
  const STEEL = '#d9832f', STEEL_DARK = '#a95d21', STEEL_LIGHT = '#f2ad55';

  // ── Gökyüzü paleti ───────────────────────────────────────────
  const SKY_KEYS = [
    [0, ['#06171e', '#0a232b', '#113840', 0.36]],
    [5, ['#0a1c27', '#12303a', '#36494c', 0.42]],
    [6.6, ['#173a3c', '#28504f', '#ce7c50', 0.46]],
    [8.5, ['#0f3532', '#16473f', '#2b6b5d', 0.46]],
    [13, ['#113b36', '#194c44', '#2f7666', 0.48]],
    [17.5, ['#103733', '#17443e', '#2a665b', 0.42]],
    [19.4, ['#232f3c', '#3c4049', '#d2744d', 0.55]],
    [21, ['#0d2530', '#12303a', '#1e3f4b', 0.3]],
    [24, ['#06171e', '#0a232b', '#113840', 0.36]]
  ];
  function skyAt(hour) {
    let a = SKY_KEYS[0], b = SKY_KEYS[1];
    for (let i = 0; i < SKY_KEYS.length - 1; i++) {
      if (hour >= SKY_KEYS[i][0] && hour <= SKY_KEYS[i + 1][0]) { a = SKY_KEYS[i]; b = SKY_KEYS[i + 1]; break; }
    }
    const t = clamp((hour - a[0]) / Math.max(0.001, b[0] - a[0]), 0, 1);
    const c = (i) => { const ca = hexToRgb(a[1][i]), cb = hexToRgb(b[1][i]); return [lerp(ca[0], cb[0], t), lerp(ca[1], cb[1], t), lerp(ca[2], cb[2], t)]; };
    return { top: c(0), mid: c(1), glow: c(2), glowA: lerp(a[1][3], b[1][3], t) };
  }
  function nightFactor(hour) {
    if (hour < 5.2) return 1;
    if (hour < 7) return 1 - smooth((hour - 5.2) / 1.8);
    if (hour < 19) return 0;
    if (hour < 21.2) return smooth((hour - 19) / 2.2);
    return 1;
  }
  const PHASES = { night: [0, 5.2], dawn: [5.2, 7.2], day: [7.2, 18.6], dusk: [18.6, 20.6], night2: [20.6, 24] };

  // ── Arka plan ────────────────────────────────────────────────
  function drawBackground(ctx, w, h, hour, weather, vt, night) {
    const sky = skyAt(hour);
    const g = ctx.createLinearGradient(0, 0, w * 0.25, h);
    g.addColorStop(0, rgb(sky.top));
    g.addColorStop(0.55, rgb(sky.mid));
    g.addColorStop(1, rgb(sky.top));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(w * 0.52, h * 0.5, 10, w * 0.52, h * 0.5, Math.max(w, h) * 0.72);
    glow.addColorStop(0, rgb(sky.glow, sky.glowA));
    glow.addColorStop(0.5, rgb(sky.glow, sky.glowA * 0.26));
    glow.addColorStop(1, rgb(sky.glow, 0));
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);

    // Teknik resim noktaları
    const step = w < 520 ? 24 : 30;
    ctx.fillStyle = 'rgba(240,236,220,.065)';
    for (let y = step * 0.6; y < h; y += step) {
      for (let x = step * 0.6; x < w; x += step) {
        ctx.beginPath(); ctx.arc(x, y, 1.05, 0, 6.283); ctx.fill();
      }
    }
    // Büyük teknik yaylar
    ctx.save();
    ctx.strokeStyle = 'rgba(248,184,75,.075)'; ctx.lineWidth = 1;
    const cc = [w * 0.52, h * 0.54];
    [Math.min(w, h) * 0.44, Math.min(w, h) * 0.56, Math.min(w, h) * 0.7].forEach((r, i) => {
      ctx.beginPath(); ctx.arc(cc[0], cc[1], r, -2.7 + i * 0.3, -0.35 + i * 0.1); ctx.stroke();
    });
    ctx.setLineDash([3, 7]);
    ctx.beginPath(); ctx.arc(cc[0], cc[1], Math.min(w, h) * 0.63, -2.9, 0.1); ctx.strokeStyle = 'rgba(248,184,75,.06)'; ctx.stroke();
    ctx.restore();

    // Yıldızlar / gündüz zerrecikleri
    if (night > 0.2) {
      STARS.forEach((s, i) => {
        const a = night * (0.35 + 0.5 * (0.5 + 0.5 * Math.sin(vt * 1.4 + s.p)));
        ctx.fillStyle = `rgba(255,244,214,${a})`;
        ctx.beginPath(); ctx.arc(s.x * w, s.y * h * 0.72, s.s, 0, 6.283); ctx.fill();
      });
    }
    // Güneş / ay
    const sunX = w * 0.81, sunY = h * 0.2;
    const isNightSky = hour < 5.6 || hour > 20.2;
    if (isNightSky) {
      ctx.save();
      const mg = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, 46);
      mg.addColorStop(0, 'rgba(255,244,214,.3)'); mg.addColorStop(1, 'rgba(255,244,214,0)');
      ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(sunX, sunY, 46, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#f4ecd2'; ctx.beginPath(); ctx.arc(sunX, sunY, 13, 0, 6.283); ctx.fill();
      ctx.fillStyle = rgb(sky.mid); ctx.beginPath(); ctx.arc(sunX + 6, sunY - 4, 11, 0, 6.283); ctx.fill();
      ctx.restore();
    } else {
      const low = hour < 8 || hour > 18;
      ctx.save();
      const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, low ? 96 : 78);
      sg.addColorStop(0, low ? 'rgba(255,183,110,.34)' : 'rgba(255,224,142,.22)'); sg.addColorStop(1, 'rgba(255,224,142,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sunX, sunY, low ? 96 : 78, 0, 6.283); ctx.fill();
      ctx.fillStyle = low ? '#ffc178' : '#ffe3a1'; ctx.beginPath(); ctx.arc(sunX, sunY, low ? 22 : 18, 0, 6.283); ctx.fill();
      ctx.restore();
    }

    // Bulutlar
    if (weather === 'cloudy' || weather === 'rain') {
      ctx.save();
      ctx.fillStyle = weather === 'rain' ? 'rgba(210,225,228,.11)' : 'rgba(245,245,235,.13)';
      cloud(ctx, w * 0.16 + Math.sin(vt * 0.05) * 8, h * 0.2, Math.min(w, h) * 0.065);
      cloud(ctx, w * 0.66 - Math.sin(vt * 0.04) * 7, h * 0.12, Math.min(w, h) * 0.05);
      cloud(ctx, w * 0.9 + Math.sin(vt * 0.03) * 5, h * 0.42, Math.min(w, h) * 0.04);
      ctx.restore();
    }
    // Vinyet
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(2,12,13,.36)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
  }
  function cloud(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x - r, y + r * 0.15, r * 0.62, 0, 6.283); ctx.arc(x, y - r * 0.15, r * 0.8, 0, 6.283);
    ctx.arc(x + r * 0.95, y + r * 0.1, r * 0.6, 0, 6.283); ctx.arc(x + r * 0.2, y + r * 0.35, r * 0.7, 0, 6.283);
    ctx.fill();
  }

  // ── Zemin / diorama ─────────────────────────────────────────
  function diamond(x0, y0, x1, y1, z) {
    return [P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)];
  }
  function groundPoint(x, y) { return P(x, y, 0); }

  function drawDioramaBase(ctx, vt, weather) {
    // zemin gölgesi
    ctx.save();
    const sh = ctx.createRadialGradient(OX, 574, 30, OX, 590, 365);
    sh.addColorStop(0, 'rgba(2,12,14,.5)'); sh.addColorStop(0.6, 'rgba(2,12,14,.22)'); sh.addColorStop(1, 'rgba(2,12,14,0)');
    ctx.translate(OX, 592); ctx.scale(1, 0.29); ctx.translate(-OX, -592);
    ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(OX, 592, 388, 0, 6.283); ctx.fill();
    ctx.restore();

    const THK = 40;
    // Toprak kesit duvarları
    const leftWall = [P(0, 12, 0), P(12, 12, 0), P(12, 12, -THK), P(0, 12, -THK)];
    const rightWall = [P(12, 0, 0), P(12, 12, 0), P(12, 12, -THK), P(12, 0, -THK)];
    let g = ctx.createLinearGradient(0, P(0, 12, 0)[1], 0, P(0, 12, -THK)[1]);
    g.addColorStop(0, '#7b593c'); g.addColorStop(0.32, '#946b48'); g.addColorStop(0.7, '#6f4c35'); g.addColorStop(1, '#563a2b');
    poly(ctx, leftWall, g, 'rgba(20,16,12,.35)', 1.5);
    g = ctx.createLinearGradient(0, P(12, 0, 0)[1], 0, P(12, 12, -THK)[1]);
    g.addColorStop(0, '#5d4230'); g.addColorStop(0.35, '#6d4b35'); g.addColorStop(0.72, '#533929'); g.addColorStop(1, '#3f2c22');
    poly(ctx, rightWall, g, 'rgba(20,16,12,.35)', 1.5);
    // katman çizgileri
    ctx.save();
    const strata = [
      { z: -9, c: 'rgba(60,38,25,.36)', off: [0, 0.15, 0.5, 0.3, 0.75, 0.2, 1, 0.05] },
      { z: -20, c: 'rgba(241,215,176,.16)', off: [0, 0.05, 0.4, 0.2, 0.72, 0.1, 1, 0.0] },
      { z: -29, c: 'rgba(42,27,19,.34)', off: [0, 0.1, 0.45, 0.25, 0.8, 0.1, 1, 0.08] }
    ];
    strata.forEach((s) => {
      ctx.beginPath();
      for (let i = 0; i < s.off.length; i += 2) { const p = P(12 * s.off[i], 12, s.z - (i % 4 === 0 ? 0 : 3)); i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]); }
      ctx.strokeStyle = s.c; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < s.off.length; i += 2) { const p = P(12, 12 * s.off[i], s.z - (i % 4 === 2 ? 3 : 0)); i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]); }
      ctx.stroke();
    });
    // gömülü taşlar
    [[1.6, 12, -24, 4], [4.4, 12, -11, 3], [7.8, 12, -27, 5], [10.3, 12, -15, 3.5], [12, 2.1, -22, 4], [12, 5.8, -12, 3], [12, 9.1, -26, 4.5]].forEach((s) => {
      const p = s[0] === 12 ? P(12, s[1], s[2]) : P(s[1], 12, s[2]);
      ctx.fillStyle = s[0] === 12 ? 'rgba(198,170,135,.28)' : 'rgba(220,192,154,.3)';
      ctx.beginPath(); ctx.ellipse(p[0], p[1], s[3], s[3] * 0.5, -0.2, 0, 6.283); ctx.fill();
    });
    ctx.restore();

    // Çim üst yüzey
    poly(ctx, diamond(0, 0, 12, 12, 0), '#7fa25a', 'rgba(31,54,35,.38)', 1.2);
    // çim dokusu
    ctx.save();
    ctx.globalAlpha = 0.5;
    poly(ctx, diamond(0.4, 0.2, 4.2, 4.2, 0), '#8eb069');
    poly(ctx, diamond(8.2, 0.25, 11.8, 3.4, 0), '#8bae67');
    poly(ctx, diamond(0.1, 8.4, 2.0, 11.8, 0), '#8cae68');
    ctx.restore();

    // Çalışma alanı (sıkıştırılmış toprak)
    const SX0 = 0.72, SY0 = 0.72, SX1 = ROAD_X, SY1 = 11.35;
    const dirt = [P(SX0, SY0, 0), P(SX1, SY0, 0), P(SX1, SY1, 0), P(SX0, SY1, 0)];
    const dg = ctx.createLinearGradient(P(SX0, SY0, 0)[0], P(SX0, SY0, 0)[1], P(SX1, SY1, 0)[0], P(SX1, SY1, 0)[1]);
    dg.addColorStop(0, '#c9ae86'); dg.addColorStop(0.5, '#d2b992'); dg.addColorStop(1, '#c3a57c');
    poly(ctx, dirt, dg, 'rgba(76,58,37,.25)', 1.2);
    // hafif toprak tonları
    ctx.save();
    ctx.beginPath(); ctx.moveTo(...P(SX0, SY0, 0)); ctx.lineTo(...P(SX1, SY0, 0)); ctx.lineTo(...P(SX1, SY1, 0)); ctx.lineTo(...P(SX0, SY1, 0)); ctx.closePath(); ctx.clip();
    [[1.0, 3.3, 2.5, 2.2, 0.22], [5.6, 8.2, 2.8, 1.7, 0.16], [2.2, 9.6, 2.1, 1.6, 0.18], [8.6, 2.2, 1.5, 2.4, 0.14]].forEach((q) => {
      ctx.fillStyle = `rgba(122,91,57,${q[4]})`;
      poly(ctx, diamond(q[0], q[1], q[0] + q[2], q[1] + q[3], 0), ctx.fillStyle);
    });
    GRAVEL.forEach((s) => {
      const p = P(s.x, s.y, 0);
      ctx.fillStyle = s.c > 0.55 ? 'rgba(105,83,59,.32)' : 'rgba(246,228,196,.42)';
      ctx.beginPath(); ctx.ellipse(p[0], p[1], s.r * 1.5, s.r * 0.75, 0, 0, 6.283); ctx.fill();
    });
    ctx.restore();

    // Araç yolu (sağ ön kenar)
    const road = [P(ROAD_X, 0, 0), P(12, 0, 0), P(12, 12, 0), P(ROAD_X, 12, 0)];
    const rg = ctx.createLinearGradient(P(12, 0, 0)[0], P(12, 0, 0)[1], P(ROAD_X, 12, 0)[0], P(ROAD_X, 12, 0)[1]);
    rg.addColorStop(0, '#42514f'); rg.addColorStop(0.5, '#354543'); rg.addColorStop(1, '#2c3b3a');
    poly(ctx, road, rg, 'rgba(10,20,20,.4)', 1.2);
    ROAD_SPECKS.forEach((s) => {
      const p = P(s.x, s.y, 0);
      ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.beginPath(); ctx.ellipse(p[0], p[1], 3.5, 1.6, 0, 0, 6.283); ctx.fill();
    });
    // şerit çizgileri
    for (let y = 0.35; y < 12; y += 1.05) {
      const a = P(11.34, y, 0), b = P(11.34, y + 0.48, 0);
      line(ctx, a, b, 'rgba(247,236,206,.58)', 2.4);
    }
    // kaldırım / bordür
    poly(ctx, [P(ROAD_X - 0.13, 0, 0), P(ROAD_X + 0.06, 0, 0), P(ROAD_X + 0.06, 12, 0), P(ROAD_X - 0.13, 12, 0)], '#cfc6b6', 'rgba(50,50,40,.24)', 1);
    for (let y = 0.5; y < 12; y += 0.75) {
      line(ctx, P(ROAD_X - 0.13, y, 0), P(ROAD_X + 0.06, y, 0), 'rgba(60,60,50,.18)', 1);
    }
    // çim tutamları
    GRASS_TUFTS.forEach((t) => {
      const p = P(t.x, t.y, 0);
      ctx.strokeStyle = 'rgba(52,92,47,.65)'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p[0] - 3 * t.s, p[1]); ctx.lineTo(p[0] - 4 * t.s, p[1] - 6 * t.s);
      ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], p[1] - 8 * t.s);
      ctx.moveTo(p[0] + 3 * t.s, p[1]); ctx.lineTo(p[0] + 4 * t.s, p[1] - 5 * t.s);
      ctx.stroke();
    });
    // yağmur birikintileri
    if (weather === 'rain') {
      ctx.save();
      [[3.0, 10.4, 22], [8.9, 9.1, 16], [5.8, 9.9, 13]].forEach((q) => {
        const p = P(q[0], q[1], 0);
        ctx.fillStyle = 'rgba(150,196,208,.28)'; ctx.beginPath(); ctx.ellipse(p[0], p[1], q[2], q[2] * 0.42, 0, 0, 6.283); ctx.fill();
        ctx.strokeStyle = 'rgba(225,244,248,.26)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(p[0], p[1], q[2] * 0.65, q[2] * 0.27, 0, 0, 6.283); ctx.stroke();
      });
      ctx.restore();
    }
  }

  // Çim / çalı / ağaç yardımcıları
  function drawTree(ctx, x, y, scale, tone, vt) {
    const sway = Math.sin(vt * 0.8 + x * 0.1) * 1.8 * scale;
    const p = P(x, y, 0);
    ctx.save();
    ctx.fillStyle = 'rgba(20,35,28,.2)';
    ctx.beginPath(); ctx.ellipse(p[0] + 8 * scale, p[1] + 2, 22 * scale, 8 * scale, 0, 0, 6.283); ctx.fill();
    // gövde
    ctx.strokeStyle = '#6e4b31'; ctx.lineWidth = 5 * scale; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.quadraticCurveTo(p[0] - 2 * scale, p[1] - 30 * scale, p[0] + sway * 0.5, p[1] - 58 * scale); ctx.stroke();
    const blobs = [[-14, -64, 19], [10, -70, 21], [0, -86, 19], [-4, -58, 17], [18, -56, 13]];
    blobs.forEach((b, i) => {
      ctx.fillStyle = i % 2 === 0 ? tone[0] : tone[1];
      ctx.beginPath(); ctx.arc(p[0] + b[0] * scale + sway, p[1] + b[1] * scale, b[2] * scale, 0, 6.283); ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,255,.10)';
    ctx.beginPath(); ctx.arc(p[0] - 8 * scale + sway, p[1] - 86 * scale, 11 * scale, 0, 6.283); ctx.fill();
    ctx.restore();
  }
  function drawBush(ctx, x, y, s, color) {
    const p = P(x, y, 0);
    ctx.fillStyle = 'rgba(20,35,28,.16)'; ctx.beginPath(); ctx.ellipse(p[0] + 3, p[1] + 1, 12 * s, 4.5 * s, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = color || '#5e8c50';
    ctx.beginPath(); ctx.arc(p[0] - 5 * s, p[1] - 4 * s, 7 * s, 0, 6.283); ctx.arc(p[0] + 3 * s, p[1] - 7 * s, 8.5 * s, 0, 6.283); ctx.arc(p[0] + 8 * s, p[1] - 3 * s, 6 * s, 0, 6.283); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.arc(p[0] + 1 * s, p[1] - 10 * s, 4.5 * s, 0, 6.283); ctx.fill();
  }
  function drawCone(ctx, x, y, s) {
    const p = P(x, y, 0);
    ctx.fillStyle = 'rgba(20,25,22,.25)'; ctx.beginPath(); ctx.ellipse(p[0] + 2, p[1] + 1, 8 * s, 3.4 * s, 0, 0, 6.283); ctx.fill();
    poly(ctx, [[p[0] - 7 * s, p[1]], [p[0] + 7 * s, p[1]], [p[0] + 3 * s, p[1] - 19 * s], [p[0] - 3 * s, p[1] - 19 * s]], '#f26b25', 'rgba(120,45,10,.35)', 1);
    ctx.fillStyle = '#fbf3e4'; ctx.fillRect(p[0] - 4.4 * s, p[1] - 11 * s, 8.8 * s, 3.6 * s);
    ctx.fillStyle = '#d5531a'; ctx.fillRect(p[0] - 9 * s, p[1] - 2.5 * s, 18 * s, 3.2 * s);
  }

  // Site ofisi, tuvalet, ağaçlar (arka plan objeleri)
  function drawBackProps(ctx, vt, view) {
    drawTree(ctx, 0.32, 0.4, 1.02, ['#4d7f4f', '#63955d'], vt);
    drawTree(ctx, 0.34, 4.15, 0.86, ['#45774b', '#5b8e57'], vt);
    drawBush(ctx, 0.35, 8.6, 0.9, '#59874f');
    drawBush(ctx, 0.3, 10.8, 1.1, '#4f7d49');
    drawBush(ctx, 5.8, 0.33, 0.95, '#5a8b52');
    drawBush(ctx, 9.7, 0.3, 0.8, '#4e7c49');

    // Şantiye ofisi (konteyner)
    const bx0 = 1.05, bx1 = 2.95, by0 = 1.05, by1 = 2.72, bh = 42;
    ctx.save();
    ctx.fillStyle = 'rgba(20,28,24,.24)'; ctx.beginPath(); ctx.ellipse(P(2.0, 2.0, 0)[0] + 10, P(2.0, 2.0, 0)[1] + 8, 74, 27, -0.08, 0, 6.283); ctx.fill();
    ctx.restore();
    isoBox(ctx, bx0, by0, bx1, by1, 2, bh, { top: '#f4eee2', left: '#e7dcc8', right: '#cbbda6', edge: 'rgba(55,50,40,.28)' });
    // çatı bandı
    isoBox(ctx, bx0 - 0.06, by0 - 0.06, bx1 + 0.06, by1 + 0.06, bh, bh + 4, { top: '#d9d2c5', left: '#c4baa9', right: '#a99e8c', edge: 'rgba(55,50,40,.25)' });
    // yan panel çizgileri (oluklu konteyner)
    ctx.save();
    for (let i = 1; i < 7; i++) {
      const xx = lerp(bx0, bx1, i / 7);
      line(ctx, P(xx, by1, 4), P(xx, by1, bh - 2), 'rgba(90,78,60,.11)', 1);
    }
    for (let i = 1; i < 6; i++) {
      const yy = lerp(by0, by1, i / 6);
      line(ctx, P(bx1, yy, 4), P(bx1, yy, bh - 2), 'rgba(70,60,46,.13)', 1);
    }
    // turuncu şerit
    poly(ctx, [P(bx0 + 0.12, by1, 31), P(bx1 - 0.1, by1, 31), P(bx1 - 0.1, by1, 34.5), P(bx0 + 0.12, by1, 34.5)], '#e97436');
    // kapı
    poly(ctx, [P(1.3, by1, 3), P(1.72, by1, 3), P(1.72, by1, 28), P(1.3, by1, 28)], '#2c625d', 'rgba(15,35,34,.45)', 1.2);
    poly(ctx, [P(1.37, by1, 18), P(1.64, by1, 18), P(1.64, by1, 24), P(1.37, by1, 24)], '#7fb1bc');
    ctx.fillStyle = '#f8b84b'; ctx.beginPath(); ctx.arc(P(1.66, by1, 15)[0], P(1.66, by1, 15)[1], 1.5, 0, 6.283); ctx.fill();
    // pencere
    poly(ctx, [P(1.98, by1, 15), P(2.64, by1, 15), P(2.64, by1, 28), P(1.98, by1, 28)], '#fdf8ee', 'rgba(55,50,40,.3)', 1.2);
    poly(ctx, [P(2.03, by1, 17), P(2.59, by1, 17), P(2.59, by1, 26), P(2.03, by1, 26)], '#6ea2b0');
    line(ctx, P(2.31, by1, 17), P(2.31, by1, 26), '#fdf8ee', 1.4);
    // yan pencere + klima
    poly(ctx, [P(bx1, 1.35, 16), P(bx1, 2.05, 16), P(bx1, 2.05, 28), P(bx1, 1.35, 28)], '#fdf8ee', 'rgba(55,50,40,.3)', 1.2);
    poly(ctx, [P(bx1, 1.4, 18), P(bx1, 2.0, 18), P(bx1, 2.0, 26), P(bx1, 1.4, 26)], '#5f93a2');
    isoBox(ctx, bx1, 2.18, bx1 + 0.22, 2.55, 14, 26, { top: '#ece7dd', left: '#dcd5c8', right: '#bdb5a6', edge: 'rgba(55,50,40,.25)' });
    // çatı üstü tabela
    const sp = P(2.0, 1.85, bh + 4);
    line(ctx, [sp[0] - 16, sp[1] - 2], [sp[0] - 16, sp[1] - 25], '#b48c5e', 2.2);
    line(ctx, [sp[0] + 16, sp[1] - 2], [sp[0] + 16, sp[1] - 25], '#b48c5e', 2.2);
    rr(ctx, sp[0] - 28, sp[1] - 40, 56, 20, 4); ctx.fillStyle = '#f26b25'; ctx.fill();
    ctx.fillStyle = '#fff7e9'; ctx.font = '800 11px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('ŞANTİYE OFİSİ', sp[0], sp[1] - 29.5);

    // Mobil tuvalet
    const tx0 = 3.15, tx1 = 3.72, ty0 = 1.08, ty1 = 1.78, th = 34;
    isoBox(ctx, tx0, ty0, tx1, ty1, 1, th, { top: '#e9f1f2', left: '#4a97b8', right: '#367b9a', edge: 'rgba(20,45,55,.3)' });
    poly(ctx, [P(tx0 + 0.1, ty1, 2), P(tx0 + 0.47, ty1, 2), P(tx0 + 0.47, ty1, 29), P(tx0 + 0.1, ty1, 29)], '#2e7392', 'rgba(15,40,55,.35)', 1);
    ctx.fillStyle = '#dff3f7'; ctx.beginPath(); ctx.arc(P(tx0 + 0.42, ty1, 16)[0], P(tx0 + 0.42, ty1, 16)[1], 1.4, 0, 6.283); ctx.fill();
    line(ctx, P(tx0 + 0.22, ty0 + 0.35, th + 1), P(tx0 + 0.22, ty0 + 0.35, th + 11), '#dfe7e8', 3);
    isoBox(ctx, tx0 + 0.3, ty0 + 0.3, tx0 + 0.5, ty0 + 0.5, th + 1, th + 5, { top: '#f6f2e8', left: '#d5d0c5', right: '#b4aea2' });
  }

  // ── Depo alanı (dinamik stok görünümü) ───────────────────────
  function drawStorage(ctx, mats, vt) {
    const stock = (id) => (mats && mats[id]) || 0;
    // zemin işaretleri
    ctx.save();
    ctx.strokeStyle = 'rgba(248,184,75,.34)'; ctx.lineWidth = 2; ctx.setLineDash([7, 6]);
    poly(ctx, diamond(0.95, 4.15, 2.85, 7.7, 0), null, 'rgba(248,184,75,.34)', 2.4);
    ctx.restore();
    const p0 = P(1.45, 5.2, 0);
    ctx.fillStyle = 'rgba(246,232,204,.35)'; ctx.font = '800 11px "Manrope", sans-serif'; ctx.textAlign = 'center';
    ctx.save(); ctx.translate(p0[0], p0[1] + 26); ctx.transform(1, 0.5, -1, 0.5, 0, 0); ctx.fillText('MALZEME DEPOSU', 0, 0); ctx.restore();

    // 1) Tuğla paletleri (x 1.05..1.75, y 4.3..5.3)
    const brickStacks = clamp(Math.ceil(stock('tugla') / 7), 0, 3);
    if (brickStacks === 0) {
      isoBox(ctx, 1.08, 4.35, 1.72, 4.95, 0, 3, { top: '#bf9c6e', left: '#a9875d', right: '#8d6f4a', edge: 'rgba(50,35,20,.25)' });
    }
    for (let s = 0; s < brickStacks; s++) {
      const bx = 1.06 + (s % 2) * 0.07, by = 4.32 + s * 0.52;
      isoBox(ctx, bx, by, bx + 0.64, by + 0.42, 0, 3, { top: '#bf9c6e', left: '#a9875d', right: '#8d6f4a', edge: 'rgba(50,35,20,.25)' });
      const layers = 3;
      for (let l = 0; l < layers; l++) {
        const z0 = 3 + l * 6.2, z1 = z0 + 5.4;
        isoBox(ctx, bx + 0.02, by + 0.02, bx + 0.62, by + 0.40, z0, z1, { top: l === layers - 1 ? '#d16a52' : '#c25b45', left: l % 2 ? '#c9614a' : '#bd5741', right: l % 2 ? '#ab4b37' : '#a04432', edge: 'rgba(80,30,20,.25)' }, { top: l === layers - 1 });
        // tuğla derzleri
        if (l === layers - 1) {
          line(ctx, P(bx + 0.23, by + 0.2, z1), P(bx + 0.23, by + 0.4, z1), 'rgba(100,35,25,.35)', 1);
          line(ctx, P(bx + 0.43, by + 0.2, z1), P(bx + 0.43, by + 0.4, z1), 'rgba(100,35,25,.35)', 1);
        }
      }
    }
    // 2) Çimento torbaları (x 1.08..1.8, y 5.85..6.55)
    const cementN = clamp(Math.ceil(stock('beton') / 8), 0, 8);
    if (cementN === 0) {
      isoBox(ctx, 1.15, 5.9, 1.62, 6.3, 0, 4, { top: '#bcb6aa', left: '#a9a397', right: '#8f897e', edge: 'rgba(40,35,25,.22)' });
    } else {
      const cols = 3, rows = [[1.08, 5.88], [1.08, 6.22]];
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          if (idx >= cementN) continue;
          const bx = rows[r][0] + c * 0.23, by = rows[r][1];
          isoBox(ctx, bx, by, bx + 0.26, by + 0.38, 0, 6, { top: '#d0c9bc', left: '#c2bbae', right: '#a29b8f', edge: 'rgba(40,35,25,.22)' });
        }
      }
      const layer2 = Math.max(0, cementN - 6);
      for (let c = 0; c < layer2; c++) {
        const bx = 1.16 + c * 0.23, by = 6.05 + 0.02;
        isoBox(ctx, bx, by, bx + 0.26, by + 0.38, 6, 12, { top: '#d6cfc2', left: '#c8c1b4', right: '#a8a195', edge: 'rgba(40,35,25,.22)' });
      }
    }
    // 3) Demir bağları (x 1.09..1.55, y 6.95..7.55)
    const rebarN = clamp(Math.ceil(stock('demir') / 8), 0, 4);
    for (let i = 0; i < rebarN; i++) {
      const bx = 1.08 + i * 0.09, by = 6.88 + (i % 2) * 0.04;
      ctx.save();
      const a = P(bx, by, 4 + i * 2), b = P(bx + 0.05, by + 0.56, 4 + i * 2);
      line(ctx, [a[0] - 6, a[1] + 2], [b[0] - 6, b[1] + 2], '#b65d35', 2.4);
      line(ctx, [a[0], a[1] - 2], [b[0], b[1] - 2], '#d17a48', 2.4);
      line(ctx, [a[0] + 6, a[1] - 6], [b[0] + 6, b[1] - 6], '#9c4c2b', 2.4);
      ctx.restore();
    }
    if (rebarN === 0) {
      const a = P(1.1, 7.0, 2), b = P(1.16, 7.5, 2);
      ctx.save(); ctx.setLineDash([4, 4]); line(ctx, a, b, 'rgba(120,90,60,.3)', 2); ctx.restore();
    }
    // 4) Cephe paketleri (x 2.15..2.68, y 5.45..6.25)
    const cepheN = clamp(Math.ceil(stock('cephe') / 6), 0, 3);
    for (let i = 0; i < cepheN; i++) {
      const bx = 2.16 + (i % 2) * 0.05, by = 5.42 + i * 0.36;
      isoBox(ctx, bx, by, bx + 0.5, by + 0.3, 0, 30, { top: '#d9d4c9', left: '#4b8fa3', right: '#356f84', edge: 'rgba(20,45,55,.3)' });
      poly(ctx, [P(bx + 0.08, by + 0.3, 10), P(bx + 0.42, by + 0.3, 10), P(bx + 0.42, by + 0.3, 24), P(bx + 0.08, by + 0.3, 24)], 'rgba(164,216,230,.78)', 'rgba(245,248,245,.8)', 1.4);
    }
    // açıkta bekleyen boş palet
    isoBox(ctx, 2.2, 4.5, 2.7, 4.95, 0, 3, { top: '#c4a171', left: '#a7865c', right: '#8a6d49', edge: 'rgba(55,40,25,.25)' });
  }

  // Arka plan çiti, koniler, kum yığını
  function drawMidProps(ctx, vt, stageIndex, stageProgress) {
    // Kum yığını
    drawMound(ctx, 2.35, 9.55, 34, 24, '#c7a576', '#a78458', vt);
    drawMound(ctx, 3.35, 10.15, 22, 15, '#bdb8ad', '#98948a', vt);
    // varil
    const bp = P(9.75, 4.35, 0);
    ctx.fillStyle = 'rgba(20,28,24,.22)'; ctx.beginPath(); ctx.ellipse(bp[0] + 3, bp[1] + 2, 14, 6, 0, 0, 6.283); ctx.fill();
    rr(ctx, bp[0] - 10, bp[1] - 26, 20, 28, 6); ctx.fillStyle = '#3c7d77'; ctx.fill(); ctx.strokeStyle = 'rgba(15,40,38,.4)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.13)'; ctx.fillRect(bp[0] - 6, bp[1] - 24, 4, 24);
    ctx.fillStyle = '#e9dfcd'; ctx.beginPath(); ctx.ellipse(bp[0], bp[1] - 26, 10, 4.2, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#2c625e'; ctx.beginPath(); ctx.ellipse(bp[0], bp[1] - 25.5, 7.5, 2.9, 0, 0, 6.283); ctx.fill();
    line(ctx, [bp[0] - 10, bp[1] - 16], [bp[0] + 10, bp[1] - 16], 'rgba(20,50,48,.35)', 1.2);
    // koniler
    [[4.15, 9.2, 0.9], [6.2, 9.75, 0.86], [8.95, 8.45, 0.9], [9.55, 9.65, 0.8], [0.95, 8.35, 0.8]].forEach((c) => drawCone(ctx, c[0], c[1], c[2]));
  }
  function drawMound(ctx, x, y, rx, h, c1, c2, vt) {
    const p = P(x, y, 0);
    ctx.save();
    ctx.fillStyle = 'rgba(20,25,20,.2)'; ctx.beginPath(); ctx.ellipse(p[0] + 6, p[1] + 3, rx * 1.08, rx * 0.4, 0, 0, 6.283); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p[0] - rx, p[1]); ctx.quadraticCurveTo(p[0] - rx * 0.45, p[1] - h * 0.6, p[0] - rx * 0.08, p[1] - h);
    ctx.quadraticCurveTo(p[0] + rx * 0.15, p[1] - h * 0.55, p[0] + rx, p[1]);
    ctx.quadraticCurveTo(p[0], p[1] + rx * 0.34, p[0] - rx, p[1]); ctx.closePath();
    const g = ctx.createLinearGradient(p[0] - rx, p[1] - h, p[0] + rx, p[1]);
    g.addColorStop(0, c1); g.addColorStop(1, c2); ctx.fillStyle = g; ctx.fill();
    ctx.fillStyle = 'rgba(255,245,225,.22)';
    ctx.beginPath(); ctx.moveTo(p[0] - rx * 0.75, p[1] - 2); ctx.quadraticCurveTo(p[0] - rx * 0.35, p[1] - h * 0.6, p[0] - rx * 0.1, p[1] - h * 0.94); ctx.quadraticCurveTo(p[0] - rx * 0.3, p[1] - h * 0.3, p[0] - rx * 0.35, p[1] + 2); ctx.closePath(); ctx.fill();
    // taneler
    for (let i = 0; i < 8; i++) {
      const a = (i * 2.4 + x) % 1, b = (i * 1.7 + y) % 1;
      ctx.fillStyle = 'rgba(60,42,25,.18)';
      ctx.beginPath(); ctx.ellipse(p[0] + (a - 0.5) * rx * 1.3, p[1] - b * h * 0.75 + rx * 0.12, 1.6, 1, 0, 0, 6.283); ctx.fill();
    }
    ctx.restore();
  }

  // İnşaat çiti (yol kenarı) + kapı
  function drawFence(ctx) {
    const fx = ROAD_X - 0.03;
    for (let y = 0.3; y < 11.9; y += 0.95) {
      const gap = y > 5.45 && y < 7.55;
      if (gap) continue;
      const a0 = P(fx, y, 0), a1 = P(fx, y, 11), b0 = P(fx, y + 0.95, 0), b1 = P(fx, y + 0.95, 11);
      // panel
      poly(ctx, [[a0[0], a0[1] - 2], [b0[0], b0[1] - 2], [b1[0], b1[1]], [a1[0], a1[1]]], 'rgba(59,108,99,.34)');
      ctx.save(); ctx.strokeStyle = 'rgba(227,238,228,.22)'; ctx.lineWidth = 0.8;
      for (let k = 1; k < 4; k++) {
        const t = k / 4;
        line(ctx, lerpPt([a0[0], a0[1] - 2], [b0[0], b0[1] - 2], t), lerpPt([a1[0], a1[1]], [b1[0], b1[1]], t), 'rgba(227,238,233,.25)', 0.9);
      }
      ctx.restore();
      // üst sarı bariyer
      line(ctx, [a0[0], a0[1] - 11], [b0[0], b0[1] - 11], '#eeb04a', 2.4);
      line(ctx, [a0[0], a0[1]], [a1[0], a1[1]], '#c8d7d2', 2.6);
      // direk
      line(ctx, [a0[0], a0[1] + 2], [a0[0], a0[1] - 14], '#e9e2d3', 2.8);
      ctx.fillStyle = '#e4602a'; ctx.beginPath(); ctx.arc(a0[0], a0[1] - 12, 2.4, 0, 6.283); ctx.fill();
    }
    // kapı boşluğu: hazır beton bariyerleri
    const gx = fx - 0.05;
    [5.65, 6.3, 6.95].forEach((gy, i) => {
      if (i === 1) return; // açık kapı
      const p0 = P(gx, gy, 0), p1 = P(gx, gy + 0.42, 0);
      poly(ctx, [[p0[0] - 4, p0[1]], [p1[0] - 4, p1[1]], [p1[0] + 4, p1[1] - 12], [p0[0] + 4, p0[1] - 12]], '#e9e2d4', 'rgba(70,70,60,.25)', 1);
      line(ctx, [p0[0] - 1, p0[1] - 6], [p1[0] - 1, p1[1] - 6], '#e56e33', 3);
    });
    // açık kapı kanadı
    const d0 = P(gx, 7.42, 0), d1 = P(gx - 0.55, 7.6, 0);
    line(ctx, [d0[0], d0[1] - 3], [d1[0], d1[1] - 3], '#f26b25', 3.4);
    line(ctx, [d0[0], d0[1] - 10], [d1[0], d1[1] - 10], '#f26b25', 2.2);
  }


  // ── Bina: geometri yardımcıları ──────────────────────────────
  function geom() {
    const ix0 = X0 + 0.17, ix1 = X1 - 0.17, iy0 = Y0 + 0.17, iy1 = Y1 - 0.17;
    return { ix0, ix1, iy0, iy1, dx: ix1 - ix0, dy: iy1 - iy0 };
  }
  function facePoly(side, a, b, z0, z1) {
    const g = geom();
    if (side === 'left') return [P(a, g.iy1, z1), P(b, g.iy1, z1), P(b, g.iy1, z0), P(a, g.iy1, z0)];
    return [P(g.ix1, a, z1), P(g.ix1, b, z1), P(g.ix1, b, z0), P(g.ix1, a, z0)];
  }
  function faceLine(side, a, b, z) {
    const g = geom();
    return side === 'left' ? [P(a, g.iy1, z), P(b, g.iy1, z)] : [P(g.ix1, a, z), P(g.ix1, b, z)];
  }
  function openingsFor(project, zBase, level) {
    const st = project.style, g = geom(), FH = st.floorH;
    const z0 = zBase + level * FH;
    const res = { left: [], right: [] };
    const build = (side) => {
      const bays = side === 'left' ? st.bayX : st.bayY;
      const base = side === 'left' ? g.ix0 : g.iy0;
      const len = side === 'left' ? g.dx : g.dy;
      const bl = len / bays;
      const doorBay = side === 'left' ? Math.floor(bays / 2) : -1;
      for (let b = 0; b < bays; b++) {
        const isDoor = level === 0 && b === doorBay;
        let wf, zb, zt, type;
        if (isDoor) {
          wf = 0.52; zb = z0 + 0.5; zt = z0 + FH * 0.68; type = 'door';
        } else {
          wf = st.modern ? 0.7 : (st.balconies ? 0.56 : 0.52);
          if (level === 0) { zb = z0 + FH * 0.27; zt = z0 + FH * 0.7; }
          else { zb = z0 + FH * (st.modern ? 0.2 : 0.27); zt = z0 + FH * (st.modern ? 0.84 : 0.72); }
          type = 'window';
        }
        const a = base + bl * (b + 0.5 - wf / 2), bb = base + bl * (b + 0.5 + wf / 2);
        res[side].push({ a, b: bb, zb, zt, type, bay: b });
      }
    };
    build('left'); build('right');
    return res;
  }
  function isLit(level, side, bay, night) {
    if (night < 0.25) return false;
    const idx = (level * 13 + (side === 'left' ? 3 : 7) + bay * 5) % LIT_SEED.length;
    return LIT_SEED[idx] > 0.34;
  }

  // ── Ham tuğla duvar ─────────────────────────────────────────
  function drawBrickFace(ctx, project, zBase, level, side, zTopLimit) {
    const st = project.style, g = geom(), FH = st.floorH, z0 = zBase + level * FH;
    const zTop = Math.min(z0 + FH, zTopLimit);
    if (zTop <= z0 + 0.3) return;
    const a0 = side === 'left' ? g.ix0 : g.iy0, a1 = side === 'left' ? g.ix1 : g.iy1;
    const bays = side === 'left' ? st.bayX : st.bayY;
    const baseCol = side === 'left' ? '#c0674b' : '#a9563e';
    poly(ctx, facePoly(side, a0, a1, z0, zTop), baseCol, 'rgba(70,30,20,.3)', 1.2);
    ctx.save();
    // yatay derzler
    const step = 5.4;
    for (let z = z0 + step; z < zTop - 0.5; z += step) {
      const l = faceLine(side, a0, a1, z); line(ctx, l[0], l[1], 'rgba(255,214,190,.2)', 0.9, 'butt');
    }
    // düşey derzler
    const len = a1 - a0;
    for (let row = 0, z = z0; z < zTop; z += step, row++) {
      const zm = Math.min(z + step * 0.5, zTop);
      if (zm <= z + 0.5) continue;
      const off = row % 2 ? 0.5 : 0;
      for (let k = 0; k < bays * 2 + 2; k++) {
        const t = (k + off) / (bays * 2);
        if (t <= 0.02 || t >= 0.98) continue;
        const p1 = side === 'left' ? P(a0 + t * len, g.iy1, z) : P(g.ix1, a0 + t * len, z);
        const p2 = side === 'left' ? P(a0 + t * len, g.iy1, zm) : P(g.ix1, a0 + t * len, zm);
        line(ctx, p1, p2, 'rgba(255,214,190,.14)', 0.9, 'butt');
      }
    }
    // pencere/kapı boşlukları
    const ops = openingsFor(project, zBase, level)[side];
    ops.forEach((op) => {
      if (zTop <= op.zb + 0.5) return;
      const zt = Math.min(op.zt, zTop);
      poly(ctx, facePoly(side, op.a, op.b, op.zb, zt), '#59423a', 'rgba(45,25,18,.4)', 1);
      // iç gölge
      poly(ctx, facePoly(side, op.a, op.b, op.zb, Math.min(zt, op.zb + 4)), 'rgba(25,15,12,.3)');
      // lento
      if (zt > op.zb + 4) line(ctx, faceLine(side, op.a - 0.06, op.b + 0.06, zt + 1.2)[0], faceLine(side, op.a - 0.06, op.b + 0.06, zt + 1.2)[1], 'rgba(95,42,28,.5)', 2.2);
    });
    // üst kenar (taze örülmüş duvar)
    const tl = faceLine(side, a0, a1, zTop);
    line(ctx, tl[0], tl[1], side === 'left' ? '#e29272' : '#c97a5a', 2.2);
    ctx.restore();
  }

  // ── Bitmiş cephe ────────────────────────────────────────────
  function drawWindow(ctx, side, op, zTopLimit, st, lit, isLast) {
    const top = Math.min(op.zt, zTopLimit);
    if (top <= op.zb + 0.4) return;
    const frame = st.frame;
    // dış kasnak
    poly(ctx, facePoly(side, op.a - 0.055, op.b + 0.055, op.zb - 1.4, top + 1.4), frame, 'rgba(50,45,35,.3)', 1.1);
    // cam
    const glassCol = lit ? '#ffd47e' : st.glass;
    poly(ctx, facePoly(side, op.a, op.b, op.zb, top), glassCol, 'rgba(25,45,52,.3)', 0.9);
    // yansıma
    if (!lit) {
      const zr = top - 0.3, zb = op.zb + 0.5, h = zr - zb;
      const a = op.a, b = op.b, w = b - a;
      poly(ctx, facePoly(side, a + w * 0.08, a + w * 0.38, zb + h * 0.08, zb + h * 0.92), 'rgba(205,236,244,.26)');
      poly(ctx, facePoly(side, a + w * 0.48, a + w * 0.6, zb + h * 0.08, zb + h * 0.92), 'rgba(205,236,244,.15)');
    } else {
      poly(ctx, facePoly(side, op.a + 0.04, op.b - 0.04, op.zb + 0.8, Math.min(top - 0.8, op.zb + 5)), 'rgba(255,255,255,.28)');
    }
    // kayıt (mullion)
    const midA = (op.a + op.b) / 2;
    const v1 = faceLine(side, midA, midA, op.zb + 0.2), v2 = [P(...(side === 'left' ? [midA, geom().iy1, Math.min(top, op.zt)] : [geom().ix1, midA, Math.min(top, op.zt)]))];
    line(ctx, v1[0], v2[0], frame, 2);
    const hm = op.zb + Math.min(top, op.zt) * 0 + (op.zb + Math.min(top, op.zt)) / 2;
    const hz = (op.zb + Math.min(top, op.zt)) / 2;
    const hl = faceLine(side, op.a, op.b, hz);
    line(ctx, hl[0], hl[1], frame, 1.7);
    // denizlik
    const sill = faceLine(side, op.a - 0.08, op.b + 0.08, op.zb - 1.6);
    line(ctx, sill[0], sill[1], shade(frame, -0.14), 2.6, 'butt');
    if (isLast) {
      const topL = faceLine(side, op.a - 0.07, op.b + 0.07, Math.min(op.zt, zTopLimit) + 1.5);
      line(ctx, topL[0], topL[1], shade(frame, -0.2), 1.6, 'butt');
    }
  }
  function drawDoor(ctx, side, op, zTopLimit, st, lit) {
    const top = Math.min(op.zt, zTopLimit);
    // koyu kasa
    poly(ctx, facePoly(side, op.a - 0.06, op.b + 0.06, op.zb, top + 1.6), shade(st.trim, -0.25), 'rgba(35,30,25,.35)', 1.2);
    if (top <= op.zb + 0.4) return;
    poly(ctx, facePoly(side, op.a, op.b, op.zb, top), st.door, 'rgba(15,25,25,.4)', 1.1);
    // cam bölme
    const cw = (op.b - op.a);
    const glassCol = lit ? '#ffd47e' : '#7fb4c0';
    poly(ctx, facePoly(side, op.a + cw * 0.14, op.b - cw * 0.14, op.zb + 6, Math.min(top - 3, op.zb + 25)), glassCol, 'rgba(20,35,40,.35)', 1);
    // kulp
    const g = geom();
    const hp = side === 'left' ? P(op.b - cw * 0.16, g.iy1, op.zb + 14) : P(g.ix1, op.b - cw * 0.16, op.zb + 14);
    ctx.fillStyle = '#f8b84b'; ctx.beginPath(); ctx.arc(hp[0], hp[1], 1.9, 0, 6.283); ctx.fill();
  }
  function drawFinishedFace(ctx, project, zBase, level, side, zTopLimit, night) {
    const st = project.style, g = geom(), FH = st.floorH, z0 = zBase + level * FH;
    const zTop = Math.min(z0 + FH, zTopLimit);
    if (zTop <= z0 + 0.3) return;
    const a0 = side === 'left' ? g.ix0 : g.iy0, a1 = side === 'left' ? g.ix1 : g.iy1;
    let baseCol = side === 'left' ? st.wall : shade(st.wall, -0.11);
    // rezidans: zemin katında koyu/teal aks
    if (st.modern && level === 0 && side === 'right') baseCol = st.accent;
    poly(ctx, facePoly(side, a0, a1, z0, zTop), baseCol, 'rgba(40,40,32,.2)', 1.2);
    // kat silmesi
    if (zTop > z0 + 4.5) {
      const beltCol = side === 'left' ? st.wallAlt : shade(st.wallAlt, -0.12);
      poly(ctx, facePoly(side, a0, a1, z0, z0 + 4.5), beltCol);
    }
    // modern yatay çizgiler
    if (st.modern) {
      for (let k = 1; k < 3; k++) {
        const zz = z0 + FH * (0.16 + k * 0.3);
        if (zz > zTop - 2) continue;
        const l = faceLine(side, a0 + 0.15, a1 - 0.15, zz);
        line(ctx, l[0], l[1], 'rgba(30,60,58,.16)', 1.1, 'butt');
      }
    }
    // köşe pilastrı / vurgu
    if (!st.modern) {
      const pw = 0.085;
      const pc = side === 'left' ? 'rgba(255,250,240,.36)' : 'rgba(255,250,240,.18)';
      poly(ctx, facePoly(side, side === 'left' ? a1 - pw : a0, side === 'left' ? a1 : a0 + pw, z0, zTop), pc);
    }
    const ops = openingsFor(project, zBase, level)[side];
    ops.forEach((op) => {
      if (zTop <= op.zb + 0.6) return;
      if (op.type === 'door') drawDoor(ctx, side, op, zTop, st, isLit(level, side, op.bay, night));
      else drawWindow(ctx, side, op, zTop, st, isLit(level, side, op.bay, night), zTop >= op.zt);
    });
    // üst kat silmesi / saçak
    if (zTop >= z0 + FH - 0.1) {
      const l = faceLine(side, a0, a1, z0 + FH - 1);
      line(ctx, l[0], l[1], side === 'left' ? 'rgba(255,255,255,.3)' : 'rgba(255,255,255,.16)', 1.6, 'butt');
    }
  }

  function drawBalcony(ctx, project, zBase, level, side) {
    const st = project.style, g = geom(), FH = st.floorH, zf = zBase + level * FH;
    let ra, rb;
    if (st.modern) { ra = side === 'left' ? 1 : 1; rb = side === 'left' ? 3 : 2; }
    else { ra = side === 'left' ? 1 : 1; rb = side === 'left' ? 2 : 1; }
    const bays = side === 'left' ? st.bayX : st.bayY;
    const base = side === 'left' ? g.ix0 : g.iy0, len = side === 'left' ? g.dx : g.dy, bl = len / bays;
    const a = base + ra * bl + 0.07, b = base + (rb + 1) * bl - 0.07;
    const slabCol = { top: st.trim, left: shade(st.trim, -0.08), right: shade(st.trim, -0.2), edge: 'rgba(40,40,32,.24)' };
    if (side === 'left') {
      isoBox(ctx, a, g.iy1 - 0.02, b, g.iy1 + 0.46, zf - 6, zf - 1, slabCol);
      // korkuluk (cam + metal)
      const zr0 = zf - 1, zr1 = zf + 12;
      poly(ctx, facePoly('left', a + 0.03, b - 0.03, zr0, zr0 + 0.01), null);
      const p0 = P(a, g.iy1 + 0.45, zr1), p1 = P(b, g.iy1 + 0.45, zr1), p2 = P(b, g.iy1 + 0.45, zr0), p3 = P(a, g.iy1 + 0.45, zr0);
      const gg = ctx.createLinearGradient(p0[0], p0[1], p2[0], p2[1]);
      gg.addColorStop(0, 'rgba(124,188,201,.62)'); gg.addColorStop(1, 'rgba(74,140,158,.42)');
      poly(ctx, [p0, p1, p2, p3], gg, 'rgba(38,72,72,.55)', 1.2);
      line(ctx, p0, p1, st.frame, 2.6);
      line(ctx, [p0[0], p0[1] + 1], [p3[0], p3[1] + 1], 'rgba(255,255,255,.25)', 1);
      const posts = st.modern ? 5 : 4;
      for (let k = 1; k < posts; k++) {
        const t = k / posts, x = lerp(a, b, t);
        const q0 = P(x, g.iy1 + 0.45, zr0), q1 = P(x, g.iy1 + 0.45, zr1);
        line(ctx, q0, q1, 'rgba(38,72,72,.5)', 1.8);
      }
    } else {
      isoBox(ctx, g.ix1 - 0.02, a, g.ix1 + 0.46, b, zf - 6, zf - 1, slabCol);
      const zr0 = zf - 1, zr1 = zf + 12, xx = g.ix1 + 0.45;
      const p0 = P(xx, a, zr1), p1 = P(xx, b, zr1), p2 = P(xx, b, zr0), p3 = P(xx, a, zr0);
      const gg = ctx.createLinearGradient(p0[0], p0[1], p2[0], p2[1]);
      gg.addColorStop(0, 'rgba(100,166,182,.58)'); gg.addColorStop(1, 'rgba(58,120,140,.4)');
      poly(ctx, [p0, p1, p2, p3], gg, 'rgba(38,72,72,.55)', 1.2);
      line(ctx, p0, p1, st.frame, 2.6);
      const posts = 4;
      for (let k = 1; k < posts; k++) {
        const t = k / posts, y = lerp(a, b, t);
        const q0 = P(xx, y, zr0), q1 = P(xx, y, zr1);
        line(ctx, q0, q1, 'rgba(38,72,72,.5)', 1.8);
      }
    }
  }

  // ── Çatı ─────────────────────────────────────────────────────
  function drawRoof(ctx, project, zTop, alpha, vt, night) {
    if (alpha <= 0.01) return;
    const st = project.style;
    const ex0 = X0 - 0.34, ex1 = X1 + 0.34, ey0 = Y0 - 0.34, ey1 = Y1 + 0.34;
    ctx.save(); ctx.globalAlpha = alpha;
    if (st.roofType === 'hip') {
      const R = st.roofH, ry = (ey0 + ey1) / 2, rx0 = ex0 + 1.02, rx1 = ex1 - 1.02, zr = zTop + R;
      const ridgeL = [rx0, ry, zr], ridgeR = [rx1, ry, zr];
      // sağ omuz
      poly(ctx, [P(ex1, ey0, zTop), P(ex1, ey1, zTop), P(rx1, ry, zr)], st.roofDark, 'rgba(70,30,18,.4)', 1.3);
      // ön yüzey
      const front = [P(ex0, ey1, zTop), P(ex1, ey1, zTop), P(rx1, ry, zr), P(rx0, ry, zr)];
      const fg = ctx.createLinearGradient(front[0][0], front[0][1], front[2][0], front[2][1]);
      fg.addColorStop(0, shade(st.roofColor, 0.1)); fg.addColorStop(1, st.roofColor);
      poly(ctx, front, fg, 'rgba(70,30,18,.4)', 1.4);
      // kiremit sıraları (ön)
      ctx.save();
      ctx.beginPath(); ctx.moveTo(front[0][0], front[0][1]); front.forEach((p) => ctx.lineTo(p[0], p[1])); ctx.closePath(); ctx.clip();
      for (let t = 0.14; t < 1; t += 0.145) {
        const a = lerp3([ex0, ey1, zTop], ridgeL, t), b = lerp3([ex1, ey1, zTop], ridgeR, t);
        const pa = P(a[0], a[1], a[2]), pb = P(b[0], b[1], b[2]);
        line(ctx, pa, pb, 'rgba(85,32,18,.26)', 1.5, 'butt');
        for (let k = 0; k < 15; k++) {
          const u = (k + (t > 0.5 ? 0.5 : 0)) / 15;
          const p1 = lerpPt(pa, pb, u), p2 = lerpPt(pa, pb, Math.min(1, u + 0.02));
          line(ctx, p1, [p2[0], p2[1] + 5.5], 'rgba(255,205,165,.11)', 0.9, 'butt');
        }
      }
      ctx.restore();
      // sağ omuz kiremitleri
      const apex = P(rx1, ry, zr);
      for (let t = 0.16; t < 1; t += 0.17) {
        line(ctx, lerpPt(P(ex1, ey0, zTop), apex, t), lerpPt(P(ex1, ey1, zTop), apex, t), 'rgba(60,22,12,.25)', 1.3, 'butt');
      }
      // mahya ve saçak
      line(ctx, P(rx0, ry, zr), P(rx1, ry, zr), shade(st.roofColor, 0.32), 3.4);
      line(ctx, P(ex0, ey1, zTop), P(ex1, ey1, zTop), st.roofDark, 3);
      line(ctx, P(ex1, ey0, zTop), P(ex1, ey1, zTop), st.roofDark, 2.6);
      // baca
      const chx = X0 + 0.75;
      isoBox(ctx, chx, ry - 0.08, chx + 0.38, ry + 0.3, zr - 6, zr + 15, { top: '#d8cfc0', left: '#c3b7a5', right: '#a49786', edge: 'rgba(50,35,25,.3)' });
      isoBox(ctx, chx - 0.04, ry - 0.12, chx + 0.42, ry + 0.34, zr + 15, zr + 19, { top: st.roofDark, left: st.roofDark, right: shade(st.roofColor, -0.3), edge: 'rgba(50,25,15,.35)' });
    } else {
      const rx0 = X0 - 0.16, rx1 = X1 + 0.16, ry0 = Y0 - 0.16, ry1 = Y1 + 0.16;
      const wallCol = { top: st.trim, left: shade(st.wall, 0.02), right: shade(st.wall, -0.12), edge: 'rgba(40,40,32,.25)' };
      const parCol = { top: st.accent, left: st.modern ? st.accent : shade(st.wall, 0), right: st.modern ? shade(st.accent, -0.15) : shade(st.wall, -0.12), edge: 'rgba(40,40,32,.25)' };
      const PH = st.modern ? 11 : 9;
      // arka korkuluklar
      isoBox(ctx, rx0, ry0, rx1 + 0.0, ry0 + 0.14, zTop, zTop + PH, wallCol);
      isoBox(ctx, rx0, ry0, rx0 + 0.14, ry1, zTop, zTop + PH, wallCol);
      // merdiven kulesi
      const bx = rx0 + 0.62, by = ry0 + 0.58;
      isoBox(ctx, bx, by, bx + 0.95, by + 0.82, zTop, zTop + 23, { top: st.roofColor, left: st.wall, right: shade(st.wall, -0.13), edge: 'rgba(40,40,32,.25)' });
      poly(ctx, facePolyRaw(bx + 0.56, bx + 0.82, by + 0.82, zTop, zTop + 17, 'left'), '#356263', 'rgba(20,35,35,.35)', 1);
      poly(ctx, facePolyRaw(bx + 0.6, bx + 0.78, by + 0.82, zTop + 10, zTop + 15, 'left'), '#8cb9c3');
      // su deposu
      const wx = rx1 - 1.05, wy = ry0 + 1.0, wb = P(wx, wy, zTop), wtop = P(wx, wy, zTop + 24);
      ctx.fillStyle = 'rgba(20,25,22,.2)'; ctx.beginPath(); ctx.ellipse(wb[0] + 2, wb[1] + 3, 18, 8, 0, 0, 6.283); ctx.fill();
      const tg = ctx.createLinearGradient(wb[0] - 16, 0, wb[0] + 16, 0);
      tg.addColorStop(0, '#7f9ea3'); tg.addColorStop(0.45, '#5c7f86'); tg.addColorStop(1, '#3e5c63');
      ctx.fillStyle = tg; ctx.beginPath(); ctx.ellipse(wb[0], wb[1], 16, 7, 0, 0, Math.PI); ctx.lineTo(wtop[0] - 16, wtop[1]); ctx.ellipse(wtop[0], wtop[1], 16, 7, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(25,40,42,.4)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#a9c2c5'; ctx.beginPath(); ctx.ellipse(wtop[0], wtop[1], 16, 7, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#7f9da2'; ctx.beginPath(); ctx.ellipse(wtop[0], wtop[1] - 1, 9, 3.8, 0, 0, 6.283); ctx.fill();
      // güneş panelleri
      const panels = st.modern ? [[rx0 + 2.15, ry0 + 1.55], [rx0 + 2.15, ry0 + 2.2], [rx0 + 2.95, ry0 + 1.55], [rx0 + 2.95, ry0 + 2.2]]
        : [[rx0 + 2.1, ry0 + 1.75], [rx0 + 2.1, ry0 + 2.35]];
      panels.forEach((pp, i) => {
        const px = pp[0], py = pp[1], pw = 0.68, ph = 0.48, z = zTop + 4;
        const quad = [P(px, py, z), P(px + pw, py, z), P(px + pw, py + ph, z), P(px, py + ph, z)];
        poly(ctx, quad, '#1e4359', 'rgba(160,205,220,.65)', 1.2);
        poly(ctx, [P(px + 0.04, py + 0.05, z + 0.2), P(px + pw * 0.42, py + 0.05, z + 0.2), P(px + pw * 0.32, py + ph - 0.05, z + 0.2), P(px + 0.04, py + ph - 0.05, z + 0.2)], 'rgba(110,175,200,.28)');
        line(ctx, P(px + pw / 2, py, z), P(px + pw / 2, py + ph, z), 'rgba(170,215,228,.5)', 1);
        line(ctx, P(px, py + ph / 2, z), P(px + pw, py + ph / 2, z), 'rgba(170,215,228,.5)', 1);
        // ayaklar
        line(ctx, P(px + 0.06, py + 0.06, zTop), P(px + 0.06, py + 0.06, z), 'rgba(40,50,50,.65)', 1.8);
        line(ctx, P(px + pw - 0.06, py + ph - 0.06, zTop), P(px + pw - 0.06, py + ph - 0.06, z), 'rgba(40,50,50,.65)', 1.8);
      });
      if (st.modern) {
        // çatı bahçesi saksıları
        [[rx0 + 0.75, ry1 - 0.7], [rx0 + 1.45, ry1 - 0.7]].forEach((q) => {
          isoBox(ctx, q[0], q[1], q[0] + 0.46, q[1] + 0.34, zTop, zTop + 7, { top: '#57654f', left: '#9e8567', right: '#7f6950', edge: 'rgba(35,30,20,.25)' });
          const bp = P(q[0] + 0.23, q[1] + 0.17, zTop + 13);
          ctx.fillStyle = '#5e8f5a'; ctx.beginPath(); ctx.arc(bp[0] - 5, bp[1] + 2, 6, 0, 6.283); ctx.arc(bp[0] + 4, bp[1] - 1, 7, 0, 6.283); ctx.arc(bp[0] + 7, bp[1] + 3, 5, 0, 6.283); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.beginPath(); ctx.arc(bp[0] + 1, bp[1] - 4, 4.5, 0, 6.283); ctx.fill();
        });
      }
      // ön korkuluklar
      const frontCol = st.modern ? parCol : wallCol;
      isoBox(ctx, rx0, ry1 - 0.14, rx1, ry1, zTop, zTop + PH, frontCol);
      isoBox(ctx, rx1 - 0.14, ry0, rx1, ry1, zTop, zTop + PH, frontCol);
      if (st.modern) {
        line(ctx, P(rx0, ry1, zTop + PH), P(rx1, ry1, zTop + PH), shade(st.accent, 0.28), 2.2);
      }
      // çatı çıkış korkuluğu (küçük detay)
      if (!st.modern) {
        const vp = P(bx + 0.22, by + 0.25, zTop + 23);
        line(ctx, [vp[0] - 5, vp[1]], [vp[0] - 5, vp[1] - 10], '#8f9a97', 2);
        line(ctx, [vp[0] + 8, vp[1]], [vp[0] + 8, vp[1] - 10], '#8f9a97', 2);
        ctx.fillStyle = '#c1c9c6'; ctx.beginPath(); ctx.ellipse(vp[0] + 1.5, vp[1] - 12, 12, 4.5, 0, 0, 6.283); ctx.fill();
      }
    }
    ctx.restore();
  }
  // Çatıdaki düzlemsel (yüzeye paralel) dikdörtgen için ham poligon
  function facePolyRaw(a, b, y, z0, z1, side) {
    return [P(a, y, z1), P(b, y, z1), P(b, y, z0), P(a, y, z0)];
  }
