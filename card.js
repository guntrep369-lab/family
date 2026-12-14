/* card.js — การ์ด "สวัสดีตอนเช้า" (C7) วาดด้วย canvas ทั้งใบ (ตัวหนังสือไทยวาดเอง ไม่ใช้ภาพ AI)
 * สีตามวันแบบไทย · ดอกไม้สุ่มจากวันที่ (วันเดียวกัน = ลายเดียวกัน · กด "เปลี่ยนลาย" = variant ถัดไป)
 * บนการ์ดไม่มีความรู้สึกของคนส่ง — เป็นเรื่องส่วนตัว ส่งเข้ากลุ่ม LINE ได้สบายใจ
 * G.FamCard.morning({ day: 'YYYY-MM-DD' (วันไทย), name, variant }) → Promise<canvas 1080×1080>
 */
(function (G) {
  'use strict';

  var DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
  // สีประจำวัน: base = กลีบดอก · light = พื้น · deep = ตัวหนังสือ · alt = ดอกคู่สี
  var COLORS = [
    { base: '#E2463F', light: '#FDE7E2', deep: '#9B1C17', alt: '#F7A99E' },
    { base: '#F2BB1D', light: '#FFF4CC', deep: '#7C5A00', alt: '#FFE27A' },
    { base: '#EC6C9E', light: '#FDE5EF', deep: '#9E2457', alt: '#F9B6CF' },
    { base: '#F4D35E', light: '#E1F3E3', deep: '#1B6430', alt: '#FFFFFF' },   // พุธ: ใบเขียวเยอะ ดอกขาว-เหลือง (ดอกเขียวบนใบเขียวมองไม่เห็น)
    { base: '#F28A26', light: '#FFE9D3', deep: '#984A03', alt: '#FFC48A' },
    { base: '#3B97DD', light: '#DFF0FC', deep: '#1A5788', alt: '#9ECDF2' },
    { base: '#8A5AC6', light: '#EEE4F8', deep: '#4F2C84', alt: '#C7AEE8' },
  ];
  var WISHES = [
    'ขอให้วันนี้เป็นวันที่ดี',
    'ขอให้สุขภาพแข็งแรง',
    'ขอให้มีความสุขมาก ๆ',
    'ขอให้ทุกคนในบ้านปลอดภัย',
    'ยิ้มเยอะ ๆ นะวันนี้',
    'กินข้าวให้อร่อย นอนหลับให้สบาย',
    'ขอให้โชคดีตลอดวัน',
    'ขอให้ราบรื่นทุกเรื่อง',
    'คิดถึงทุกคนนะ',
    'ขอให้มีแต่เรื่องดี ๆ',
    'ขอให้ใจสบาย ไม่เครียด',
    'ดูแลสุขภาพด้วยนะ',
    'ขอบคุณที่เป็นครอบครัวกัน',
    'ทำอะไรก็ขอให้สำเร็จ',
  ];
  var GOLD = '#F6C445', LEAF = '#3F8F4E', LEAF2 = '#2C6E3B', CREAM = '#FFFDF6', INK = '#3B3A36', INK2 = '#6D6A62';
  var W = 1080;

  function rng(seed) { // mulberry32 — วันเดิม variant เดิม ได้ลายเดิมทุกเครื่อง
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function parts(day) { var p = String(day).split('-').map(Number); return { y: p[0], m: p[1], d: p[2] }; }
  function weekday(day) { var p = parts(day); return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); }
  function dayNo(day) { var p = parts(day); return Math.floor(Date.UTC(p.y, p.m - 1, p.d) / 864e5); }
  function thaiDate(day) {
    var p = parts(day);
    return new Date(Date.UTC(p.y, p.m - 1, p.d, 5)).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
  }
  function mix(a, b, t) { // ผสมสี hex
    var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
    var r = Math.round(((x >> 16) & 255) * (1 - t) + ((y >> 16) & 255) * t);
    var g = Math.round(((x >> 8) & 255) * (1 - t) + ((y >> 8) & 255) * t);
    var bl = Math.round((x & 255) * (1 - t) + (y & 255) * t);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
  }

  async function fonts() {
    if (!document.fonts || !document.fonts.load) return;
    try {
      await Promise.all([document.fonts.load('600 160px Pridi'), document.fonts.load('500 48px "IBM Plex Sans Thai Looped"'),
        document.fonts.load('600 48px "IBM Plex Sans Thai Looped"')]);
    } catch (e) { /* ใช้ฟอนต์เครื่องแทน */ }
  }

  /* ── ชิ้นส่วน ── */
  function leaf(g, x, y, len, wid, rot) {
    g.save(); g.translate(x, y); g.rotate(rot);
    var gr = g.createLinearGradient(0, 0, 0, -len);
    gr.addColorStop(0, LEAF2); gr.addColorStop(1, LEAF);
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(wid, -len * 0.25, wid * 0.8, -len * 0.8, 0, -len);
    g.bezierCurveTo(-wid * 0.8, -len * 0.8, -wid, -len * 0.25, 0, 0);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = Math.max(1.5, wid * 0.07);
    g.beginPath(); g.moveTo(0, -len * 0.05); g.quadraticCurveTo(wid * 0.12, -len * 0.5, 0, -len * 0.92); g.stroke();
    g.restore();
  }
  function petal(g, r, w) {
    g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(w, -r * 0.18, w * 1.12, -r * 0.88, 0, -r);
    g.bezierCurveTo(-w * 1.12, -r * 0.88, -w, -r * 0.18, 0, 0);
  }
  function shade(g, on) {
    g.shadowColor = on ? 'rgba(60,40,20,.18)' : 'transparent';
    g.shadowBlur = on ? 14 : 0; g.shadowOffsetY = on ? 5 : 0;
  }
  // ดอกกลม 2 ชั้น (แบบดอกชบา/คามิเลีย)
  function bloom(g, x, y, r, col, rot) {
    g.save(); g.translate(x, y); g.rotate(rot);
    var layers = [[1, 6, 0.62, col], [0.72, 6, 0.6, mix(col, '#ffffff', 0.18)], [0.44, 5, 0.62, mix(col, '#ffffff', 0.32)]];
    layers.forEach(function (L, li) {
      var rr = r * L[0];
      for (var i = 0; i < L[1]; i++) {
        g.save(); g.rotate(i * Math.PI * 2 / L[1] + li * 0.45);
        var gr = g.createLinearGradient(0, 0, 0, -rr);
        gr.addColorStop(0, mix(L[3], '#000000', 0.18)); gr.addColorStop(0.55, L[3]); gr.addColorStop(1, mix(L[3], '#ffffff', 0.25));
        g.fillStyle = gr; shade(g, li === 0);
        petal(g, rr, rr * L[2]); g.fill();
        g.restore();
      }
    });
    shade(g, false);
    var c = g.createRadialGradient(0, -r * 0.04, 1, 0, 0, r * 0.2);
    c.addColorStop(0, '#FFE9A0'); c.addColorStop(1, GOLD);
    g.fillStyle = c; g.beginPath(); g.arc(0, 0, r * 0.17, 0, Math.PI * 2); g.fill();
    g.fillStyle = mix(GOLD, '#7a4a00', 0.45);
    for (var k = 0; k < 9; k++) { var a = k * 2.4, d = r * 0.09 * Math.sqrt((k + 1) / 9); g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.018 + 1, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }
  // ลีลาวดี 5 กลีบบิด ใจกลางเหลือง
  function plumeria(g, x, y, r, col, rot) {
    g.save(); g.translate(x, y); g.rotate(rot);
    for (var i = 0; i < 5; i++) {
      g.save(); g.rotate(i * Math.PI * 2 / 5);
      var gr = g.createLinearGradient(0, 0, r * 0.2, -r);
      gr.addColorStop(0, GOLD); gr.addColorStop(0.38, mix(GOLD, col, 0.7)); gr.addColorStop(0.6, col); gr.addColorStop(1, mix(col, '#ffffff', 0.15));
      g.fillStyle = gr; shade(g, true);
      g.beginPath(); g.moveTo(0, 0);
      g.bezierCurveTo(r * 0.62, -r * 0.08, r * 0.78, -r * 0.84, r * 0.12, -r);
      g.bezierCurveTo(-r * 0.32, -r * 1.02, -r * 0.36, -r * 0.36, 0, 0);
      g.fill();
      shade(g, false);
      g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(r * 0.06, -r * 0.2); g.quadraticCurveTo(r * 0.3, -r * 0.55, r * 0.16, -r * 0.9); g.stroke();
      g.restore();
    }
    g.restore();
  }
  // ดอกเดซี่กลีบเล็กยาว
  function daisy(g, x, y, r, col, rot) {
    g.save(); g.translate(x, y); g.rotate(rot);
    var n = 14;
    for (var i = 0; i < n; i++) {
      g.save(); g.rotate(i * Math.PI * 2 / n);
      var gr = g.createLinearGradient(0, 0, 0, -r);
      gr.addColorStop(0, mix(col, '#000000', 0.1)); gr.addColorStop(1, col);
      g.fillStyle = gr; shade(g, i % 2 === 0);
      petal(g, r, r * 0.17); g.fill();
      g.restore();
    }
    shade(g, false);
    var c = g.createRadialGradient(-r * 0.05, -r * 0.05, 1, 0, 0, r * 0.26);
    c.addColorStop(0, '#FFD866'); c.addColorStop(1, '#E09A12');
    g.fillStyle = c; g.beginPath(); g.arc(0, 0, r * 0.24, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  // ช่อดอกเล็ก ๆ
  function sprig(g, x, y, r, col, rnd) {
    for (var i = 0; i < 6; i++) {
      var a = rnd() * Math.PI * 2, d = rnd() * r;
      var px = x + Math.cos(a) * d, py = y + Math.sin(a) * d, s = r * (0.12 + rnd() * 0.08);
      g.fillStyle = col;
      for (var k = 0; k < 5; k++) {
        var b = k * Math.PI * 2 / 5;
        g.beginPath(); g.arc(px + Math.cos(b) * s * 0.7, py + Math.sin(b) * s * 0.7, s * 0.55, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = GOLD; g.beginPath(); g.arc(px, py, s * 0.35, 0, Math.PI * 2); g.fill();
    }
  }
  function sparkle(g, x, y, s, a) {
    g.save(); g.translate(x, y); g.globalAlpha = a; g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(0, -s); g.quadraticCurveTo(s * 0.14, -s * 0.14, s, 0); g.quadraticCurveTo(s * 0.14, s * 0.14, 0, s);
    g.quadraticCurveTo(-s * 0.14, s * 0.14, -s, 0); g.quadraticCurveTo(-s * 0.14, -s * 0.14, 0, -s); g.fill();
    g.restore();
  }

  /* กลุ่มดอกไม้: list ของ [x, y, r] + ใบไม้ใต้ดอก */
  function cluster(g, spots, pal, rnd, leafOut, lenK) {
    var kinds = [bloom, plumeria, daisy];
    spots.forEach(function (s) { // ใบไม้ก่อน (อยู่ข้างหลัง)
      var n = 2 + Math.floor(rnd() * 2);
      for (var i = 0; i < n; i++) leaf(g, s[0], s[1], s[2] * lenK * (1 + rnd() * 0.3), s[2] * 0.42, leafOut + (rnd() - 0.5) * 2.4);
    });
    spots.forEach(function (s, i) {
      var f = kinds[(i + Math.floor(rnd() * 3)) % 3];
      var col = f === daisy ? (rnd() < 0.6 ? '#FFFFFF' : pal.alt) : f === plumeria ? (rnd() < 0.5 ? '#FFFDF8' : pal.alt) : (rnd() < 0.65 ? pal.base : pal.alt);
      f(g, s[0], s[1], s[2], col, rnd() * Math.PI * 2);
    });
  }

  async function morning(o) {
    await fonts();
    var day = o.day, wd = weekday(day), pal = COLORS[wd], v = o.variant || 0;
    var rnd = rng(dayNo(day) * 31 + v * 7919 + 17);
    var cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = W; cv.height = W;

    // พื้น: สีอ่อนประจำวัน → ครีม + แดดเช้ามุมขวาบน
    var bg = g.createLinearGradient(0, 0, 0, W);
    bg.addColorStop(0, pal.light); bg.addColorStop(0.62, mix(pal.light, CREAM, 0.6)); bg.addColorStop(1, CREAM);
    g.fillStyle = bg; g.fillRect(0, 0, W, W);
    var sx = W - 150, sy = 140;
    g.save(); g.globalAlpha = 0.1; g.fillStyle = '#FFFFFF';
    for (var i = 0; i < 14; i++) {
      var a = Math.PI * 0.5 + i * (Math.PI * 0.78 / 13);
      g.beginPath(); g.moveTo(sx, sy);
      g.lineTo(sx + Math.cos(a - 0.04) * 1500, sy + Math.sin(a - 0.04) * 1500);
      g.lineTo(sx + Math.cos(a + 0.04) * 1500, sy + Math.sin(a + 0.04) * 1500); g.fill();
    }
    g.restore();
    var sun = g.createRadialGradient(sx, sy, 10, sx, sy, 330);
    sun.addColorStop(0, 'rgba(255,236,170,.95)'); sun.addColorStop(0.28, 'rgba(255,214,120,.55)'); sun.addColorStop(1, 'rgba(255,214,120,0)');
    g.fillStyle = sun; g.fillRect(0, 0, W, W);
    g.fillStyle = '#FFE7A1'; g.beginPath(); g.arc(sx, sy, 62, 0, Math.PI * 2); g.fill();
    for (var s = 0; s < 9; s++) sparkle(g, 560 + rnd() * 480, 40 + rnd() * 300, 8 + rnd() * 14, 0.5 + rnd() * 0.4);

    // ดอกไม้: มุมซ้ายบน + แนวล่าง (กลางว่างไว้ให้ตัวหนังสือ)
    var top = [[70, 70, 96], [205, 40, 66], [40, 215, 62], [170, 165, 44]];
    cluster(g, top, pal, rnd, Math.PI * 0.75, 1.5);
    sprig(g, 270, 120, 46, pal.alt, rnd);
    var bottom = [];
    for (var x = -30, k = 0; x < W + 80; k++) {
      var r = 70 + rnd() * 58;
      bottom.push([x, W - 70 + (k % 2 ? -46 : 6) + (rnd() - 0.5) * 30, r]);
      x += r * 1.35;
    }
    sprig(g, 150, W - 200, 50, '#FFFFFF', rnd); sprig(g, W - 170, W - 210, 50, pal.alt, rnd);
    cluster(g, bottom, pal, rnd, 0, 1.2);   // ใบไม่สูงเกินจนชนคำอวยพร

    // ตัวหนังสือ
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
    g.font = '500 40px "IBM Plex Sans Thai Looped", sans-serif'; g.fillStyle = INK2;
    g.fillText(thaiDate(day), W / 2, 312);
    function big(text, y, size, maxW) {
      var s2 = size;
      do { g.font = '600 ' + s2 + 'px Pridi, serif'; s2 -= 4; } while (g.measureText(text).width > maxW && s2 > 40);
      g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 20; g.strokeText(text, W / 2, y);
      g.shadowColor = 'rgba(0,0,0,.12)'; g.shadowBlur = 10; g.shadowOffsetY = 4;
      g.fillStyle = pal.deep; g.fillText(text, W / 2, y);
      g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
    }
    big('สวัสดี', 468, 176, 820);
    big('วัน' + DAYS[wd], 622, 150, 900);
    var wish = WISHES[(dayNo(day) + v) % WISHES.length];
    g.font = '500 50px "IBM Plex Sans Thai Looped", sans-serif'; g.fillStyle = INK;
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 10;
    g.strokeText(wish, W / 2, 712); g.fillText(wish, W / 2, 712);
    if (o.name) {
      var from = 'ด้วยรัก จาก ' + o.name;
      g.font = '600 40px "IBM Plex Sans Thai Looped", sans-serif'; g.fillStyle = pal.deep;
      g.strokeText(from, W / 2, 782); g.fillText(from, W / 2, 782);
    }
    return cv;
  }

  G.FamCard = { morning: morning, DAYS: DAYS, COLORS: COLORS, weekday: weekday };
})(window);
