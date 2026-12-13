/* lock.js — รหัส 6 หลักแบบแอปธนาคาร (ต่อเครื่อง)
 * บัญชีที่เข้าระบบไว้ถูกเข้ารหัสด้วยกุญแจที่ได้จากรหัส 6 หลัก (PBKDF2 → AES-GCM)
 * ไม่รู้รหัส = อ่านบัญชีในเครื่องไม่ได้ · ใส่ผิด 5 ครั้ง = ลบบัญชีออกจากเครื่อง (ข้อมูลบนฐานข้อมูลอยู่ครบ)
 * FamLock(prefix).storage ใช้เป็นที่เก็บของ supabase-js ได้เลย
 */
(function (G) {
  'use strict';
  var ITER = 200000, MAX_FAILS = 5;
  var te = new TextEncoder(), td = new TextDecoder();
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }

  function derive(pin, salt) {
    return crypto.subtle.importKey('raw', te.encode(pin), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: ITER, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  async function seal(key, text) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, te.encode(text)));
    var out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    return b64(out);
  }
  async function open(key, s) {
    var a = unb64(s);
    return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: a.slice(0, 12) }, key, a.slice(12)));
  }

  // รหัสที่เดาง่ายเกินไป: เลขซ้ำทั้งหมด หรือเรียงขึ้น/ลง
  function weak(pin) {
    if (/^(\d)\1{5}$/.test(pin)) return true;
    var up = true, down = true;
    for (var i = 1; i < pin.length; i++) {
      var d = pin.charCodeAt(i) - pin.charCodeAt(i - 1);
      if (d !== 1) up = false;
      if (d !== -1) down = false;
    }
    return up || down;
  }

  function FamLock(prefix) {
    var K = prefix + 'lock', F = prefix + 'lock:fails', S = prefix + 'sec:';
    var key = null, mem = {};
    function secKeys() {
      var out = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(S) === 0) out.push(k); }
      return out;
    }
    var L = {
      MAX: MAX_FAILS,
      weak: weak,
      has: function () { return !!localStorage.getItem(K); },
      unlocked: function () { return !!key; },
      fails: function () { return +localStorage.getItem(F) || 0; },
      // ตั้งรหัสใหม่ (หรือเปลี่ยนรหัส) — ของที่เก็บไว้ถูกเข้ารหัสใหม่ด้วยรหัสนี้
      create: async function (pin) {
        if (key) for (var ks = secKeys(), i = 0; i < ks.length; i++) {
          try { mem[ks[i].slice(S.length)] = await open(key, localStorage.getItem(ks[i])); } catch (e) { /* ข้าม */ }
        }
        var salt = crypto.getRandomValues(new Uint8Array(16)), k = await derive(pin, salt);
        var check = await seal(k, 'บ้านเรา');
        secKeys().forEach(function (x) { localStorage.removeItem(x); });
        for (var n in mem) localStorage.setItem(S + n, await seal(k, mem[n]));
        localStorage.setItem(K, JSON.stringify({ v: 1, salt: b64(salt), check: check }));
        localStorage.removeItem(F);
        key = k;
      },
      // ปลดล็อก — ผิดคืน error ที่มี left = เหลืออีกกี่ครั้ง (0 = ลบออกจากเครื่องแล้ว)
      unlock: async function (pin) {
        var j = JSON.parse(localStorage.getItem(K) || 'null');
        if (!j) { var e0 = new Error('ยังไม่ได้ตั้งรหัส'); e0.left = 0; throw e0; }
        var k = await derive(pin, unb64(j.salt));
        try { await open(k, j.check); }
        catch (e) {
          var f = L.fails() + 1;
          localStorage.setItem(F, String(f));
          if (f >= MAX_FAILS) L.wipe();
          var err = new Error(f >= MAX_FAILS ? 'ใส่รหัสผิด ' + MAX_FAILS + ' ครั้ง เครื่องนี้ออกจากระบบแล้ว' : 'รหัสไม่ถูก');
          err.left = MAX_FAILS - f;
          throw err;
        }
        localStorage.removeItem(F);
        key = k;
      },
      // ล็อกกลับ (ไม่ลบอะไร) — ต้องใส่รหัสใหม่
      lock: function () { key = null; mem = {}; },
      wipe: function () {
        secKeys().forEach(function (x) { localStorage.removeItem(x); });
        localStorage.removeItem(K); localStorage.removeItem(F);
        key = null; mem = {};
      },
      // ที่เก็บของ supabase-js: ยังไม่ปลดล็อก = จำไว้ในหน่วยความจำอย่างเดียว
      storage: {
        getItem: async function (n) {
          if (Object.prototype.hasOwnProperty.call(mem, n)) return mem[n];
          var v = key && localStorage.getItem(S + n);
          if (!v) return null;
          try { mem[n] = await open(key, v); return mem[n]; } catch (e) { return null; }
        },
        setItem: async function (n, v) { mem[n] = v; if (key) localStorage.setItem(S + n, await seal(key, v)); },
        removeItem: async function (n) { delete mem[n]; localStorage.removeItem(S + n); },
      },
    };
    return L;
  }
  G.FamLock = FamLock;
})(window);
