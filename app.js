/* app.js — หน้าจอของแอป "บ้านเรา"
 * หน้า: #home บ้าน · #debts สมุดหนี้ · #debt/<id> หนี้ก้อนเดียว · #me ฉัน
 */
(function (G) {
  'use strict';

  var S = { api: null, sess: null, info: null, debts: [], stamped: null, install: null, pin: null, lock: null };
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var app = $('#app'), sheet = $('#sheet'), toastEl = $('#toast');

  /* ── ตัวช่วย ─────────────────────────────────────────────────────────────── */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var NF = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 2 });
  function money(n) { return NF.format(Math.round(Number(n) * 100) / 100); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return iso(new Date()); }
  function parse(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +(p[2] || 1)); }
  function dShort(s) {
    var d = parse(s), o = { day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) o.year = '2-digit';
    return d.toLocaleDateString('th-TH', o);
  }
  function dLong(s) { return parse(s).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' }); }
  function monthName(ym, style) { return parse(ym + '-01').toLocaleDateString('th-TH', style === 'short' ? { month: 'short' } : { month: 'long', year: 'numeric' }); }
  function addMonths(ym, k) { var d = parse(ym + '-01'); d.setMonth(d.getMonth() + k); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function daysIn(ym) { var d = parse(ym + '-01'); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); }
  function round2(n) { return Math.round(n * 100) / 100; }
  // ตัวย่อในวงกลม: ข้ามสระหน้า เช่น แม่ → ม
  function initial(n) { return String(n || '?').replace(/^[เแโใไ]/, '').slice(0, 1); }

  var IC = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>',
    book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H19v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H19v-3"/><path d="M8 7h7M8 10.5h7"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    chev: '<path d="m9 18 6-6-6-6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    slip: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.2"/>',
    key: '<circle cx="8" cy="14" r="4"/><path d="m11 11 8-8M16 6l2.5 2.5M14 8l2 2"/>',
    del: '<path d="M9 5h11v14H9l-6-7z"/><path d="m12.5 9.5 5 5M17.5 9.5l-5 5"/>',
    share: '<path d="M12 15V3M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v8h14v-8"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  };
  function icon(n, cls) {
    return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[n] + '</svg>';
  }

  function toast(msg, bad) {
    toastEl.textContent = msg;
    toastEl.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { toastEl.className = 'toast' + (bad ? ' bad' : ''); }, bad ? 4200 : 2400);
  }

  // ปุ่มที่กดแล้วรอ — กันกดซ้ำ แจ้งผิดพลาดเป็นภาษาไทย
  async function busy(btn, fn) {
    if (btn && btn.disabled) return;
    var label = btn && btn.innerHTML;
    if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
    try { return await fn(); }
    catch (e) { toast(G.FamData.thaiError(e), true); throw e; }
    finally { if (btn && btn.isConnected) { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.innerHTML = label; } }
  }
  function quiet(p) { return p.catch(function () {}); }

  /* ── ข้อมูลที่คิดจากรายการ ──────────────────────────────────────────────────── */
  function me() { return S.info && S.info.me; }
  function members() { return (S.info && S.info.members) || []; }
  function member(id) { return members().find(function (m) { return m.id === id; }) || { id: id, name: 'คนในบ้าน', linked: false }; }
  function who(id) { return id === me().id ? 'เรา' : member(id).name; }

  function side(d) {
    var iBorrow = d.borrower === me().id, other = member(iBorrow ? d.lender : d.borrower);
    return {
      iBorrow: iBorrow, other: other,
      head: iBorrow ? 'ยืม' + other.name : other.name + 'ยืมเรา',
      owes: iBorrow ? 'เรายังค้าง' + other.name : other.name + 'ยังค้างเรา',
    };
  }

  function calc(d) {
    var es = (d.entries || []).slice().sort(function (a, b) {
      return a.on_date < b.on_date ? -1 : a.on_date > b.on_date ? 1 : a.at < b.at ? -1 : a.at > b.at ? 1 : 0;
    });
    var bal = 0, lent = 0, back = 0, byMonth = {};
    var rows = es.map(function (e) {
      var a = Number(e.amount), ym = e.on_date.slice(0, 7);
      if (e.kind === 'borrow') { bal += a; lent += a; } else { bal -= a; back += a; byMonth[ym] = round2((byMonth[ym] || 0) + a); }
      bal = round2(bal);
      return Object.assign({}, e, { bal: bal });
    });
    return { rows: rows, bal: bal, lent: round2(lent), back: round2(back), byMonth: byMonth, first: es.length ? es[0].on_date.slice(0, 7) : today().slice(0, 7) };
  }

  function plan(d, c) {
    var p = Number(d.plan_amount);
    if (!(p > 0)) return null;
    var t = today(), ym = t.slice(0, 7), paid = c.byMonth[ym] || 0, bal = Math.max(0, c.bal);
    var need = round2(Math.max(0, Math.min(p - paid, bal)));
    var due = Math.min(d.plan_day || daysIn(ym), daysIn(ym)), day = +t.slice(8);
    var after = Math.ceil(round2(bal - need) / p);
    var months = [];
    for (var k = 5; k >= 0; k--) {
      var m = addMonths(ym, -k), s = c.byMonth[m] || 0;
      if (m < c.first || (m === c.first && !s)) continue; // เดือนที่เพิ่งยืม ยังไม่ถึงงวด
      months.push({ ym: m, paid: s, st: s >= p ? 'full' : s > 0 ? 'part' : 'none', now: m === ym });
    }
    return {
      amount: p, due: due, paid: paid, need: need, months: months,
      left: bal > 0 ? after + (need > 0 ? 1 : 0) : 0,
      end: bal > 0 ? addMonths(ym, after) : null,
      late: need > 0 && day > due, daysTo: due - day,
    };
  }

  function todos() {
    var mine = me().id, out = [];
    S.debts.forEach(function (d) {
      if (d.closed) return;
      var v = side(d);
      (d.entries || []).forEach(function (e) { if (e.created_by !== mine && !e.ok_at) out.push({ t: 'ok', d: d, e: e, v: v }); });
      if (v.iBorrow) { var p = plan(d, calc(d)); if (p && p.need > 0) out.push({ t: 'due', d: d, v: v, p: p }); }
    });
    return out;
  }

  /* ── โหลด ──────────────────────────────────────────────────────────────── */
  async function load() {
    S.sess = await S.api.session();
    S.info = S.sess ? await S.api.me() : null;
    if (S.info && S.info.me && S.lock.unlocked()) localStorage.setItem(whoKey(), S.info.me.name);
    S.debts = S.info && S.info.me && S.info.me.active ? await S.api.debts() : [];
  }
  async function reload() {
    try { await load(); } catch (e) { toast(G.FamData.thaiError(e), true); }
    render();
  }

  /* ── วาดหน้า ───────────────────────────────────────────────────────────── */
  function route() {
    var h = location.hash.replace(/^#/, '');
    if (/^debt\//.test(h)) return { tab: 'debts', page: 'debt', id: h.slice(5) };
    if (h === 'debts' || h === 'me') return { tab: h, page: h };
    return { tab: 'home', page: 'home' };
  }

  function render() {
    S.pin = null;
    document.body.classList.remove('no-tabs');
    if (!S.sess) return paintStart();
    var m = me();
    if (!m || !m.active) { document.body.classList.add('no-tabs'); return paintJoin(); }
    var r = route(), html;
    if (r.page === 'debt') html = pageDebt(r.id);
    else if (r.page === 'debts') html = pageDebts();
    else if (r.page === 'me') html = pageMe();
    else html = pageHome();
    var badge = todos().filter(function (x) { return x.t === 'ok'; }).length;
    app.innerHTML =
      '<div class="shell">' +
      (S.api.demo ? '<div class="demo-bar">โหมดทดลอง ข้อมูลอยู่ในเครื่องนี้เท่านั้น</div>' : '') +
      '<main class="main">' + html + '</main>' +
      '<nav class="tabs" aria-label="เมนูหลัก">' +
      [['home', 'บ้าน', 'home'], ['debts', 'สมุดหนี้', 'book'], ['me', 'ฉัน', 'user']].map(function (t) {
        var on = r.tab === t[0];
        var dot = t[0] === 'home' && badge;
        return '<a class="tab' + (on ? ' on' : '') + '" href="#' + t[0] + '"' + (on ? ' aria-current="page"' : '') +
          ' aria-label="' + t[1] + (dot ? ' (รอยืนยัน ' + badge + ')' : '') + '">' +
          icon(t[2]) + '<span>' + t[1] + '</span>' +
          (dot ? '<span class="dot" aria-hidden="true">' + badge + '</span>' : '') + '</a>';
      }).join('') +
      '</nav></div>';
    if (S.stamped) {
      var st = app.querySelector('[data-stamp="' + S.stamped + '"]');
      if (st) st.classList.add('new');
      S.stamped = null;
    }
  }

  /* ── เข้าแอป ──────────────────────────────────────────────────────────────
   * เปิดแอป → ใส่รหัส 6 หลักของเครื่องนี้ (เหมือนแอปธนาคาร)
   * ครั้งแรกในเครื่อง → รหัสเชิญ 6 หลักจากผู้ดูแล (ไม่ต้องมีอีเมล) หรือ อีเมล + รหัสผ่าน → ตั้งรหัส 6 หลัก */
  function whoKey() { return (S.demo ? 'fam:demo:' : 'fam:') + 'who'; }
  async function leave(msg) { // ออกจากเครื่องนี้ แล้วกลับหน้าแรก
    closeSheet();
    S.leaving = true;
    try { await S.api.signOut(); } finally { S.leaving = false; }
    S.lock.wipe(); localStorage.removeItem(whoKey());
    S.sess = null; S.info = null; S.debts = [];
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    paintStart(msg);
  }
  function lineNote() {
    if (!/\bLine\//i.test(navigator.userAgent)) return '';
    var ext = location.href.replace(/#.*$/, '') + (location.search ? '&' : '?') + 'openExternalBrowser=1';
    return '<p class="note-box" style="margin:0 0 14px">เปิดจาก LINE อยู่ <a href="' + esc(ext) + '">เปิดใน Chrome / Safari</a> จะติดตั้งเป็นแอปได้</p>';
  }
  function cover() {
    return '<section class="cover"><div class="cover-in">' +
      '<h1 class="cover-title">บ้านเรา</h1><div class="cover-line"></div>' +
      '<p class="cover-sub">จดเงินที่ยืมกันในบ้าน<br>ดูยอดค้างได้ทุกเมื่อจากมือถือ</p></div></section>';
  }

  /* หน้าแรกของเครื่องที่ยังไม่ได้เข้า */
  function paintStart(msg) {
    S.pin = null;
    document.body.classList.add('no-tabs');
    app.innerHTML = cover() + '<div class="login"><div class="page">' +
      (msg ? '<p class="note-box" role="alert" style="margin:0 0 14px">' + esc(msg) + '</p>' : '') +
      lineNote() +
      (S.demo ? '<p class="note-box" style="margin:0 0 14px">โหมดทดลอง: อีเมล me@demo รหัสผ่าน demo</p>' : '') +
      '<button class="btn primary wide" data-act="go-code">ใส่รหัสเชิญ 6 หลัก</button>' +
      '<p class="hint" style="text-align:center;margin-top:8px">ไม่มีอีเมลก็ใช้ได้ ขอรหัสเชิญจากผู้ดูแลในบ้าน</p>' +
      '<div class="or"><span>หรือ</span></div>' +
      '<button class="btn wide" data-act="go-email">เข้าด้วยอีเมล</button>' +
      '</div></div>';
  }

  /* อีเมล + รหัสผ่าน (ผู้ดูแล / คนที่มีอีเมล) */
  function paintLogin(mode) {
    S.pin = null;
    mode = mode || 'in';
    document.body.classList.add('no-tabs');
    app.innerHTML = cover() +
      '<div class="login"><form class="page" id="login-form" novalidate>' +
      '<button type="button" class="back" data-act="go-start">' + icon('back') + 'กลับ</button>' +
      (S.demo ? '<p class="note-box" style="margin:0 0 14px">โหมดทดลอง: ใช้ me@demo / demo</p>' : '') +
      '<div class="seg" role="radiogroup" aria-label="เลือก">' +
      '<label><input type="radio" name="mode" value="in"' + (mode === 'in' ? ' checked' : '') + '><span>เข้าสู่ระบบ</span></label>' +
      '<label><input type="radio" name="mode" value="up"' + (mode === 'up' ? ' checked' : '') + '><span>สมัครใหม่</span></label>' +
      '</div>' +
      '<label class="field"><span>อีเมล</span><input class="input" type="email" name="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" required value="' + esc(localStorage.getItem('fam:email') || '') + '"></label>' +
      '<label class="field"><span>รหัสผ่าน' + (mode === 'up' ? ' (อย่างน้อย 6 ตัว)' : '') + '</span><div class="pass">' +
      '<input class="input" type="password" name="pw" autocomplete="' + (mode === 'up' ? 'new-password' : 'current-password') + '" required minlength="6">' +
      '<button type="button" data-act="show-pw" aria-label="แสดงรหัสผ่าน">แสดง</button></div></label>' +
      '<p class="err" id="login-err" role="alert"></p>' +
      '<button class="btn primary wide" style="margin-top:18px" type="submit">' + (mode === 'up' ? 'สมัคร' : 'เข้าสู่ระบบ') + '</button>' +
      '<p class="hint">' + (mode === 'up' ? 'สมัครแล้ว ผู้ดูแลในบ้านต้องกดรับก่อน จึงจะเห็นข้อมูล' : 'ขั้นต่อไปจะให้ตั้งรหัส 6 หลัก ไว้เปิดแอปในเครื่องนี้') + '</p>' +
      '</form></div>';
    var f = $('#login-form');
    f.addEventListener('change', function (e) {
      if (e.target.name === 'mode') { var em = f.email.value; paintLogin(e.target.value); $('#login-form').email.value = em; }
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = f.email.value.trim(), pw = f.pw.value, err = $('#login-err'), btn = f.querySelector('[type=submit]');
      err.textContent = '';
      if (!email || !pw) { err.textContent = 'ใส่อีเมลและรหัสผ่าน'; return; }
      busy(btn, async function () {
        if (mode === 'up') await S.api.signUp(email, pw); else await S.api.signIn(email, pw);
        localStorage.setItem('fam:email', email);
        await load();
        paintPinCreate({ name: me() && me().name });
      }).catch(function (x) { err.textContent = G.FamData.thaiError(x); });
    });
  }

  /* แป้นตัวเลข 6 หลัก — o: {title, sub, left: [ป้าย, fn], done(pin) → Promise, fail(err) → ข้อความ} */
  function pinScreen(o) {
    document.body.classList.add('no-tabs');
    var val = '', working = false, keys = '';
    for (var n = 1; n <= 9; n++) keys += '<button type="button" data-k="' + n + '">' + n + '</button>';
    keys += (o.left ? '<button type="button" class="pad-txt" data-k="L">' + esc(o.left[0]) + '</button>' : '<span></span>') +
      '<button type="button" data-k="0">0</button>' +
      '<button type="button" class="pad-txt" data-k="B" aria-label="ลบตัวเลข">' + icon('del') + '</button>';
    app.innerHTML = '<main class="pin-wrap"><div class="pin">' +
      '<div class="pin-mark" aria-hidden="true">' + icon(o.mark || 'lock') + '</div>' +
      '<h1 id="pin-title">' + esc(o.title) + '</h1>' +
      '<p class="muted pin-sub">' + esc(o.sub || '') + '</p>' +
      '<div class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
      '<p class="pin-msg" role="alert" aria-live="assertive">' + esc(o.msg || '') + '</p>' +
      '<div class="pad" role="group" aria-labelledby="pin-title">' + keys + '</div>' +
      (o.foot || '') + '</div></main>';
    var dots = app.querySelectorAll('.dots i'), msg = $('.pin-msg', app), box = $('.dots', app);
    function draw() { for (var i = 0; i < 6; i++) dots[i].classList.toggle('on', i < val.length); }
    async function submit() {
      working = true; msg.textContent = o.wait || 'กำลังเปิด…'; msg.classList.remove('bad');
      try { await o.done(val); }
      catch (e) {
        if (!app.contains(box)) return; // ไปหน้าอื่นแล้ว
        var t = o.fail ? o.fail(e) : G.FamData.thaiError(e);
        if (t == null) return;
        msg.textContent = t; msg.classList.add('bad');
        box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
        val = ''; draw();
      } finally { working = false; }
    }
    S.pin = {
      key: function (k) {
        if (working) return;
        if (k === 'L') return o.left && o.left[1]();
        if (k === 'B') { val = val.slice(0, -1); draw(); return; }
        if (val.length >= 6) return;
        val += k; draw();
        if (val.length === 6) submit();
      },
      fill: function (code) { val = code; draw(); submit(); },
    };
    draw();
  }

  /* เปิดแอป: ใส่รหัส 6 หลักของเครื่องนี้ */
  function paintUnlock() {
    var name = localStorage.getItem(whoKey());
    pinScreen({
      title: 'ใส่รหัส 6 หลัก', sub: name ? 'สวัสดี ' + name : 'บ้านเรา',
      left: ['ลืมรหัส', function () {
        if (confirm('ลืมรหัส: เครื่องนี้จะออกจากระบบ แล้วเข้าใหม่ด้วยรหัสเชิญจากผู้ดูแล หรืออีเมล ข้อมูลในบ้านไม่หาย ทำต่อไหม?')) leave();
      }],
      done: async function (pin) {
        await S.lock.unlock(pin);
        await load();
        if (!S.sess) return leave('เครื่องนี้หลุดจากระบบ เข้าใหม่อีกครั้ง');
        S.seen = Date.now(); render();
      },
      fail: function (e) {
        if (e.left === undefined) return G.FamData.thaiError(e);
        if (e.left <= 0) { leave(e.message + ' — เข้าใหม่ด้วยรหัสเชิญจากผู้ดูแล หรืออีเมล'); return null; }
        return e.left <= 3 ? 'รหัสไม่ถูก เหลืออีก ' + e.left + ' ครั้ง' : 'รหัสไม่ถูก';
      },
    });
  }

  /* รหัสเชิญ 6 หลักจากผู้ดูแล */
  function paintCode(prefill) {
    pinScreen({
      mark: 'key', title: 'ใส่รหัสเชิญ', sub: 'รหัส 6 หลักที่ได้จากผู้ดูแลในบ้าน', wait: 'กำลังเช็กรหัส…',
      left: ['กลับ', function () { paintStart(); }],
      done: async function (code) {
        var r = await S.api.invitePeek(code);
        paintPinCreate({ name: r.name, invite: code });
      },
    });
    if (prefill) S.pin.fill(prefill);
  }

  /* ลิงก์เชิญเปิดในเครื่องที่มีบัญชีอยู่แล้ว */
  function paintInviteSwitch(code) {
    S.pin = null;
    document.body.classList.add('no-tabs');
    app.innerHTML = '<main class="main"><div class="page" style="margin-top:24px;padding:24px 20px">' +
      '<h1>ใช้รหัสเชิญในเครื่องนี้?</h1><p class="muted" style="margin-top:8px">เครื่องนี้มีคนเข้าระบบไว้แล้ว ถ้าใช้รหัสเชิญ คนเดิมจะออกจากเครื่องนี้ (ข้อมูลไม่หาย)</p>' +
      '<div class="btn-row" style="margin-top:18px"><button class="btn primary" data-act="invite-here" data-code="' + esc(code) + '">ใช้รหัสเชิญ</button>' +
      '<button class="btn" data-act="go-unlock">ไม่ใช้ เปิดของเดิม</button></div></div></main>';
  }

  /* ตั้งรหัส 6 หลัก (2 รอบ) — ctx: {name, invite, change} */
  function paintPinCreate(ctx, msg) {
    var first = null;
    pinScreen({
      title: ctx.change ? 'ตั้งรหัสใหม่ 6 หลัก' : 'ตั้งรหัส 6 หลัก', msg: msg,
      sub: (ctx.name ? 'สวัสดี ' + ctx.name + '\n' : '') + 'ใช้รหัสนี้เปิดแอปในเครื่องนี้ทุกครั้ง',
      left: ctx.change ? ['ยกเลิก', function () { render(); }] : ['ยกเลิก', function () { leave(); }],
      wait: ' ',
      done: async function (pin) {
        if (S.lock.weak(pin)) throw new Error('รหัสนี้เดาง่ายไป ลองเลขอื่น');
        first = pin;
        pinScreen({
          title: 'ใส่รหัสเดิมอีกครั้ง', sub: 'กันกดผิด',
          left: ['เริ่มใหม่', function () { paintPinCreate(ctx); }],
          wait: 'กำลังบันทึก…',
          done: async function (pin2) {
            if (pin2 !== first) return paintPinCreate(ctx, 'รหัสสองครั้งไม่ตรงกัน ตั้งใหม่อีกครั้ง');
            if (ctx.invite) {
              await S.api.signInAnon();
              try { await S.api.redeem(ctx.invite); }
              catch (e) { await S.api.signOut(); paintStart(G.FamData.thaiError(e)); return; }
            }
            await S.lock.create(pin2);
            await load();
            S.seen = Date.now();
            if (!ctx.change) location.hash = '#home';
            render();
            toast(ctx.change ? 'เปลี่ยนรหัสแล้ว' : 'ตั้งรหัสแล้ว ครั้งหน้าเปิดแอปใส่รหัสนี้');
          },
        });
      },
    });
  }

  /* ยังไม่ได้อยู่ในบ้าน: เป็นคนแรก / ขอเข้า / รอ / ถูกปิด */
  function paintJoin() {
    var i = S.info || {}, body;
    if (i.me && !i.me.active) {
      body = '<h1>บัญชีนี้ถูกปิดอยู่</h1><p class="muted" style="margin-top:8px">บอกผู้ดูแลในบ้านให้เปิดให้ใหม่</p>';
    } else if (!S.sess.email) {
      body = '<h1>เครื่องนี้ไม่ได้ผูกกับชื่อในบ้านแล้ว</h1><p class="muted" style="margin-top:8px">อาจมีการใช้รหัสเชิญชื่อเดียวกันในเครื่องอื่น ขอรหัสเชิญใหม่จากผู้ดูแลในบ้าน</p>' +
        '<div class="btn-row" style="margin-top:18px"><button class="btn primary" data-act="invite-here">ใส่รหัสเชิญใหม่</button></div>';
    } else if (i.request) {
      body = '<h1>ส่งคำขอแล้ว</h1><p class="muted" style="margin-top:8px">รอผู้ดูแลในบ้านกดรับ "' + esc(i.request.name) + '" แล้วกดเช็กอีกครั้ง</p>' +
        '<div class="btn-row" style="margin-top:18px"><button class="btn primary" data-act="recheck">เช็กอีกครั้ง</button></div>';
    } else {
      body = '<h1>' + (i.empty ? 'เริ่มบ้านเรา' : 'ขอเข้าบ้าน') + '</h1>' +
        '<p class="muted" style="margin-top:8px">' + (i.empty
          ? 'ยังไม่มีใครในบ้าน คุณเป็นคนแรก จะได้เป็นผู้ดูแล รับคนอื่นเข้าบ้านได้'
          : 'ใส่ชื่อที่คนในบ้านเรียก ผู้ดูแลจะกดรับให้') + '</p>' +
        '<form id="join-form"><label class="field"><span>ชื่อ</span><input class="input" name="name" maxlength="40" autocomplete="nickname" required placeholder="' + (i.empty ? 'เช่น กัน' : 'เช่น แม่ หรือ น้องเบียร์') + '"></label>' +
        '<p class="err" role="alert"></p>' +
        '<button class="btn primary wide" style="margin-top:18px" type="submit">' + (i.empty ? 'เริ่มเลย' : 'ส่งคำขอ') + '</button></form>';
    }
    app.innerHTML = '<main class="main"><div class="page" style="margin-top:24px;padding:24px 20px">' + body +
      '<p class="hint" style="margin-top:22px">' + (S.sess.email ? 'เข้าด้วย ' + esc(S.sess.email) + ' · ' : '') + '<button class="btn quiet small" data-act="logout">ออกจากระบบ</button></p></div></main>';
    var f = $('#join-form');
    if (f) f.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = f.name.value.trim(), err = f.querySelector('.err');
      if (!name) { err.textContent = 'ใส่ชื่อก่อน'; return; }
      busy(f.querySelector('[type=submit]'), async function () {
        if (i.empty) await S.api.claimFirst(name); else await S.api.request(name);
        await load(); render();
      }).catch(function (x) { err.textContent = G.FamData.thaiError(x); });
    });
  }

  /* บ้าน */
  function pageHome() {
    var m = me(), list = todos(), d = new Date();
    var owe = 0, owed = 0;
    S.debts.forEach(function (x) { if (x.closed) return; var b = Math.max(0, calc(x).bal); if (side(x).iBorrow) owe += b; else owed += b; });
    var h = '<header class="hello"><h1>สวัสดี ' + esc(m.name) + '</h1>' +
      '<p class="muted">' + d.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '</p></header>';
    if (list.length) {
      h += '<section class="page"><div class="page-head"><h2>ต้องทำ</h2></div><ul class="todo">' + list.map(function (x) {
        if (x.t === 'ok') {
          return '<li><div class="what"><b>' + esc(who(x.e.created_by)) + '</b>จดว่า' + (x.e.kind === 'repay' ? 'คืนเงิน' : 'ให้ยืมเพิ่ม') +
            ' <b class="num">' + money(x.e.amount) + '</b> บาท<br><span class="muted small">' + esc(x.v.head) + ' · ' + dShort(x.e.on_date) + '</span></div>' +
            '<button class="btn small primary" data-act="ok" data-id="' + x.e.id + '">ยืนยัน</button></li>';
        }
        return '<li><div class="what">' + esc(x.v.head) + ' เดือนนี้ยังขาด <b class="num">' + money(x.p.need) + '</b> บาท<br>' +
          '<span class="small ' + (x.p.late ? 'late' : 'muted') + '">' + dueText(x.p) + '</span></div>' +
          '<a class="btn small" href="#debt/' + x.d.id + '">ดู</a></li>';
      }).join('') + '</ul></section>';
    }
    h += '<section class="page"><div class="page-head"><h2>ในบ้าน</h2></div>' +
      '<a class="mod" href="#debts"><span class="mod-icon">' + icon('book') + '</span><span class="mod-body"><b>สมุดหนี้</b>' +
      '<span class="muted small">' + (!S.debts.length ? 'ยังไม่ได้จด'
        : [owe ? 'เราค้างรวม ' + money(owe) + ' บาท' : '', owed ? 'คนในบ้านค้างเรา ' + money(owed) + ' บาท' : ''].filter(Boolean).join('<br>') || 'ไม่มียอดค้าง') +
      '</span></span>' + icon('chev', 'chev') + '</a>' +
      '</section>';
    return h;
  }

  function dueText(p) {
    if (p.need <= 0) return 'เดือนนี้คืนครบแล้ว';
    if (p.late) return 'เลยวันที่ ' + p.due + ' มาแล้ว';
    if (p.daysTo === 0) return 'ครบกำหนดวันนี้';
    return 'ภายในวันที่ ' + p.due + ' (อีก ' + p.daysTo + ' วัน)';
  }

  /* สมุดหนี้ — รายการหนี้ทุกก้อนของเรา */
  function pageDebts() {
    var open = S.debts.filter(function (d) { return !d.closed; }), closed = S.debts.filter(function (d) { return d.closed; });
    var h = '<div class="page-head"><h1>สมุดหนี้</h1>' +
      (S.debts.length ? '<button class="btn small primary" data-act="debt-new">' + icon('plus') + 'หนี้ก้อนใหม่</button>' : '') + '</div>';
    if (!S.debts.length) {
      return h + '<section class="page empty"><h2>ยังไม่มีหนี้ในสมุด</h2>' +
        '<p>จดก้อนแรกได้เลย เช่น เงินที่ยืมแม่ ใส่ยอดที่ยังค้างตอนนี้ก็ได้</p>' +
        '<button class="btn primary" data-act="debt-new">' + icon('plus') + 'จดหนี้ก้อนแรก</button></section>';
    }
    function item(d) {
      var v = side(d), c = calc(d), p = plan(d, c), pct = c.lent > 0 ? Math.min(100, Math.round(c.back / c.lent * 100)) : 0;
      return '<a class="debt-link" href="#debt/' + d.id + '">' +
        '<div class="debt-top"><h3>' + esc(v.head) + '</h3><span class="amt num">' + money(Math.max(0, c.bal)) + '</span></div>' +
        '<div class="debt-sub"><span>' + esc(d.title || (v.iBorrow ? 'เรายืม' : 'เราให้ยืม')) + '</span><span>' + (c.bal > 0 ? 'ค้างอยู่ (บาท)' : 'คืนครบแล้ว') + '</span></div>' +
        '<div class="bar" role="img" aria-label="คืนแล้ว ' + pct + '%"><i style="width:' + pct + '%"></i></div>' +
        '<div class="debt-sub"><span>คืนแล้ว ' + pct + '%</span><span>' + (p && c.bal > 0 ? (p.need > 0 ? 'เดือนนี้ยังขาด ' + money(p.need) : 'เดือนนี้ครบแล้ว') : '') + '</span></div></a>';
    }
    h += '<section class="page">' + (open.length ? open.map(item).join('') : '<p class="muted">ไม่มีหนี้ที่ยังเปิดอยู่</p>') + '</section>';
    if (closed.length) h += '<details class="page closed-list"><summary>ปิดแล้ว ' + closed.length + ' ก้อน</summary>' + closed.map(item).join('') + '</details>';
    return h;
  }

  /* หนี้ก้อนเดียว */
  function pageDebt(id) {
    var d = S.debts.find(function (x) { return x.id === id; });
    if (!d) return '<a class="back" href="#debts">' + icon('back') + 'สมุดหนี้</a><section class="page empty"><h2>ไม่พบหนี้ก้อนนี้</h2><p>อาจถูกลบไปแล้ว หรือคุณไม่ได้อยู่ในหนี้ก้อนนี้</p></section>';
    var v = side(d), c = calc(d), p = plan(d, c), mine = me().id, done = c.bal <= 0 && c.lent > 0;
    var h = '<a class="back" href="#debts">' + icon('back') + 'สมุดหนี้</a>' +
      '<div class="page-head"><div><h1>' + esc(v.head) + '</h1>' + (d.title ? '<p class="muted">' + esc(d.title) + '</p>' : '') + '</div>' +
      '<button class="btn quiet" data-act="debt-edit" data-id="' + d.id + '" aria-label="แก้ไขหนี้ก้อนนี้">' + icon('pen') + 'แก้ไข</button></div>';

    h += '<section class="page hero' + (done ? ' done' : '') + '">' +
      (done ? '<div style="display:flex;align-items:center;gap:16px"><div><p class="hero-label">คืนครบแล้ว</p><p class="hero-amt num"><small>฿</small>0</p></div>' +
        '<span class="stamp big"><b>หมดหนี้</b><i>' + dShort(c.rows[c.rows.length - 1].on_date) + '</i></span></div>'
        : '<p class="hero-label">' + esc(v.owes) + '</p><p class="hero-amt num"><small>฿</small>' + money(Math.max(0, c.bal)) + '</p>') +
      '<div class="hero-stats"><span>ยืมทั้งหมด<b class="num">' + money(c.lent) + '</b></span><span>คืนแล้ว<b class="num">' + money(c.back) + '</b></span></div>' +
      (d.closed ? '<p class="note-box">ปิดหนี้ก้อนนี้แล้ว ยังดูได้ แต่จะไม่ขึ้นในหน้าบ้าน</p>' :
        '<div class="btn-row"><button class="btn primary" data-act="entry-new" data-kind="repay" data-debt="' + d.id + '">' + icon('plus') + 'คืนเงิน</button>' +
        '<button class="btn amber" data-act="entry-new" data-kind="borrow" data-debt="' + d.id + '">' + icon('plus') + 'ยืมเพิ่ม</button></div>') +
      '</section>';

    if (!v.other.linked) {
      h += '<p class="note-box" style="margin:-4px 0 16px">' + esc(v.other.name) + 'ยังไม่มีบัญชีในแอป ให้' + esc(v.other.name) +
        'สมัคร แล้วผู้ดูแลกด "ผูกกับชื่อ ' + esc(v.other.name) + '" ' + esc(v.other.name) + 'จะเห็นสมุดเล่มนี้และกดยืนยันได้</p>';
    }

    if (p && c.bal > 0) {
      h += '<section class="page plan"><div class="page-head" style="margin-bottom:0"><h2>แผนผ่อนคืน</h2><span class="muted small">เดือนละ ' + money(p.amount) + ' ทุกวันที่ ' + p.due + '</span></div>' +
        '<div class="plan-now' + (p.need > 0 ? (p.late ? ' late' : ' need') : '') + '">' +
        (p.need > 0 ? monthName(today().slice(0, 7), 'short') + ' คืนแล้ว <b class="num">' + money(p.paid) + '</b> ยังขาด <b class="num">' + money(p.need) + '</b> บาท<br><span class="small">' + dueText(p) + '</span>'
          : 'เดือนนี้คืนครบแล้ว <b class="num">' + money(p.paid) + '</b> บาท') + '</div>' +
        (p.months.length ? '<div class="months" role="list" aria-label="การคืนย้อนหลัง">' + p.months.map(function (m) {
          var t = m.st === 'full' ? icon('check') : m.st === 'part' ? '<span class="num" style="font-size:12px">' + Math.round(m.paid / p.amount * 100) + '%</span>' : '';
          return '<div class="mo ' + m.st + (m.now ? ' now' : '') + '" role="listitem" aria-label="' + monthName(m.ym) + ' คืน ' + money(m.paid) + ' บาท"><i>' + t + '</i>' + monthName(m.ym, 'short') + '</div>';
        }).join('') + '</div>' : '') +
        '<p class="plan-end">คืนตามแผน หมดหนี้ประมาณ <b>' + monthName(p.end) + '</b> (อีก ' + p.left + ' งวด)</p></section>';
    } else if (!p && c.bal > 0 && v.iBorrow && !d.closed) {
      h += '<button class="btn wide" style="margin-bottom:16px" data-act="debt-edit" data-id="' + d.id + '">ตั้งแผนผ่อนคืนรายเดือน</button>';
    }

    // สมุด — ใหม่สุดอยู่บน แบ่งตามเดือน
    var rows = c.rows.slice().reverse(), last = '';
    h += '<section class="page book"><div class="page-head"><h2>สมุด</h2><span class="muted small">' + c.rows.length + ' รายการ</span></div>' +
      '<div class="book-cols" aria-hidden="true"><span>วันที่</span><span>รายการ</span><span>จำนวน</span><span>คงเหลือ</span></div>';
    if (!rows.length) h += '<p class="muted" style="padding:14px 16px">ยังไม่มีรายการ</p>';
    rows.forEach(function (e) {
      var ym = e.on_date.slice(0, 7);
      if (ym !== last) { h += '<div class="book-month">' + monthName(ym) + '</div>'; last = ym; }
      var otherOk = e.created_by !== mine, canOk = otherOk && !e.ok_at && !d.closed;
      var waitFor = !otherOk && !e.ok_at && v.other.linked;
      h += '<div class="line" role="button" tabindex="0" data-act="entry-view" data-id="' + e.id + '" aria-label="' +
        (e.kind === 'repay' ? 'คืนเงิน ' : 'ยืม ') + money(e.amount) + ' บาท วันที่ ' + dLong(e.on_date) + '">' +
        '<span class="d num">' + dShort(e.on_date) + '</span>' +
        '<span class="t' + (e.ok_at ? ' st' : '') + '"><b>' + (e.kind === 'repay' ? 'คืนเงิน' : 'ยืม') + (e.slip ? icon('slip', 'slip-ic') : '') + '</b>' +
        (e.note ? '<span class="n">' + esc(e.note) + '</span>' : '') +
        (waitFor ? '<span class="wait">รอ' + esc(v.other.name) + 'ยืนยัน</span>' : '') +
        (canOk ? '<button class="btn small primary ok-btn" data-act="ok" data-id="' + e.id + '">' + icon('check') + 'ได้รับแล้ว</button>' : '') +
        (e.ok_at ? '<span class="stamp" data-stamp="' + e.id + '" aria-hidden="true"><b>รับแล้ว</b><i>' + dShort(e.ok_at.slice(0, 10)) + '</i></span>' : '') + '</span>' +
        '<span class="a num ' + e.kind + '">' + (e.kind === 'repay' ? '−' : '+') + money(e.amount) + '</span>' +
        '<span class="b num">' + money(e.bal) + '</span>' +
        '</div>';
    });
    h += '</section>';
    if (d.note) h += '<p class="note-box">' + esc(d.note) + '</p>';
    return h;
  }

  /* ฉัน */
  function pageMe() {
    var m = me(), admin = m.role === 'admin', i = S.info;
    var h = '<div class="page-head"><h1>ฉัน</h1></div>' +
      '<section class="page"><ul class="people"><li><span class="ava">' + esc(initial(m.name)) + '</span>' +
      '<span class="who"><b>' + esc(m.name) + '</b>' + (admin ? '<span class="chip">ผู้ดูแล</span>' : '') + '<br><span class="muted small">' + (S.sess.email ? esc(S.sess.email) : 'เข้าด้วยรหัสเชิญ') + '</span></span>' +
      '<button class="btn small" data-act="my-name">เปลี่ยนชื่อ</button></li></ul>' +
      '<div class="pin-row">' + icon('lock') + '<span>เปิดแอปด้วยรหัส 6 หลัก</span><button class="btn small" data-act="pin-change">เปลี่ยนรหัส</button></div></section>';

    if (admin && i.requests.length) {
      h += '<section class="page"><div class="page-head"><h2>ขอเข้าบ้าน</h2></div><ul class="people">' + i.requests.map(function (r) {
        return '<li><span class="ava">' + esc(initial(r.name)) + '</span><span class="who"><b>' + esc(r.name) + '</b><br><span class="muted small">' + esc(r.email) + '</span></span>' +
          '<button class="btn small primary" data-act="req" data-id="' + r.user_id + '">ดู</button></li>';
      }).join('') + '</ul></section>';
    }

    h += '<section class="page"><div class="page-head"><h2>คนในบ้าน</h2>' + (admin ? '<button class="btn small" data-act="person-new">' + icon('plus') + 'เพิ่มชื่อ</button>' : '') + '</div><ul class="people">' +
      i.members.map(function (x) {
        return '<li><span class="ava">' + esc(initial(x.name)) + '</span><span class="who"><b>' + esc(x.name) + '</b>' +
          (x.role === 'admin' ? '<span class="chip">ผู้ดูแล</span>' : '') +
          (!x.linked ? '<span class="chip amber">ยังไม่มีบัญชี</span>' : '') +
          (!x.active ? '<span class="chip grey">ปิดแล้ว</span>' : '') +
          (admin && x.invite_until ? '<span class="chip">ส่งรหัสเชิญแล้ว</span>' : '') +
          (admin && x.linked ? '<br><span class="muted small">' + (x.email ? esc(x.email) : 'เข้าด้วยรหัสเชิญ') + '</span>' : '') + '</span>' +
          (admin && x.id !== m.id ? '<span class="row-acts">' +
            '<button class="btn small' + (x.linked ? ' quiet' : ' primary') + '" data-act="invite" data-id="' + x.id + '">' + icon('key') + 'รหัสเชิญ</button>' +
            '<button class="btn small quiet" data-act="person" data-id="' + x.id + '">แก้</button></span>' : '') + '</li>';
      }).join('') + '</ul>' +
      (admin ? '<p class="hint">เพิ่มชื่อไว้ก่อนได้ เช่น แม่ แล้วจดหนี้ได้เลย จากนั้นกด "รหัสเชิญ" ส่งให้แม่ทาง LINE แม่ใส่รหัสในมือถือก็เข้าได้ ไม่ต้องมีอีเมล ใครเปลี่ยนเครื่องหรือลืมรหัส กดรหัสเชิญให้ใหม่ ข้อมูลเดิมอยู่ครบ</p>' : '') +
      '</section>';

    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent), standalone = G.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (!standalone) {
      h += '<section class="page"><div class="page-head"><h2>ติดตั้งเป็นแอป</h2></div>' +
        (S.install ? '<p class="muted">กดปุ่มนี้ จะมีไอคอน "บ้านเรา" บนหน้าจอมือถือ เปิดได้เหมือนแอปทั่วไป</p><button class="btn primary wide" style="margin-top:12px" data-act="install">ติดตั้งแอป</button>'
          : ios ? '<p class="muted">เปิดหน้านี้ใน Safari กดปุ่มแชร์ (สี่เหลี่ยมมีลูกศรชี้ขึ้น) แล้วเลือก "เพิ่มไปยังหน้าจอโฮม"</p>'
            : '<p class="muted">เปิดหน้านี้ใน Chrome กดเมนู ⋮ มุมขวาบน แล้วเลือก "ติดตั้งแอป" หรือ "เพิ่มลงในหน้าจอหลัก"</p>') +
        '</section>';
    }

    if (S.api.demo) {
      h += '<section class="page"><div class="page-head"><h2>โหมดทดลอง</h2></div><p class="muted">สลับดูในมุมของคนอื่นในบ้าน</p><div class="btn-row" style="margin-top:10px">' +
        S.api.demoUsers().map(function (u) { return '<button class="btn small' + (u.current ? ' primary' : '') + '" data-act="demo-as" data-id="' + u.id + '">' + esc(u.name) + '</button>'; }).join('') +
        '</div><button class="btn small quiet" style="margin-top:10px" data-act="demo-reset">ล้างข้อมูลทดลอง</button></section>';
    }
    h += '<button class="btn wide" data-act="logout">ออกจากระบบ</button>';
    return h;
  }

  /* ── แผ่นเลื่อนขึ้น ────────────────────────────────────────────────────────── */
  function openSheet(title, body, onMount) {
    sheet.innerHTML = '<div class="sheet-in"><div class="sheet-grip" aria-hidden="true"></div>' +
      '<div class="sheet-head"><h2 id="sheet-title">' + esc(title) + '</h2><button class="x" type="button" data-act="close" aria-label="ปิด">' + icon('x') + '</button></div>' +
      body + '</div>';
    if (!sheet.open) sheet.showModal();
    if (onMount) onMount(sheet);
  }
  function closeSheet() { if (sheet.open) sheet.close(); sheet.innerHTML = ''; }
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
  sheet.addEventListener('close', function () { sheet.innerHTML = ''; });

  function memberOptions(sel, filter) {
    return members().filter(filter || function () { return true; }).map(function (m) {
      return '<option value="' + m.id + '"' + (m.id === sel ? ' selected' : '') + '>' + esc(m.name) + (m.linked ? '' : ' (ยังไม่มีบัญชี)') + '</option>';
    }).join('');
  }
  function dayOptions(sel) {
    var o = '<option value="">ไม่กำหนด</option>';
    for (var i = 1; i <= 31; i++) o += '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + i + '</option>';
    return o;
  }

  /* หนี้ก้อนใหม่ / แก้ไข */
  function debtForm(id) {
    var d = id ? S.debts.find(function (x) { return x.id === id; }) : null, mine = me().id;
    var others = members().filter(function (m) { return m.id !== mine && m.active; });
    if (!d && !others.length) {
      return openSheet('หนี้ก้อนใหม่', '<p class="muted" style="margin-top:10px">ในบ้านยังมีแค่เรา ' +
        (me().role === 'admin' ? 'เพิ่มชื่อคนที่ยืมด้วยก่อน เช่น แม่ (ยังไม่มีบัญชีก็ได้)</p><div class="btn-row"><button class="btn primary" data-act="person-new">' + icon('plus') + 'เพิ่มชื่อคนในบ้าน</button></div>'
          : 'บอกผู้ดูแลให้เพิ่มชื่อคนที่ยืมด้วยก่อน</p>'));
    }
    var b = '<form id="debt-form" novalidate>';
    if (!d) {
      var mom = others.find(function (m) { return /แม่/.test(m.name); }) || others[0];
      b += '<div class="seg" style="margin-top:12px" role="radiogroup" aria-label="ใครยืมใคร">' +
        '<label><input type="radio" name="i_am" value="borrower" checked><span>เรายืมเขา</span></label>' +
        '<label><input type="radio" name="i_am" value="lender"><span>เขายืมเรา</span></label></div>' +
        '<label class="field"><span>เขาคือ</span><select class="input" name="other">' + memberOptions(mom.id, function (m) { return m.id !== mine && m.active; }) + '</select></label>' +
        '<label class="field"><span>ยอดที่ยืม (หรือยอดที่ยังค้างตอนนี้) บาท</span><input class="input money" name="first_amount" inputmode="decimal" autocomplete="off" placeholder="0"></label>' +
        '<label class="field"><span>วันที่ยืม</span><input class="input" type="date" name="first_date" value="' + today() + '" max="' + today() + '"></label>';
    }
    b += '<label class="field"><span>ชื่อเรียก (ไม่ใส่ก็ได้)</span><input class="input" name="title" maxlength="60" placeholder="เช่น ค่าดาวน์รถ" value="' + esc(d ? d.title : '') + '"></label>' +
      '<div class="two"><label class="field"><span>ผ่อนเดือนละ (บาท)</span><input class="input" name="plan_amount" inputmode="decimal" autocomplete="off" placeholder="ไม่มีแผน" value="' + (d && d.plan_amount ? Number(d.plan_amount) : '') + '"></label>' +
      '<label class="field"><span>คืนทุกวันที่</span><select class="input" name="plan_day">' + dayOptions(d ? d.plan_day : 25) + '</select></label></div>' +
      '<label class="field"><span>บันทึกเพิ่ม (ไม่ใส่ก็ได้)</span><textarea class="input" name="note" maxlength="300">' + esc(d ? d.note : '') + '</textarea></label>';
    if (d) b += '<label class="check"><input type="checkbox" name="closed"' + (d.closed ? ' checked' : '') + '>ปิดหนี้ก้อนนี้ (เก็บไว้ดู ไม่ขึ้นหน้าบ้าน)</label>';
    b += '<p class="err" role="alert"></p><div class="btn-row"><button class="btn primary" type="submit">' + (d ? 'บันทึก' : 'จดหนี้ก้อนนี้') + '</button></div>';
    if (d && d.created_by === mine) b += '<button class="btn quiet danger wide" type="button" style="margin-top:8px" data-act="debt-delete" data-id="' + d.id + '">ลบหนี้ก้อนนี้ทั้งก้อน</button>';
    b += '</form>';
    openSheet(d ? 'แก้ไขหนี้' : 'หนี้ก้อนใหม่', b, function (el) {
      var f = $('#debt-form', el);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var err = f.querySelector('.err'), num = function (v) { return String(v || '').replace(/[,\s฿]/g, ''); };
        var p = { id: d ? d.id : null, title: f.title.value, plan_amount: num(f.plan_amount.value), plan_day: f.plan_day.value, note: f.note.value };
        if (p.plan_amount && !(Number(p.plan_amount) > 0)) { err.textContent = 'ยอดผ่อนต่อเดือนต้องเป็นตัวเลข'; return; }
        if (d) p.closed = f.closed.checked;
        else {
          p.other = f.other.value; p.i_am = f.i_am.value; p.first_amount = num(f.first_amount.value); p.first_date = f.first_date.value;
          if (!(Number(p.first_amount) > 0)) { err.textContent = 'ใส่ยอดที่ยืมก่อน'; f.first_amount.focus(); return; }
        }
        busy(f.querySelector('[type=submit]'), async function () {
          var nid = await S.api.saveDebt(p);
          closeSheet(); await load();
          if (!d) location.hash = '#debt/' + nid; else render();
          toast(d ? 'บันทึกแล้ว' : 'จดหนี้แล้ว');
        }).catch(function (x) { err.textContent = G.FamData.thaiError(x); });
      });
    });
  }

  /* รายการ ยืม / คืน */
  function entryForm(debtId, kind, id) {
    var d = S.debts.find(function (x) { return x.id === debtId; }), e = id ? d.entries.find(function (x) { return x.id === id; }) : null;
    var c = calc(d), p = plan(d, c), slip = e ? e.slip : null, blob = null;
    kind = e ? e.kind : kind;
    var quick = [];
    if (p && p.need > 0) quick.push(['ตามแผน ' + money(p.need), p.need]);
    if (c.bal > 0) quick.push(['คืนหมด ' + money(c.bal), c.bal]);
    var b = '<form id="entry-form" novalidate>' +
      '<div class="seg kind" style="margin-top:12px" role="radiogroup" aria-label="ประเภท">' +
      '<label><input type="radio" name="kind" value="repay"' + (kind === 'repay' ? ' checked' : '') + '><span>คืนเงิน</span></label>' +
      '<label><input type="radio" name="kind" value="borrow"' + (kind === 'borrow' ? ' checked' : '') + '><span>ยืมเพิ่ม</span></label></div>' +
      '<label class="field"><span>จำนวนเงิน (บาท)</span><input class="input money" name="amount" inputmode="decimal" autocomplete="off" placeholder="0" value="' + (e ? Number(e.amount) : '') + '"></label>' +
      '<div class="quick" id="quick">' + quick.map(function (q) { return '<button type="button" data-v="' + q[1] + '">' + q[0] + '</button>'; }).join('') + '</div>' +
      '<label class="field"><span>วันที่</span><input class="input" type="date" name="on_date" value="' + (e ? e.on_date : today()) + '" max="' + today() + '"></label>' +
      '<label class="field"><span>บันทึก (ไม่ใส่ก็ได้)</span><input class="input" name="note" maxlength="200" placeholder="เช่น งวดเดือนนี้" value="' + esc(e ? e.note : '') + '"></label>' +
      '<div class="field"><span>รูปสลิป (ไม่ใส่ก็ได้)</span><div class="slip-pick" id="slip-pick"></div>' +
      '<input type="file" accept="image/*" id="slip-file" class="visually-hidden" tabindex="-1"></div>' +
      '<p class="err" role="alert"></p><div class="btn-row"><button class="btn primary" type="submit">บันทึก</button></div></form>';
    openSheet(e ? 'แก้ไขรายการ' : (kind === 'repay' ? 'คืนเงิน' : 'ยืมเพิ่ม'), b, function (el) {
      var f = $('#entry-form', el), pick = $('#slip-pick', el), file = $('#slip-file', el), preview = null;
      function drawSlip() {
        var has = blob || slip;
        pick.innerHTML = (preview ? '<img src="' + preview + '" alt="สลิปที่แนบ">' : '') +
          '<button type="button" class="btn small" data-x="pick">' + icon('camera') + (has ? 'เปลี่ยนรูป' : 'ถ่าย / เลือกรูป') + '</button>' +
          (has ? '<button type="button" class="btn small quiet danger" data-x="drop">เอาออก</button>' : '');
      }
      if (slip) quiet(S.api.slipUrl(slip).then(function (u) { preview = u; drawSlip(); }));
      drawSlip();
      pick.addEventListener('click', function (ev) {
        var x = ev.target.closest('[data-x]'); if (!x) return;
        if (x.dataset.x === 'pick') file.click();
        else { blob = null; slip = null; preview = null; drawSlip(); }
      });
      file.addEventListener('change', function () {
        var fl = file.files && file.files[0]; if (!fl) return;
        shrink(fl).then(function (bl) { blob = bl; preview = URL.createObjectURL(bl); drawSlip(); })
          .catch(function (x) { toast(x.message, true); });
        file.value = '';
      });
      $('#quick', el).addEventListener('click', function (ev) {
        var q = ev.target.closest('[data-v]'); if (!q) return;
        f.amount.value = q.dataset.v; f.querySelector('[value=repay]').checked = true;
      });
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var err = f.querySelector('.err'), amt = String(f.amount.value).replace(/[,\s฿]/g, '');
        if (!(Number(amt) > 0)) { err.textContent = 'ใส่จำนวนเงินก่อน'; f.amount.focus(); return; }
        if (!f.on_date.value) { err.textContent = 'ใส่วันที่'; return; }
        busy(f.querySelector('[type=submit]'), async function () {
          var path = slip, old = e && e.slip;
          if (blob) path = await S.api.uploadSlip(d.id, blob);
          try {
            await S.api.saveEntry({ id: e ? e.id : null, debt_id: d.id, kind: f.kind.value, amount: amt, on_date: f.on_date.value, note: f.note.value, slip: path || null });
          } catch (x) { if (blob && path) quiet(S.api.removeSlips([path])); throw x; }
          if (old && old !== path) quiet(S.api.removeSlips([old]));
          closeSheet(); await load(); render();
          toast(f.kind.value === 'repay' ? 'จดการคืนเงินแล้ว' : 'จดการยืมแล้ว');
        }).catch(function (x) { err.textContent = G.FamData.thaiError(x); });
      });
    });
  }

  // ย่อรูปสลิปก่อนส่ง (ด้านยาวไม่เกิน 1600 px) — ประหยัดเน็ตและที่เก็บ
  function shrink(file) {
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        var cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob(function (b) { b ? ok(b) : bad(new Error('ย่อรูปไม่ได้ ลองรูปอื่น')); }, 'image/jpeg', 0.8);
      };
      img.onerror = function () { URL.revokeObjectURL(url); bad(new Error('เปิดรูปนี้ไม่ได้ ลองถ่ายใหม่หรือเลือกรูปอื่น')); };
      img.src = url;
    });
  }

  function entryView(id) {
    var d = S.debts.find(function (x) { return (x.entries || []).some(function (e) { return e.id === id; }); });
    if (!d) return;
    var e = d.entries.find(function (x) { return x.id === id; }), v = side(d), mine = me().id;
    var isMine = e.created_by === mine, canEdit = isMine && !e.ok_at && !d.closed;
    var b = '<dl class="kv">' +
      '<div><dt>จำนวน</dt><dd class="num" style="font-size:22px;font-family:var(--serif)">' + (e.kind === 'repay' ? '−' : '+') + money(e.amount) + ' บาท</dd></div>' +
      '<div><dt>วันที่</dt><dd>' + dLong(e.on_date) + '</dd></div>' +
      (e.note ? '<div><dt>บันทึก</dt><dd>' + esc(e.note) + '</dd></div>' : '') +
      '<div><dt>จดโดย</dt><dd>' + esc(who(e.created_by)) + '</dd></div>' +
      '<div><dt>ยืนยัน</dt><dd>' + (e.ok_at ? esc(who(e.ok_by)) + ' ยืนยันแล้ว ' + dShort(e.ok_at.slice(0, 10)) : v.other.linked || !isMine ? 'ยังไม่ยืนยัน' : esc(v.other.name) + 'ยังไม่มีบัญชี') + '</dd></div>' +
      '</dl>' + (e.slip ? '<p class="muted small" style="margin-top:12px" id="slip-wait">กำลังเปิดรูปสลิป…</p>' : '') +
      '<div class="btn-row">' +
      (!isMine && !e.ok_at && !d.closed ? '<button class="btn primary" data-act="ok" data-id="' + e.id + '">' + icon('check') + 'ยืนยันว่าได้รับ</button>' : '') +
      (!isMine && e.ok_at && e.ok_by === mine ? '<button class="btn" data-act="unok" data-id="' + e.id + '">ยกเลิกยืนยัน</button>' : '') +
      (canEdit ? '<button class="btn" data-act="entry-edit" data-id="' + e.id + '">' + icon('pen') + 'แก้ไข</button><button class="btn danger" data-act="entry-delete" data-id="' + e.id + '">ลบ</button>' : '') +
      '</div>' + (isMine && e.ok_at ? '<p class="hint">' + esc(who(e.ok_by)) + 'ยืนยันแล้ว ถ้าต้องแก้ ให้' + esc(who(e.ok_by)) + 'กด "ยกเลิกยืนยัน" ก่อน</p>' : '');
    openSheet(e.kind === 'repay' ? 'คืนเงิน' : 'ยืม', b, function (el) {
      if (!e.slip) return;
      S.api.slipUrl(e.slip).then(function (u) {
        var w = $('#slip-wait', el); if (!w) return;
        var img = new Image(); img.className = 'slip-full'; img.alt = 'รูปสลิป'; img.src = u;
        w.replaceWith(img);
      }).catch(function (x) { var w = $('#slip-wait', el); if (w) w.textContent = G.FamData.thaiError(x); });
    });
  }

  function personForm(id) {
    var m = id ? members().find(function (x) { return x.id === id; }) : null;
    var b = '<form id="person-form" novalidate><label class="field"><span>ชื่อ</span><input class="input" name="name" maxlength="40" required value="' + esc(m ? m.name : '') + '" placeholder="เช่น แม่"></label>';
    if (m) {
      b += '<label class="field"><span>สิทธิ์</span><select class="input" name="role"><option value="member"' + (m.role === 'member' ? ' selected' : '') + '>คนในบ้าน</option><option value="admin"' + (m.role === 'admin' ? ' selected' : '') + '>ผู้ดูแล (รับคนเข้าบ้านได้)</option></select></label>' +
        '<label class="check"><input type="checkbox" name="active"' + (m.active ? ' checked' : '') + '>ใช้งานอยู่ (เอาออก = ปิดบัญชีนี้ เห็นอะไรไม่ได้อีก)</label>';
    } else {
      b += '<p class="hint">ใส่ชื่อคนที่ยังไม่มีบัญชีไว้ก่อนได้ พอเขาสมัคร ค่อยผูกบัญชีให้ตอนรับเข้าบ้าน</p>';
    }
    b += '<p class="err" role="alert"></p><div class="btn-row"><button class="btn primary" type="submit">' + (m ? 'บันทึก' : 'เพิ่มชื่อ') + '</button></div></form>';
    openSheet(m ? 'แก้ไข ' + m.name : 'เพิ่มชื่อคนในบ้าน', b, function (el) {
      var f = $('#person-form', el);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var err = f.querySelector('.err');
        busy(f.querySelector('[type=submit]'), async function () {
          if (m) await S.api.setMember(m.id, f.name.value, f.role.value, f.active.checked);
          else await S.api.addPerson(f.name.value);
          closeSheet(); await load(); render(); toast('บันทึกแล้ว');
        }).catch(function (x) { err.textContent = G.FamData.thaiError(x); });
      });
    });
  }

  /* รหัสเชิญ: ผู้ดูแลสร้างให้ชื่อหนึ่ง → ส่ง LINE → คนนั้นใส่รหัสในมือถือ */
  function inviteLink(code) { return location.origin + location.pathname + location.search + '#invite=' + code; }
  async function inviteSheet(id, btn) {
    var m = members().find(function (x) { return x.id === id; });
    if (!m) return;
    if (m.linked && !confirm(m.name + ' มีมือถือที่เข้าอยู่แล้ว ถ้า' + m.name + 'ใช้รหัสเชิญใหม่ เครื่องเดิมจะหลุด (ใช้ตอนเปลี่ยนเครื่องหรือลืมรหัส) สร้างรหัสใหม่ไหม?')) return;
    var r = await busy(btn, function () { return S.api.invite(id); });
    var until = new Date(r.expires_at).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' +
      new Date(r.expires_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    var link = inviteLink(r.code);
    var msg = m.name + ' เข้าแอปบ้านเราได้เลย\n1) กดลิงก์ ' + link + '\n2) ใส่รหัสเชิญ ' + r.code.slice(0, 3) + ' ' + r.code.slice(3) +
      '\n3) ตั้งรหัส 6 หลักของตัวเอง ไว้เปิดแอปครั้งต่อไป\n(รหัสเชิญใช้ได้ครั้งเดียว ถึง ' + until + ')';
    var b = '<p class="muted">ส่งรหัสนี้ให้ ' + esc(m.name) + ' ใช้ได้ครั้งเดียว ถึง ' + esc(until) + '</p>' +
      '<div class="invite-code" aria-label="รหัสเชิญ ' + r.code.split('').join(' ') + '">' + r.code.slice(0, 3) + '<span></span>' + r.code.slice(3) + '</div>' +
      '<div class="btn-row"><a class="btn primary" href="https://line.me/R/share?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noopener">ส่งทาง LINE</a>' +
      '<button class="btn" type="button" id="inv-copy">' + icon('copy') + 'คัดลอก</button></div>' +
      '<p class="hint">' + esc(m.name) + ' กดลิงก์ในข้อความ หรือเปิดแอปแล้วกด "ใส่รหัสเชิญ 6 หลัก" ก็ได้ ถ้าส่งผิดคน กดยกเลิกรหัสได้</p>' +
      '<div class="btn-row"><button class="btn quiet" type="button" data-act="invite-cancel" data-id="' + m.id + '">ยกเลิกรหัสนี้</button></div>';
    openSheet('รหัสเชิญ ' + m.name, b, function (el) {
      $('#inv-copy', el).addEventListener('click', function () {
        (navigator.clipboard ? navigator.clipboard.writeText(msg) : Promise.reject()).then(
          function () { toast('คัดลอกแล้ว วางในแชตได้เลย'); },
          function () { prompt('คัดลอกข้อความนี้', msg); });
      });
    });
    quiet(load().then(function () { if (route().page === 'me') render(); }));
  }

  function requestForm(uid) {
    var r = S.info.requests.find(function (x) { return x.user_id === uid; }), mine = me().id;
    if (!r) return;
    var b = '<p class="muted" style="margin-top:6px">' + esc(r.email) + '</p><form id="req-form" novalidate>' +
      '<label class="field"><span>รับเข้าบ้านเป็น</span><select class="input" name="member"><option value="">คนใหม่ ชื่อ "' + esc(r.name) + '"</option>' +
      members().filter(function (m) { return m.id !== mine; }).map(function (m) {
        return '<option value="' + m.id + '"' + (!m.linked && m.name === r.name ? ' selected' : '') + '>ผูกกับชื่อ ' + esc(m.name) + (m.linked ? ' (แทนบัญชีเดิม)' : '') + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span>สิทธิ์</span><select class="input" name="role"><option value="member">คนในบ้าน</option><option value="admin">ผู้ดูแล</option></select></label>' +
      '<p class="hint">ผูกกับชื่อที่มีอยู่ = บัญชีนี้จะเห็นหนี้ที่จดไว้กับชื่อนั้น ใช้ตอนแม่เพิ่งสมัคร หรือใครลืมรหัสแล้วสมัครใหม่</p>' +
      '<p class="err" role="alert"></p><div class="btn-row"><button class="btn primary" type="submit">รับเข้าบ้าน</button>' +
      '<button class="btn danger" type="button" data-act="req-reject" data-id="' + r.user_id + '">ไม่รับ</button></div></form>';
    openSheet(r.name + ' ขอเข้าบ้าน', b, function (el) {
      var f = $('#req-form', el);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        busy(f.querySelector('[type=submit]'), async function () {
          await S.api.approve(r.user_id, f.member.value || null, f.role.value);
          closeSheet(); await load(); render(); toast('รับเข้าบ้านแล้ว');
        }).catch(function (x) { f.querySelector('.err').textContent = G.FamData.thaiError(x); });
      });
    });
  }

  /* ── กดปุ่ม ─────────────────────────────────────────────────────────────── */
  async function act(btn) {
    var a = btn.dataset.act, id = btn.dataset.id;
    switch (a) {
      case 'close': return closeSheet();
      case 'show-pw': {
        var inp = btn.parentNode.querySelector('input'), show = inp.type === 'password';
        inp.type = show ? 'text' : 'password'; btn.textContent = show ? 'ซ่อน' : 'แสดง';
        btn.setAttribute('aria-label', show ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'); return;
      }
      case 'logout':
        if (!confirm('ออกจากระบบในเครื่องนี้? ครั้งหน้าต้องเข้าด้วยอีเมล หรือขอรหัสเชิญใหม่จากผู้ดูแล')) return;
        return busy(btn, function () { return leave(); });
      case 'go-code': return paintCode();
      case 'go-email': return paintLogin();
      case 'go-start': return paintStart();
      case 'go-unlock': return S.lock.unlocked() && S.sess ? render() : paintUnlock();
      case 'invite-here': {
        var code = btn.dataset.code || '';
        return busy(btn, async function () { await leave(); paintCode(code); });
      }
      case 'pin-change': return paintPinCreate({ change: true, name: me() && me().name });
      case 'invite': return inviteSheet(id, btn);
      case 'invite-cancel':
        return busy(btn, async function () { await S.api.inviteCancel(id); closeSheet(); await load(); render(); toast('ยกเลิกรหัสเชิญแล้ว'); });
      case 'recheck': return busy(btn, async function () { await load(); render(); });
      case 'debt-new': return debtForm(null);
      case 'debt-edit': return debtForm(id);
      case 'debt-delete': {
        var d = S.debts.find(function (x) { return x.id === id; });
        if (!confirm('ลบหนี้ก้อนนี้ทั้งก้อน รวมทุกรายการและรูปสลิป? ลบแล้วเอาคืนไม่ได้')) return;
        return busy(btn, async function () {
          await S.api.deleteDebt(id, d.entries.filter(function (e) { return e.slip; }).map(function (e) { return e.slip; }));
          closeSheet(); await load(); location.hash = '#debts'; render(); toast('ลบแล้ว');
        });
      }
      case 'entry-new': return entryForm(btn.dataset.debt, btn.dataset.kind);
      case 'entry-view': return entryView(id);
      case 'entry-edit': {
        var dd = S.debts.find(function (x) { return x.entries.some(function (e) { return e.id === id; }); });
        return entryForm(dd.id, null, id);
      }
      case 'entry-delete':
        if (!confirm('ลบรายการนี้?')) return;
        return busy(btn, async function () { await S.api.deleteEntry(id); closeSheet(); await load(); render(); toast('ลบแล้ว'); });
      case 'ok':
        return busy(btn, async function () {
          await S.api.okEntry(id, true); closeSheet(); await load(); S.stamped = id; render(); toast('ยืนยันแล้ว');
        });
      case 'unok':
        return busy(btn, async function () { await S.api.okEntry(id, false); closeSheet(); await load(); render(); toast('ยกเลิกยืนยันแล้ว'); });
      case 'my-name': {
        var n = prompt('ชื่อที่คนในบ้านเห็น', me().name);
        if (n == null || !n.trim()) return;
        return busy(btn, async function () { await S.api.setMyName(n); await load(); render(); toast('เปลี่ยนชื่อแล้ว'); });
      }
      case 'person-new': return personForm(null);
      case 'person': return personForm(id);
      case 'req': return requestForm(id);
      case 'req-reject':
        if (!confirm('ไม่รับคนนี้เข้าบ้าน?')) return;
        return busy(btn, async function () { await S.api.reject(id); closeSheet(); await load(); render(); });
      case 'install':
        if (!S.install) return;
        S.install.prompt();
        S.install.userChoice.finally(function () { S.install = null; render(); });
        return;
      case 'demo-as': return busy(btn, async function () { await S.api.demoSwitch(id); await load(); location.hash = '#home'; render(); });
      case 'demo-reset':
        if (!confirm('ล้างข้อมูลทดลองทั้งหมด แล้วเริ่มใหม่?')) return;
        return busy(btn, async function () { await S.api.demoReset(); await load(); location.hash = '#home'; render(); });
    }
  }

  document.addEventListener('click', function (e) {
    var k = e.target.closest('.pad [data-k]');
    if (k && S.pin) { S.pin.key(k.dataset.k); return; }
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    if (btn.tagName === 'A') return;
    e.preventDefault();
    if (btn.classList.contains('line') && e.target.closest('button') && e.target.closest('button') !== btn) return;
    quiet(Promise.resolve(act(btn)));
  });
  document.addEventListener('keydown', function (e) {
    if (S.pin && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); S.pin.key(e.key); return; }
      if (e.key === 'Backspace') { e.preventDefault(); S.pin.key('B'); return; }
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.line[data-act]')) { e.preventDefault(); act(e.target); }
  });
  function takeInvite() { // #invite=123456 — ลิงก์จากข้อความ LINE (อยู่หลัง # ไม่ถูกส่งไปที่เซิร์ฟเวอร์)
    var m = location.hash.match(/^#invite=(\d{6})$/);
    if (!m) return null;
    history.replaceState(null, '', location.pathname + location.search);
    return m[1];
  }
  G.addEventListener('hashchange', function () {
    var code = takeInvite();
    if (code) { closeSheet(); return S.lock.has() ? paintInviteSwitch(code) : paintCode(code); }
    if (S.pin || !S.sess) return;
    closeSheet(); render(); G.scrollTo(0, 0);
  });
  G.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); S.install = e; if (route().page === 'me') render(); });
  // กลับมาที่แอป (สลับแอปบนมือถือ) — ดึงข้อมูลใหม่ เผื่ออีกฝ่ายเพิ่งจด
  // ออกไปนานเกิน 3 นาที — ล็อก ต้องใส่รหัส 6 หลักใหม่ (เหมือนแอปธนาคาร)
  var LOCK_AFTER = 3 * 60 * 1000;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { S.away = Date.now(); return; }
    if (S.lock.unlocked() && S.away && Date.now() - S.away > LOCK_AFTER) {
      S.away = 0; closeSheet(); S.lock.lock(); S.sess = null; S.info = null; S.debts = [];
      return paintUnlock();
    }
    if (S.sess && !S.pin && !sheet.open && Date.now() - (S.seen || 0) > 30000) { S.seen = Date.now(); reload(); }
  });

  /* ── เริ่ม ──────────────────────────────────────────────────────────────── */
  (async function boot() {
    var cfg = G.FAMILY_CONFIG || {};
    var demo = /[?&]demo\b/.test(location.search) || !cfg.url || !cfg.anonKey;
    S.demo = demo;
    S.lock = G.FamLock(demo ? 'fam:demo:' : 'fam:');
    var code = takeInvite();
    try {
      S.api = demo ? G.FamData.demo() : await G.FamData.supa(cfg, S.lock.storage);
      S.api.onSignedOut(function () { // ห้ามเรียก supabase ในตัวรับเหตุการณ์ — ทำต่อหลังจากนี้
        if (S.leaving || !S.lock.unlocked()) return;
        setTimeout(function () { leave('หลุดจากระบบ เข้าใหม่อีกครั้ง'); }, 0);
      });
      if (S.lock.has()) return code ? paintInviteSwitch(code) : paintUnlock();
      if (code) return paintCode(code);
      await load();
      S.seen = Date.now();
    } catch (e) {
      app.innerHTML = '<main class="main"><section class="page empty"><h2>เปิดสมุดไม่ได้</h2><p>' + esc(G.FamData.thaiError(e)) + '</p>' +
        '<button class="btn primary" onclick="location.reload()">ลองใหม่</button></section></main>';
      return;
    }
    // มีบัญชีค้างอยู่แต่ยังไม่ได้ตั้งรหัส (เช่น โหมดทดลอง) → ตั้งรหัสก่อน
    if (S.sess) return paintPinCreate({ name: me() && me().name });
    paintStart();
  })();
})(window);
