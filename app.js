/* app.js — หน้าจอของแอป "บ้านเรา"
 * หน้า: #home บ้าน · #debts สมุดหนี้ · #debt/<id> หนี้ก้อนเดียว · #loc ตำแหน่ง · #me ฉัน
 */
(function (G) {
  'use strict';

  var S = { api: null, sess: null, info: null, debts: [], stamped: null, install: null, pin: null, lock: null,
    loc: null, geo: {}, push: null, pushDev: false };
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
    pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    go: '<path d="M4 12h13"/><path d="m12 6 6 6-6 6"/>',
    flag: '<path d="M6 21V4"/><path d="M6 4h11l-2.5 4L17 12H6"/>',
    pause: '<rect x="7" y="5" width="3" height="14" rx="1"/><rect x="14" y="5" width="3" height="14" rx="1"/>',
    locate: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4v4.5H15"/>',
    ext: '<path d="M14 4h6v6"/><path d="m20 4-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 19v1M20 14v1.5"/>',
    ask: '<path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9.2 9.2 0 0 0 0 13M18.5 5.5a9.2 9.2 0 0 1 0 13"/><circle cx="12" cy="12" r="1.8"/>',
    phone: '<path d="M6.5 3.5h3l1.8 4.6-2.3 1.5a11.5 11.5 0 0 0 5.4 5.4l1.5-2.3 4.6 1.8v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>',
    hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5v-7a1.5 1.5 0 0 1 3 0v7M14 10.5V5a1.5 1.5 0 0 1 3 0v8"/><path d="M17 9.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.7-3L3.6 15.2a1.6 1.6 0 0 1 2.5-2L8 15"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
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
      var c = calc(d), po = payoff(d, c, v);
      if (po && po.ok) out.push({ t: 'paid', d: d, v: v });
      if (v.iBorrow) { var p = plan(d, c); if (p && p.need > 0) out.push({ t: 'due', d: d, v: v, p: p }); }
    });
    return out;
  }

  /* ── โหลด ──────────────────────────────────────────────────────────────── */
  async function load() {
    S.sess = await S.api.session();
    S.info = S.sess ? await S.api.me() : null;
    if (S.info && S.info.me && S.lock.unlocked()) localStorage.setItem(whoKey(), S.info.me.name);
    var on = S.info && S.info.me && S.info.me.active;
    var r = await Promise.all([
      on ? S.api.debts() : [],
      on ? Promise.all([S.api.locMe(), S.api.locList()]).catch(function () { return null; }) : null,
      on ? S.api.pushStatus().catch(function () { return null; }) : null,
      on ? pushDevice().catch(function () { return null; }) : null,
      on ? S.api.payList().catch(function () { return null; }) : null,
      on ? S.api.morning().catch(function () { return null; }) : null,
      on ? S.api.help().catch(function () { return null; }) : null,
      on ? S.api.ask().catch(function () { return null; }) : null,
    ]);
    S.debts = r[0];
    S.loc = r[1] ? { me: r[1][0], list: r[1][1] } : null;
    S.push = r[2];
    S.pushDev = !!r[3];
    S.pay = r[4];
    S.morning = r[5];
    S.help = r[6];
    S.ask = r[7];
    if (r[3] && r[3].endpoint && !S.pushSynced) { S.pushSynced = true; quiet(pushRemember(r[3])); }
  }
  async function reload() {
    try { await load(); } catch (e) { toast(G.FamData.thaiError(e), true); }
    render();
  }

  /* ── วาดหน้า ───────────────────────────────────────────────────────────── */
  function route() {
    var h = location.hash.replace(/^#/, '');
    if (/^debt\//.test(h)) return { tab: 'debts', page: 'debt', id: h.slice(5) };
    if (h === 'debts' || h === 'me' || h === 'loc') return { tab: h, page: h };
    if (h === 'morning') return { tab: 'home', page: 'morning' };
    if (h === 'help') return { tab: 'home', page: 'help' };
    if (h === 'ask') return { tab: 'home', page: 'ask' };
    return { tab: 'home', page: 'home' };
  }

  function render() {
    S.pin = null;
    document.body.classList.remove('no-tabs');
    if (!S.sess) return paintStart();
    var m = me();
    if (!m || !m.active) { document.body.classList.add('no-tabs'); return paintJoin(); }
    applyLook(m);
    var r = route(), html;
    if (r.page === 'debt') html = pageDebt(r.id);
    else if (r.page === 'debts') html = pageDebts();
    else if (r.page === 'me') html = pageMe();
    else if (r.page === 'loc') html = pageLoc();
    else if (r.page === 'morning') html = pageMorning();
    else if (r.page === 'help') html = pageHelp();
    else if (r.page === 'ask') html = pageAsk();
    else html = pageHome();
    if (r.page !== 'ask') S.askWord = null;                                          // คำลับโชว์เฉพาะตอนอยู่หน้านี้
    var urgent = helpCalls().length + askCalls().length;
    var badge = todos().filter(function (x) { return x.t === 'ok'; }).length + urgent, asks = pings().length;
    app.innerHTML =
      '<div class="shell">' +
      (S.api.demo ? '<div class="demo-bar">โหมดทดลอง ข้อมูลอยู่ในเครื่องนี้เท่านั้น</div>' : '') +
      '<main class="main">' + html + '</main>' +
      '<nav class="tabs" aria-label="เมนูหลัก">' +
      [['home', 'บ้าน', 'home'], ['debts', 'สมุดหนี้', 'book'], ['loc', 'ตำแหน่ง', 'pin'], ['me', 'ฉัน', 'user']].map(function (t) {
        var on = r.tab === t[0];
        var dot = t[0] === 'home' ? badge : t[0] === 'loc' ? asks : 0;
        return '<a class="tab' + (on ? ' on' : '') + '" href="#' + t[0] + '"' + (on ? ' aria-current="page"' : '') +
          ' aria-label="' + t[1] + (dot ? (t[0] === 'loc' ? ' (มีคนขอตำแหน่ง ' : (helpCalls().length ? ' (มีคนขอความช่วยเหลือ ' : askCalls().length ? ' (มีคนอยากถามด่วน ' : ' (รอยืนยัน ')) + dot + ')' : '') + '">' +
          icon(t[2]) + '<span>' + t[1] + '</span>' +
          (dot ? '<span class="dot" aria-hidden="true">' + dot + '</span>' : '') + '</a>';
      }).join('') +
      '</nav></div>';
    if (r.page === 'loc') mountMap();
    geoSync(); pollSync();
    if (S.stamped) {
      var st = app.querySelector('[data-stamp="' + S.stamped + '"]');
      if (st) st.classList.add('new');
      S.stamped = null;
    }
    var ps = app.querySelector('[data-paid]');
    if (ps) {
      var pk = 'fam:paid:' + ps.dataset.paid;
      try {
        if (!localStorage.getItem(pk)) {
          localStorage.setItem(pk, '1');
          ps.classList.add('new');
          var pa = app.querySelector('.paid-art'); if (pa) pa.classList.add('new');
        }
      } catch (e) { /* โหมดส่วนตัว: ไม่ฉลองซ้ำก็ไม่เป็นไร */ }
    }
  }

  /* ── เข้าแอป ──────────────────────────────────────────────────────────────
   * เปิดแอป → ใส่รหัส 6 หลักของเครื่องนี้ (เหมือนแอปธนาคาร)
   * ครั้งแรกในเครื่อง → รหัสเชิญ 6 หลักจากผู้ดูแล (ไม่ต้องมีอีเมล) หรือ อีเมล + รหัสผ่าน → ตั้งรหัส 6 หลัก */
  function whoKey() { return (S.demo ? 'fam:demo:' : 'fam:') + 'who'; }
  async function leave(msg) { // ออกจากเครื่องนี้ แล้วกลับหน้าแรก
    closeSheet();
    S.leaving = true;
    await pushForget();
    try { await S.api.signOut(); } finally { S.leaving = false; }
    S.lock.wipe(); localStorage.removeItem(whoKey()); localStorage.removeItem(geoKey());
    S.sess = null; S.info = null; S.debts = []; S.loc = null; S.geo = {}; S.push = null; S.pushDev = false; S.pushSynced = false; S.pay = null; S.morning = null; S.help = null; S.ask = null; S.askWord = null;
    geoSync(); pollSync();
    if (S.map) { S.map.remove(); S.map = null; S.mapEl = null; }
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
      '<img class="cover-art" src="art/cover-house.webp" alt="" width="150" height="150" decoding="async">' +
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
      (o.mark ? '<div class="pin-mark" aria-hidden="true">' + icon(o.mark) + '</div>' : '<img class="pin-art" src="art/lock-door.webp" alt="" width="84" height="84" decoding="async">') +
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
      body = '<img class="join-art" src="art/waiting.webp" alt="" width="112" height="112" decoding="async"><h1>ส่งคำขอแล้ว</h1><p class="muted" style="margin-top:8px">รอผู้ดูแลในบ้านกดรับ "' + esc(i.request.name) + '" แล้วกดเช็กอีกครั้ง</p>' +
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
  /* ── หน้าตาแอป (C6) ───────────────────────────────────────────────────────
   * ตัวหนังสือใหญ่ = html.big (ทุกขนาดใน app.css คูณ --fs) · จำไว้ในเครื่องด้วย หน้าใส่รหัสครั้งหน้าจะใหญ่ตั้งแต่แรก
   * หน้าแรกแบบง่าย = ปุ่มใหญ่ไม่กี่ปุ่ม + ปุ่มโทรหาคนในบ้าน (เบอร์ที่เจ้าตัวใส่เอง) */
  function applyLook(m) {
    var big = !!(m && m.big_text);
    document.documentElement.classList.toggle('big', big);
    try { localStorage.setItem(keyOf('big'), big ? '1' : '0'); } catch (e) { /* โหมดส่วนตัว: ไม่จำก็ไม่เป็นไร */ }
  }
  function phoneText(p) {
    p = String(p || '');
    return p.length === 10 ? p.slice(0, 3) + '-' + p.slice(3, 6) + '-' + p.slice(6) : p.slice(0, 2) + '-' + p.slice(2, 5) + '-' + p.slice(5);
  }

  /* ── ทะเบียนโมดูล ─────────────────────────────────────────────────────────
   * หน้าบ้าน (แบบปกติและแบบง่าย) วาดจากรายการนี้ — โมดูลใหม่เพิ่มที่นี่ที่เดียว
   * id · name · art (art/mod-*.webp) · href (route) · on(me) ใครเปิดใช้ (ไม่ใส่ = ทุกคน) · line() บรรทัดสรุปใต้ชื่อ */
  var MODS = [
    { id: 'morning', name: 'สวัสดีตอนเช้า', art: 'art/mod-morning.svg', href: '#morning', line: morningLine },
    { id: 'debt', name: 'สมุดหนี้', art: 'art/mod-debt.webp', href: '#debts', line: debtLine },
    { id: 'loc', name: 'ตำแหน่ง', art: 'art/mod-location.webp', href: '#loc', line: locSummary },
    { id: 'help', name: 'ขอความช่วยเหลือ', art: 'art/mod-help.svg', href: '#help', line: helpLine, simple: false },   // หน้าแรกแบบง่ายมีปุ่มแดงแทน
    { id: 'ask', name: 'ถามก่อนโอน', art: 'art/mod-scam.svg', href: '#ask', line: askLine, simple: false },            // หน้าแรกแบบง่ายมีปุ่มใหญ่แทน
  ];
  function mods() { var m = me(); return MODS.filter(function (x) { return !x.on || x.on(m); }); }
  function modLink(x, big) {
    return '<a class="mod' + (big ? ' big' : '') + '" href="' + x.href + '"><span class="mod-icon art"><img src="' + x.art + '" alt="" width="56" height="56" decoding="async"></span>' +
      '<span class="mod-body"><b>' + esc(x.name) + '</b><span class="muted small">' + x.line() + '</span></span>' + icon('chev', 'chev') + '</a>';
  }
  function debtLine() {
    var owe = 0, owed = 0;
    S.debts.forEach(function (x) { if (x.closed) return; var b = Math.max(0, calc(x).bal); if (side(x).iBorrow) owe += b; else owed += b; });
    if (!S.debts.length) return 'ยังไม่ได้จด';
    return [owe ? 'เราค้างรวม ' + money(owe) + ' บาท' : '', owed ? 'คนในบ้านค้างเรา ' + money(owed) + ' บาท' : ''].filter(Boolean).join('<br>') || 'ไม่มียอดค้าง';
  }

  /* รายการต้องทำ — ใช้ทั้งหน้าบ้านปกติและแบบง่าย (แบบง่าย: ปุ่มเต็มความกว้าง คำบนปุ่มบอกชัดว่ากดแล้วเกิดอะไร) */
  function todoRows(simple) {
    var rows = pings().map(function (p) {
      return { what: '<b>' + esc(member(p.from).name) + '</b>ขอดูตำแหน่งของคุณ<br><span class="muted small">' + ago(p.at) + '</span>',
        main: { act: 'loc-reply', id: p.from, ic: 'locate', t: 'ส่งให้', big: 'ส่งตำแหน่งให้' } };
    });
    rows = rows.concat(morningRows(simple));
    todos().forEach(function (x) {
      if (x.t === 'ok') {
        var gotMoney = x.e.kind === 'repay' ? !x.v.iBorrow : x.v.iBorrow; // เราเป็นคนได้รับเงินในรายการนี้
        rows.push({ what: '<b>' + esc(who(x.e.created_by)) + '</b>จดว่า' + (x.e.kind === 'repay' ? 'คืนเงิน' : 'ให้ยืมเพิ่ม') +
            ' <b class="num">' + money(x.e.amount) + '</b> บาท<br><span class="muted small">' + esc(x.v.head) + ' · ' + dShort(x.e.on_date) + '</span>',
          main: { act: 'ok', id: x.e.id, t: 'ยืนยัน', big: gotMoney ? 'ได้รับเงินแล้ว' : 'ถูกต้อง ยืนยัน' },
          alt: { href: '#debt/' + x.d.id, t: 'ดูก่อน' } });
      } else if (x.t === 'paid') {
        rows.push({ what: '<b>' + esc(x.v.head) + '</b> คืนครบแล้ว<br><span class="muted small">ดูใบปิดหนี้ แล้วกดปิดหนี้ก้อนนี้ได้</span>',
          main: { href: '#debt/' + x.d.id, t: 'ดู', big: 'ดูใบปิดหนี้', plain: true } });
      } else {
        rows.push({ what: esc(x.v.head) + ' เดือนนี้ยังขาด <b class="num">' + money(x.p.need) + '</b> บาท<br>' +
            '<span class="small ' + (x.p.late ? 'late' : 'muted') + '">' + dueText(x.p) + '</span>',
          main: payOf(x.d.lender) ? { act: 'pay-qr', id: x.d.id, ic: 'qr', t: 'สแกนจ่าย' } : { href: '#debt/' + x.d.id, t: 'ดู', big: 'ดูหนี้ก้อนนี้', plain: true },
          alt: payOf(x.d.lender) ? { href: '#debt/' + x.d.id, t: 'ดู' } : null });
      }
    });
    return rows;
  }
  function todoBtn(b, cls, big) {
    var t = (big && b.big) || b.t, ic = b.ic ? icon(b.ic) : '';
    return b.href ? '<a class="btn ' + cls + '" href="' + b.href + '">' + ic + t + '</a>'
      : '<button class="btn ' + cls + '" data-act="' + b.act + '" data-id="' + esc(b.id) + '">' + ic + t + '</button>';
  }
  function todoSection(big) {
    var rows = todoRows(big);
    if (!rows.length) {
      return '<section class="page calm"><img class="calm-art" src="art/all-done.webp" alt="" width="104" height="104" decoding="async">' +
        '<div><h2>ไม่มีอะไรต้องทำ</h2><p class="muted small">มีรายการรอยืนยัน หรือถึงงวดผ่อนเมื่อไร จะขึ้นตรงนี้</p></div></section>';
    }
    return '<section class="page"><div class="page-head"><h2>ต้องทำ</h2></div><ul class="todo' + (big ? ' big' : '') + '">' + rows.map(function (r) {
      return '<li><div class="what">' + r.what + '</div>' + (big
        ? '<div class="acts">' + todoBtn(r.main, 'primary', true) + (r.alt ? todoBtn(r.alt, 'quiet', true) : '') + '</div>'
        : r.both ? '<div class="acts-s">' + todoBtn(r.main, 'small primary', false) + todoBtn(r.alt, 'small', false) + '</div>'
        : todoBtn(r.main, 'small' + (r.main.plain ? '' : ' primary'), false)) + '</li>';
    }).join('') + '</ul></section>';
  }
  function helloHtml(m) {
    return '<header class="hello"><h1>สวัสดี ' + esc(m.name) + '</h1>' +
      '<p class="muted">' + new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '</p></header>';
  }

  function pageHome() {
    var m = me();
    if (m.simple_home) return pageSimple();
    return helloHtml(m) + helpAlerts() + askAlerts() + helpMineBar() + askMineBar() + todoSection(false) +
      '<section class="page"><div class="page-head"><h2>ในบ้าน</h2></div>' + mods().map(function (x) { return modLink(x, false); }).join('') + '</section>';
  }

  /* หน้าแรกแบบง่าย (สำหรับผู้ใหญ่ในบ้าน) — ต้องทำ · โมดูลปุ่มใหญ่ · โทรหา */
  function pageSimple() {
    var m = me();
    return '<div class="simple">' + helloHtml(m) + helpAlerts() + askAlerts() + helpMineBar() + askMineBar() + morningHero() + todoSection(true) +
      '<section class="page">' + mods().filter(function (x) { return x.simple !== false; }).map(function (x) { return modLink(x, true); }).join('') + '</section>' +
      urgentBtns() +
      callSection() +
      '<p class="simple-foot"><a class="btn quiet" href="#me">ตั้งค่าหน้าตาแอป</a></p></div>';
  }
  // ปุ่มใหญ่ 2 ปุ่ม: มีคนขอให้โอนเงิน (C26) · ขอความช่วยเหลือ (C28) — ซ่อนปุ่มที่มีเรื่องค้างอยู่ (แถบด้านบนพาไปแทน)
  function urgentBtns() {
    var a = S.ask && !S.ask.mine ? askBtn() : '', b = S.help && !S.help.mine ? sosBtn() : '';
    return a || b ? '<section class="page urgent">' + a + b + '</section>' : '';
  }
  function callSection() {
    var mine = me().id, ppl = members().filter(function (x) { return x.id !== mine && x.active && x.phone; });
    return '<section class="page"><div class="page-head"><h2>โทรหา</h2></div>' +
      (ppl.length ? '<div class="calls">' + ppl.map(function (x) {
        return '<a class="call" href="tel:' + esc(x.phone) + '">' + icon('phone') + '<span>โทรหา ' + esc(x.name) + '<small>' + phoneText(x.phone) + '</small></span></a>';
      }).join('') + '</div>'
        : '<p class="muted">ยังไม่มีใครใส่เบอร์โทร ให้ลูก ๆ ใส่เบอร์ของตัวเองในหน้า "ฉัน" แล้วปุ่มโทรจะขึ้นตรงนี้</p>') + '</section>';
  }

  /* ── สวัสดีตอนเช้า (C7) ───────────────────────────────────────────────────
   * แม่ส่งการ์ดสวัสดีเข้า LINE ทุกเช้าอยู่แล้ว → กดในแอป = ได้การ์ด (card.js) + คนที่แม่เลือกรู้ว่าแม่สบายดี
   * ความรู้สึกเห็นเฉพาะคนที่เลือก (บนการ์ดไม่มี) · เตือนตามเวลาทำที่เซิร์ฟเวอร์ (private.morning_tick ทุก 10 นาที) */
  var HEART = '<span class="heart" aria-hidden="true">❤</span> ';
  var MOODS = { good: { t: 'สบายดี', e: '😊' }, tired: { t: 'เหนื่อยนิดหน่อย', e: '😌' }, unwell: { t: 'ไม่ค่อยสบาย', e: '🤒' } };
  function bkkNow() { return new Date(Date.now() + 7 * 3600000).toISOString(); }
  function mornDay() { return (S.morning && S.morning.day) || bkkNow().slice(0, 10); }
  function dayName(day) { return G.FamCard.DAYS[G.FamCard.weekday(day)]; }
  function dayVars(day) {
    var c = G.FamCard.COLORS[G.FamCard.weekday(day)];
    return ' style="--day:' + c.base + ';--day-soft:' + c.light + ';--day-deep:' + c.deep + '"';
  }
  function mornMe() { return S.morning && S.morning.me; }
  function mornWatch() { return (S.morning && S.morning.watch) || []; }
  async function mornLoad() { S.morning = await S.api.morning(); }
  function lateFor(w) { return !w.today && bkkNow().slice(11, 16) >= w.remind_at; }
  function morningLine() {
    var mm = mornMe();
    if (!mm) return 'ส่งการ์ดสวัสดีให้คนในบ้าน';
    var bits = mornWatch().map(function (w) {
      return esc(member(w.id).name) + (w.today ? ' ส่งแล้ว ' + hm(w.today.at) : ' ยังไม่ได้ส่ง');
    });
    if (mm.today) bits.unshift('วันนี้ส่งแล้ว ' + hm(mm.today.at));
    else if (mm.on) bits.unshift('วันนี้ยังไม่ได้ส่ง');
    return bits.join('<br>') || 'ส่งการ์ดสวัสดีให้คนในบ้าน';
  }
  // แถว "ต้องทำ": คนที่เราเฝ้าดู (ไม่ค่อยสบาย / ยังไม่ส่งเลยเวลา / ส่งแล้ว รอ ❤) + ของเราเอง (หน้าแรกแบบง่ายมีการ์ดใหญ่แทน)
  function morningRows(simple) {
    var rows = [], mm = mornMe();
    if (!mm) return rows;
    mornWatch().forEach(function (w) {
      var m = member(w.id), n = esc(m.name);
      var call = m.phone ? { href: 'tel:' + esc(m.phone), ic: 'phone', t: 'โทร', big: 'โทรหา' + n } : null;
      var heart = { act: 'morning-seen', id: w.id, t: '❤ เห็นแล้ว', big: '❤ เห็นแล้ว' };
      if (w.today && !w.seen) {
        var ill = w.today.mood === 'unwell';
        rows.push({ what: '<b>' + n + '</b>' + (ill ? 'อยากให้โทรหา' : 'ส่งสวัสดีแล้ว') +
            '<br><span class="small ' + (ill ? 'late' : 'muted') + '">' + MOODS[w.today.mood].t + ' · ' + hm(w.today.at) + '</span>',
          main: ill && call ? call : heart, alt: ill && call ? heart : null, both: !!(ill && call) });
      } else if (lateFor(w)) {
        rows.push({ what: '<b>' + n + '</b>ยังไม่ได้ส่งสวัสดีวันนี้<br><span class="small late">ปกติส่งก่อน ' + w.remind_at + ' น.</span>',
          main: call || { href: '#morning', t: 'ดู', plain: true } });
      }
    });
    if (!simple && mm.on && !mm.today) {
      rows.push({ what: 'วันนี้ยังไม่ได้ส่งสวัสดีตอนเช้า<br><span class="muted small">' +
          (mm.watchers.length ? esc(names(mm.watchers)) + ' รอดูอยู่' : 'กดแล้วได้การ์ดไปส่งใน LINE') + '</span>',
        main: { href: '#morning', t: 'ส่ง', big: 'ส่งสวัสดีตอนเช้า' } });
    }
    return rows;
  }
  function morningHero() {
    var mm = mornMe(), day = mornDay();
    if (!mm) return '';
    if (!mm.today) {
      return '<a class="hero-morning" href="#morning"' + dayVars(day) + '><span class="sun" aria-hidden="true"></span>' +
        '<span class="hm-body"><b>ส่งสวัสดีวัน' + dayName(day) + '</b><small>ได้การ์ดสวย ๆ ไปส่งใน LINE' +
        (mm.on && mm.watchers.length ? ' ' + esc(names(mm.watchers)) + 'จะรู้ว่าคุณสบายดี' : '') + '</small></span>' + icon('chev', 'chev') + '</a>';
    }
    return '<a class="hero-morning done" href="#morning"' + dayVars(day) + '><span class="sun" aria-hidden="true"></span>' +
      '<span class="hm-body"><b>ส่งสวัสดีแล้ว ' + hm(mm.today.at) + '</b><small>' +
      (mm.seen.length ? HEART + esc(names(mm.seen.map(function (x) { return x.id; }))) + ' เห็นแล้ว' : 'กดเพื่อส่งการ์ดอีกครั้ง') +
      '</small></span>' + icon('chev', 'chev') + '</a>';
  }
  // จุด 14 วัน (วันนี้อยู่ขวาสุด) — สีบอกความรู้สึก + มีคำอธิบายให้โปรแกรมอ่านหน้าจอ
  function moodDots(days, day) {
    var by = {}, base = Date.parse(day + 'T00:00:00Z'), out = '', n = 0;
    (days || []).forEach(function (x) { by[x.day] = x.mood; });
    for (var i = 13; i >= 0; i--) {
      var d = new Date(base - i * 864e5).toISOString().slice(0, 10), m = by[d];
      if (m) n++;
      out += '<span class="d ' + (m || 'none') + (i ? '' : ' today') + '" title="' + dShort(d) + ' · ' + (m ? MOODS[m].t : i ? 'ไม่ได้ส่ง' : 'ยังไม่ส่ง') + '"></span>';
    }
    return '<div class="dots" role="img" aria-label="14 วันที่ผ่านมา ส่งสวัสดี ' + n + ' วัน">' + out + '</div>';
  }

  function pageMorning() {
    var h = '<div class="page-head"><h1>สวัสดีตอนเช้า</h1></div>';
    var mm = mornMe(), day = mornDay();
    if (!mm) {
      return h + '<section class="page empty"><h2>เปิดไม่ได้</h2><p>ต่อเน็ตไม่ได้ หรือระบบยังไม่พร้อม</p>' +
        '<button class="btn primary" data-act="morning-refresh">ลองใหม่</button></section>';
    }
    var date = new Date(Date.parse(day + 'T05:00:00Z')).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
    var own = '';
    var h0 = h; h = '';
    h += '<section class="page morning"' + dayVars(day) + '><p class="m-date">' + date + '</p><h2 class="m-title">สวัสดีวัน' + dayName(day) + '</h2>';
    if (!mm.today || S.mornEdit) {
      var who = mm.on && mm.watchers.length ? esc(names(mm.watchers)) : '';
      h += '<p class="m-ask">วันนี้เป็นอย่างไรบ้าง</p><div class="moods">' + ['good', 'tired', 'unwell'].map(function (k) {
        var on = mm.today && mm.today.mood === k;
        return '<button class="mood" data-act="morning-send" data-id="' + k + '"' + (on ? ' aria-pressed="true"' : '') + '>' +
          '<span class="emo" aria-hidden="true">' + MOODS[k].e + '</span>' + MOODS[k].t + '</button>';
      }).join('') + '</div>' +
        '<p class="muted small">' + (who ? 'กดแล้วได้การ์ดไปส่งใน LINE · ' + who + 'จะรู้ว่าคุณส่งแล้ว · เลือก "ไม่ค่อยสบาย" ' + who + 'จะได้แจ้งเตือนให้โทรหา'
          : 'กดแล้วได้การ์ดไปส่งใน LINE · ยังไม่ได้เลือกว่าให้ใครรู้ ตั้งได้ด้านล่าง') + '</p>' +
        (S.mornEdit ? '<div class="btn-row" style="margin-top:12px"><button class="btn quiet" data-act="morning-cancel">ไม่เปลี่ยน</button></div>' : '');
    } else {
      h += '<div class="m-done"><p><b>ส่งแล้ว ' + hm(mm.today.at) + '</b> · ' + MOODS[mm.today.mood].e + ' ' + MOODS[mm.today.mood].t + '</p>' +
        (mm.seen.length ? '<p class="m-seen">' + mm.seen.map(function (x) { return HEART + esc(member(x.id).name) + ' เห็นแล้ว ' + hm(x.at); }).join('<br>') + '</p>'
          : mm.on && mm.watchers.length ? '<p class="muted small">ยังไม่มีใครเปิดดู</p>' : '') +
        '<div class="btn-row"><button class="btn primary" data-act="morning-card">' + icon('share') + 'ส่งการ์ด</button>' +
        '<button class="btn quiet" data-act="morning-mood">เปลี่ยนความรู้สึก</button></div></div>';
    }
    if (mm.days.length) h += '<div class="m-hist"><span class="muted small">14 วันที่ผ่านมา (ขวาสุด = วันนี้)</span>' + moodDots(mm.days, day) + '</div>';
    h += '</section>';
    own = h; h = '';
    var w = mornWatch();
    if (w.length) {
      h += '<section class="page"><div class="page-head"><h2>คนที่ให้คุณรู้</h2></div><ul class="watch">' + w.map(function (x) {
        var m = member(x.id), tag = x.today ? (x.today.mood === 'unwell' ? 'bad' : 'ok') : lateFor(x) ? 'late' : '';
        return '<li><div class="w-top"><b>' + esc(m.name) + '</b><span class="tag ' + tag + '">' +
          (x.today ? MOODS[x.today.mood].e + ' ' + MOODS[x.today.mood].t + ' · ' + hm(x.today.at) : 'ยังไม่ได้ส่ง · ปกติก่อน ' + x.remind_at + ' น.') + '</span></div>' +
          moodDots(x.days, day) + '<div class="btn-row">' +
          (x.today ? (x.seen ? '<span class="m-seen">' + HEART + 'คุณเห็นแล้ว</span>' : '<button class="btn small primary" data-act="morning-seen" data-id="' + esc(x.id) + '">❤ เห็นแล้ว</button>') : '') +
          (m.phone ? '<a class="btn small" href="tel:' + esc(m.phone) + '">' + icon('phone') + 'โทรหา' + esc(m.name) + '</a>' : '') + '</div></li>';
      }).join('') + '</ul></section>';
    }
    // ลูกที่ยังไม่ได้ใช้เอง: ดูคนที่ให้รู้ก่อน ส่งของตัวเองไว้ข้างล่าง
    return h0 + (!mm.set && w.length ? h + own : own + h) + morningSettings();
  }
  function morningSettings() {
    var mm = mornMe(), mine = me().id;
    var ppl = members().filter(function (x) { return x.id !== mine && x.active && x.linked; });
    var sel = mm.set ? mm.watchers : ppl.map(function (x) { return x.id; });           // ครั้งแรก: ติ๊กทุกคนไว้ให้
    var rem = ['06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00'], al = ['12:00', '14:00', '16:00', '18:00', '20:00'];
    if (rem.indexOf(mm.remind_at) < 0) { rem.push(mm.remind_at); rem.sort(); }
    if (mm.alert_at && al.indexOf(mm.alert_at) < 0) { al.push(mm.alert_at); al.sort(); }
    var opt = function (v, cur, t) { return '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + (t || v + ' น.') + '</option>'; };
    var body = '<form id="morning-form" class="m-set" novalidate>' +
      '<label class="check"><input type="checkbox" name="on"' + (!mm.set || mm.on ? ' checked' : '') + '><span>ใช้สวัสดีตอนเช้า<br>' +
      '<span class="muted small">เตือนฉันถ้าลืมส่ง และบอกคนที่เลือกถ้าเงียบนาน</span></span></label>' +
      '<fieldset class="checks"><legend>ให้ใครรู้ว่าคุณส่งแล้ว</legend>' + (ppl.length ? ppl.map(function (x) {
        return '<label class="check"><input type="checkbox" name="w" value="' + esc(x.id) + '"' + (sel.indexOf(x.id) >= 0 ? ' checked' : '') + '><span>' + esc(x.name) + '</span></label>';
      }).join('') : '<p class="muted small">ยังไม่มีคนในบ้านที่มีบัญชี ชวนลูก ๆ เข้าแอปก่อน</p>') + '</fieldset>' +
      '<p class="hint">รายชื่อนี้ใช้กับปุ่ม "ขอความช่วยเหลือ" และ "ถามก่อนโอน" ด้วย</p>' +
      '<label class="field"><span>เตือนฉันถ้ายังไม่ส่งภายใน</span><select class="input" name="remind">' +
      rem.map(function (v) { return opt(v, mm.remind_at); }).join('') + '</select></label>' +
      '<label class="field"><span>บอกคนที่เลือก ถ้ายังเงียบถึง</span><select class="input" name="alert">' + opt('', mm.alert_at || '', 'ไม่ต้องบอก') +
      al.map(function (v) { return opt(v, mm.alert_at); }).join('') + '</select></label>' +
      '<p class="err" role="alert"></p><div class="btn-row"><button class="btn primary" type="submit">' + (mm.set ? 'บันทึก' : 'เริ่มใช้') + '</button></div>' +
      (S.pushDev ? '' : '<p class="hint">เครื่องนี้ยังไม่ได้เปิดรับแจ้งเตือน เปิดได้ในหน้า "ฉัน" ไม่งั้นจะไม่มีอะไรเด้งเตือนในเครื่องนี้</p>') +
      '<p class="muted small" style="margin-top:12px">คนที่เลือกเห็นเวลาที่ส่งกับความรู้สึก ผู้ดูแลก็ไม่เห็นถ้าไม่ได้ถูกเลือก · บนการ์ดไม่มีความรู้สึก · ' +
      'ไม่ใช่ระบบฉุกเฉิน เจ็บป่วยฉุกเฉินโทร 1669</p></form>';
    return '<section class="page"><details class="m-details"' + (mm.set ? '' : ' open') + '><summary><h2>' + (mm.set ? 'ตั้งค่า' : 'เริ่มใช้สวัสดีตอนเช้า') +
      '</h2>' + icon('chev', 'chev') + '</summary>' + body + '</details></section>';
  }
  function morningCardSheet() {
    var day = mornDay(), name = me().name, v = 0;
    imgSheet('การ์ดสวัสดีวัน' + dayName(day), {
      arg: 0,
      head: '<p class="muted" style="margin-top:6px">กด "ส่ง LINE / แชร์" แล้วเลือกกลุ่มครอบครัว</p>',
      foot: '<div class="btn-row" style="margin-top:10px"><button class="btn quiet" type="button" data-x="reroll">เปลี่ยนลายดอกไม้</button></div>',
      make: function (vv) { return G.FamCard.morning({ day: day, name: name, variant: vv }).then(toBlob); },
      name: function () { return 'sawasdee-' + day + '.png'; },
      alt: function () { return 'การ์ดสวัสดีวัน' + dayName(day) + ' จาก ' + name; },
      mount: function (el, build) { el.querySelector('[data-x=reroll]').addEventListener('click', function () { build(++v); }); },
    });
  }

  /* ── ขอความช่วยเหลือ (C28) ────────────────────────────────────────────────
   * ปุ่มแดง: กดค้าง 2 วินาที = ส่งเลย · แตะสั้น = หน้ายืนยัน (กันกดพลาดในกระเป๋า)
   * ส่งแล้วหาตำแหน่งครั้งเดียวแนบไป (แม้ไม่ได้เปิดแชร์ตำแหน่ง) · ผู้รับ = คนที่เลือก (ชุดเดียวกับสวัสดีตอนเช้า) ไม่เลือก = ทุกคน
   * ไม่ใช่ระบบฉุกเฉิน: ปุ่มโทร 1669 อยู่ในหน้าเสมอ */
  var HOLD_MS = 2000;
  var REPLY = { going: 'กำลังไป', called: 'โทรหาแล้ว' };
  function helpCalls() { return (S.help && S.help.calls) || []; }
  async function helpLoad() { S.help = await S.api.help(); }
  function helpLine() {
    if (!S.help) return 'บอกคนในบ้านทันทีเมื่อต้องการคนช่วย';
    if (S.help.mine) return 'ส่งแล้ว ' + hm(S.help.mine.at) + ' · รอคนตอบ';
    if (helpCalls().length) return 'มีคนขอความช่วยเหลือ';
    return S.help.to.length ? 'กดแล้วบอก ' + esc(names(S.help.to)) + ' ทันที' : 'ยังไม่มีคนในบ้านที่มีบัญชี';
  }
  function sosBtn() {
    return '<button class="sos" type="button" data-act="help-ask" data-hold><span class="sos-fill" aria-hidden="true"></span>' +
      '<span class="sos-t"><b>' + icon('bell') + 'ขอความช่วยเหลือ</b><small>กดค้าง 2 วินาที หรือแตะแล้วยืนยัน</small></span></button>';
  }
  function repliesText(list) {
    return (list || []).map(function (r) { return '<b>' + esc(member(r.id).name) + '</b> ' + REPLY[r.kind] + ' ' + hm(r.at); }).join('<br>');
  }
  // แถบแดงบนสุดของหน้าบ้าน (และหน้าขอความช่วยเหลือ) เมื่อมีคนขอให้เราช่วย
  function helpAlerts() {
    var mine = me().id;
    return helpCalls().map(function (c) {
      var m = member(c.member), n = esc(m.name), my = (c.replies || []).find(function (r) { return r.id === mine; });
      var loc = c.lat != null
        ? (c.place ? esc(atPlace(c.place)) + ' · ' : '') + (c.acc ? 'แม่นยำ ~' + fmtM(c.acc) + ' · ' : '') +
          '<a href="' + gmaps(c.lat, c.lng) + '" target="_blank" rel="noopener">เปิดแผนที่</a>'
        : 'ยังไม่ได้ตำแหน่ง';
      var rb = function (k) {
        return '<button class="btn small' + (my && my.kind === k ? ' on' : '') + '" data-act="help-reply" data-id="' + esc(c.id) + '" data-k="' + k + '"' +
          (my && my.kind === k ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>' + REPLY[k] + '</button>';
      };
      return '<section class="help-alert" role="alert"><div class="ha-head">' + icon('bell') + '<div><b>' + n + 'ขอความช่วยเหลือ</b>' +
        '<small>' + hm(c.at) + ' · ' + ago(c.at) + '</small></div></div>' +
        '<p class="ha-loc">' + icon('pin') + '<span>' + loc + '</span></p>' +
        ((c.replies || []).length ? '<p class="ha-rep">' + repliesText(c.replies) + '</p>' : '<p class="ha-rep">ยังไม่มีใครตอบ</p>') +
        '<div class="ha-acts">' + (m.phone ? '<a class="btn primary-red" href="tel:' + esc(m.phone) + '">' + icon('phone') + 'โทรหา' + n + '</a>' : '') +
        rb('going') + rb('called') +
        '<button class="btn small quiet" data-act="help-close" data-id="' + esc(c.id) + '" data-how="ok">เรียบร้อยแล้ว</button></div></section>';
    }).join('');
  }
  // แถบของเราเอง (ส่งแล้ว รอคนตอบ) บนหน้าบ้าน
  function helpMineBar() {
    var x = S.help && S.help.mine;
    if (!x || route().page === 'help') return '';
    return '<a class="help-bar" href="#help">' + icon('bell') + '<span><b>คุณขอความช่วยเหลืออยู่ ' + hm(x.at) + '</b><small>' +
      (x.replies.length ? x.replies.map(function (r) { return esc(member(r.id).name) + ' ' + REPLY[r.kind]; }).join(' · ') : 'ยังไม่มีใครตอบ แตะเพื่อดู') +
      '</small></span>' + icon('chev', 'chev') + '</a>';
  }
  function pageHelp() {
    var h = '<div class="page-head"><h1>ขอความช่วยเหลือ</h1></div>', H = S.help;
    if (!H) {
      return h + '<section class="page empty"><h2>เปิดไม่ได้</h2><p>ต่อเน็ตไม่ได้ หรือระบบยังไม่พร้อม · เรื่องด่วนโทร 1669</p>' +
        '<button class="btn primary" data-act="help-refresh">ลองใหม่</button></section>' + sos1669();
    }
    h += helpAlerts();
    var x = H.mine;
    if (x) {
      var loc = x.loc ? 'ส่งตำแหน่งแล้ว' + (x.acc ? ' (แม่นยำ ~' + fmtM(x.acc) + ')' : '')
        : S.helpLoc === 'wait' ? 'กำลังหาตำแหน่ง…'
        : S.helpLoc === 'denied' ? 'ส่งตำแหน่งไม่ได้ เครื่องนี้ไม่ได้อนุญาตตำแหน่ง'
        : S.helpLoc === 'fail' ? 'หาตำแหน่งไม่เจอ' : 'ยังไม่ได้ส่งตำแหน่ง';
      h += '<section class="page help-mine" role="status"><h2>ส่งแล้ว ' + hm(x.at) + '</h2>' +
        '<p>' + (x.to.length ? 'บอก' + esc(names(x.to)) + 'แล้ว' : 'ยังไม่มีใครในบ้านที่มีบัญชี โทร 1669 หรือโทรหาคนในบ้าน') + '</p>' +
        '<p class="ha-loc">' + icon('pin') + '<span>' + loc + '</span>' +
        (!x.loc && S.helpLoc !== 'wait' ? ' <button class="btn small" data-act="help-locate">ส่งตำแหน่ง</button>' : '') + '</p>' +
        '<div class="help-reps">' + (x.replies.length ? repliesText(x.replies) : '<span class="muted">ยังไม่มีใครตอบ</span>') + '</div>' +
        '<div class="btn-row"><button class="btn primary" data-act="help-close" data-id="' + esc(x.id) + '" data-how="ok">เรียบร้อยแล้ว</button>' +
        '<button class="btn" data-act="help-again">เตือนซ้ำ</button></div>' +
        '<div class="btn-row" style="margin-top:8px"><button class="btn quiet danger" data-act="help-close" data-id="' + esc(x.id) + '" data-how="mistake">ยกเลิก กดผิด</button></div></section>';
    } else {
      h += '<section class="page">' + sosBtn() + '<p class="muted small" style="margin-top:10px">' +
        (H.to.length ? 'จะบอก <b>' + esc(names(H.to)) + '</b> ทันที พร้อมตำแหน่งตอนนี้ครั้งเดียว' : 'ยังไม่มีคนในบ้านที่มีบัญชี กดแล้วจะไม่มีใครได้รับ โทร 1669 หรือโทรหาคนในบ้านแทน') + '</p></section>';
    }
    h += sos1669() + careSection();
    h += '<p class="muted small help-note">ปุ่มนี้ทำงานเมื่อกดเองเท่านั้น ไม่รู้เองว่าล้ม · ไม่แทน 1669 · คนที่ได้รับเห็นตำแหน่งจนกว่าจะปิดเรื่อง (ไม่เกิน 24 ชม.) แล้วลบทันที</p>';
    return h;
  }
  function sos1669() {
    var mine = me().id, ppl = members().filter(function (m) { return m.id !== mine && m.active && m.phone; });
    return '<section class="page"><div class="calls"><a class="call c1669" href="tel:1669">' + icon('phone') +
      '<span>โทร 1669<small>เจ็บป่วยฉุกเฉิน เรียกรถพยาบาล</small></span></a>' +
      ppl.map(function (m) { return '<a class="call" href="tel:' + esc(m.phone) + '">' + icon('phone') + '<span>โทรหา ' + esc(m.name) + '<small>' + phoneText(m.phone) + '</small></span></a>'; }).join('') +
      '</div></section>';
  }
  function careSection() {
    var mine = me().id, ppl = members().filter(function (x) { return x.id !== mine && x.active && x.linked; });
    var H = S.help || S.ask, sel = H && H.chosen ? H.to : [];
    return '<section class="page"><details class="m-details"><summary><h2>คนที่จะได้รับ</h2>' + icon('chev', 'chev') + '</summary>' +
      '<form id="care-form" class="m-set" novalidate><fieldset class="checks"><legend>บอกใครเมื่อขอความช่วยเหลือ หรือถามก่อนโอน</legend>' +
      (ppl.length ? ppl.map(function (x) {
        return '<label class="check"><input type="checkbox" name="w" value="' + esc(x.id) + '"' + (sel.indexOf(x.id) >= 0 ? ' checked' : '') + '><span>' + esc(x.name) + '</span></label>';
      }).join('') : '<p class="muted small">ยังไม่มีคนในบ้านที่มีบัญชี</p>') + '</fieldset>' +
      '<p class="hint">ไม่ติ๊กใครเลย = บอกทุกคนในบ้าน · รายชื่อนี้ชุดเดียวกับ "สวัสดีตอนเช้า"</p>' +
      '<p class="err" role="alert"></p><div class="btn-row"><button class="btn primary" type="submit">บันทึก</button></div></form></details></section>';
  }
  function helpAsk() {
    var to = S.help ? S.help.to : [];
    openSheet('ขอความช่วยเหลือ', '<p style="margin-top:8px">' + (to.length ? 'จะบอก <b>' + esc(names(to)) + '</b> ทันที พร้อมตำแหน่งตอนนี้' : 'ยังไม่มีคนในบ้านที่มีบัญชี') + '</p>' +
      '<div class="btn-row" style="margin-top:14px"><button class="btn primary-red big" type="button" data-x="go">' + icon('bell') + 'ส่งเลย</button>' +
      '<button class="btn quiet" type="button" data-x="no">ไม่ส่ง</button></div>' +
      '<p class="muted small" style="margin-top:12px">เจ็บป่วยฉุกเฉิน <a href="tel:1669">โทร 1669</a></p>', function (el) {
      el.querySelector('[data-x=go]').addEventListener('click', function (e) { quiet(helpGo(e.currentTarget)); });
      el.querySelector('[data-x=no]').addEventListener('click', closeSheet);
    });
  }
  async function helpGo(btn) {
    return busy(btn && btn.isConnected ? btn : null, async function () {
      var r = await S.api.helpSend();
      closeSheet();
      if (r.sent && !r.again) S.helpLoc = null;
      await helpLoad();
      if (location.hash !== '#help') location.hash = '#help'; else render();
      toast(!r.to.length ? 'ส่งแล้ว แต่ยังไม่มีใครในบ้านที่มีบัญชี โทร 1669 หรือโทรหาคนในบ้าน'
        : !r.sent ? 'เพิ่งส่งไปเมื่อสักครู่ รอคนตอบก่อน' : r.again ? 'เตือนซ้ำแล้ว' : 'ส่งแล้ว บอก' + names(r.to) + 'แล้ว', !r.to.length);
      if (!S.help.mine.loc && S.helpLoc !== 'wait') helpLocate();
    });
  }
  function helpLocate() {
    if (!navigator.geolocation) { S.helpLoc = 'fail'; return render(); }
    S.helpLoc = 'wait'; render();
    navigator.geolocation.getCurrentPosition(function (p) {
      quiet(S.api.helpLoc({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) })
        .then(function () { S.helpLoc = 'ok'; return helpLoad(); }).then(render, function (e) { S.helpLoc = 'fail'; render(); throw e; }));
    }, function (e) { S.helpLoc = e && e.code === 1 ? 'denied' : 'fail'; render(); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  }

  /* ── ถามก่อนโอน (C26) ─────────────────────────────────────────────────────
   * มีคนขอให้โอนเงิน → แตะปุ่มบนหน้าแรก → แตะว่าแบบไหน = ถามคนที่เลือกไว้ทันที (2 แตะ · ผู้รับชุดเดียวกับขอความช่วยเหลือ)
   * คนที่ได้รับตอบ "อย่าเพิ่งโอน รอก่อน" / "เดี๋ยวโทรหา" → ขึ้นจอเจ้าของตัวใหญ่ · แนบรูปหน้าจอ + เล่าเพิ่มได้ (ปิดเรื่องแล้วลบ)
   * คำลับครอบครัว (ผู้ดูแลตั้ง เลือกคนเห็น · ต้องแตะก่อนถึงโชว์) + มุกที่เจอบ่อย · แอปไม่ฟังสาย ไม่อ่านแชต ไม่ตรวจเลขบัญชี */
  var ASK_KINDS = {
    official: { e: '👮', t: 'โทรมาอ้างเป็นตำรวจ ธนาคาร หรือหน่วยงาน' },
    kin: { e: '👦', t: 'อ้างเป็นลูกหลาน หรือคนรู้จัก' },
    link: { e: '🔗', t: 'ส่งลิงก์มาให้กด' },
    app: { e: '📱', t: 'ให้ลงแอป' },
    other: { e: '💬', t: 'อย่างอื่น เช่น ขายของ ชวนลงทุน ได้รางวัล' },
  };
  var ASK_REPLY = { wait: 'อย่าเพิ่งโอน รอก่อน', call: 'เดี๋ยวโทรหา' };
  var TIPS = [
    'ตำรวจ ศาล ธนาคาร ไม่โทรมาสั่งให้โอนเงิน ใครโทรมาแบบนี้ วางสายได้เลย',
    'ธนาคารไม่ส่งลิงก์ทาง SMS หรือ LINE ให้กด อย่ากดลิงก์จากคนที่ไม่รู้จัก',
    'ไม่ลงแอปตามที่คนแปลกหน้าบอก แอปแบบนี้แอบคุมมือถือแล้วดูดเงินได้',
    'ลูกหลานโทรมาจากเบอร์ใหม่ ขอเงินด่วน ให้ถามคำลับ หรือวางแล้วโทรกลับเบอร์เดิมที่รู้จัก',
    'ใครเร่งให้โอนเดี๋ยวนี้ หรือห้ามบอกใคร คือมิจฉาชีพ ถามคนในบ้านก่อนทุกครั้ง',
  ];
  function askCalls() { return (S.ask && S.ask.calls) || []; }
  async function askLoad() { S.ask = await S.api.ask(); }
  function askKind(k) { return ASK_KINDS[k] || ASK_KINDS.other; }
  function askLine() {
    if (!S.ask) return 'มีคนขอให้โอนเงิน ถามคนในบ้านก่อน';
    if (S.ask.mine) return 'ถามแล้ว ' + hm(S.ask.mine.at) + ' · ' + (S.ask.mine.replies.length ? 'มีคนตอบแล้ว' : 'รอคนตอบ');
    if (askCalls().length) return 'มีคนอยากถามด่วน';
    return S.ask.to.length ? 'มีคนขอให้โอนเงิน กดถาม ' + esc(names(S.ask.to)) + ' ก่อน' : 'ยังไม่มีคนในบ้านที่มีบัญชี';
  }
  // ปุ่มใหญ่บนหน้าแรกแบบง่าย (แตะที่ 1 ของ 2)
  function askBtn() {
    var to = S.ask ? S.ask.to : [];
    return '<a class="ask-btn" href="#ask"><b>' + icon('hand') + 'มีคนขอให้โอนเงิน</b><small>' +
      (to.length ? 'กดถาม ' + esc(names(to)) + ' ก่อนโอน' : 'กดดูวิธีรับมือก่อนโอน') + '</small></a>';
  }
  function askRepText(list) {
    return (list || []).map(function (r) { return '<b>' + esc(member(r.id).name) + '</b> ' + ASK_REPLY[r.kind] + ' ' + hm(r.at); }).join('<br>');
  }
  // แถบบนสุดของหน้าบ้าน (และหน้าถามก่อนโอน) เมื่อมีคนในบ้านถามเรา
  function askAlerts() {
    var mine = me().id;
    return askCalls().map(function (c) {
      var m = member(c.member), n = esc(m.name), k = askKind(c.kind), my = (c.replies || []).find(function (r) { return r.id === mine; });
      var rb = function (x) {
        var on = !!(my && my.kind === x);
        return '<button class="btn' + (x === 'wait' ? ' stop' : '') + (on ? ' on' : '') + '" data-act="ask-reply" data-id="' + esc(c.id) + '" data-k="' + x + '" aria-pressed="' + on + '">' +
          icon(x === 'wait' ? 'hand' : 'phone') + ASK_REPLY[x] + '</button>';
      };
      return '<section class="ask-alert" role="alert"><div class="aa-head">' + icon('hand') + '<div><b>' + n + 'อยากถามด่วน</b>' +
        '<small>มีคนขอให้โอนเงิน · ' + hm(c.at) + ' · ' + ago(c.at) + '</small></div></div>' +
        '<p class="aa-kind"><span aria-hidden="true">' + k.e + '</span> ' + k.t + '</p>' +
        (c.note ? '<p class="aa-note">' + esc(c.note) + '</p>' : '') +
        (c.photo ? '<p><button class="btn small" data-act="ask-photo" data-id="' + esc(c.id) + '">' + icon('camera') + 'ดูรูปหน้าจอ</button></p>' : '') +
        '<p class="ha-rep">' + (c.replies.length ? askRepText(c.replies) : 'ยังไม่มีใครตอบ') + '</p>' +
        '<div class="aa-acts">' + rb('wait') + rb('call') +
        (m.phone ? '<a class="btn primary" href="tel:' + esc(m.phone) + '">' + icon('phone') + 'โทรหา' + n + '</a>' : '') +
        '<button class="btn small quiet" data-act="ask-close" data-id="' + esc(c.id) + '" data-how="ok">เรียบร้อยแล้ว</button></div>' +
        '<p class="muted small aa-tip">ถาม' + n + 'ว่าใครโทรมา ให้โอนไปไหน ถ้าโอนไปแล้ว โทร 1441 กับธนาคารทันที</p></section>';
    }).join('');
  }
  // คำตอบตัวใหญ่บนจอเจ้าของ: อย่าเพิ่งโอน > จะโทรหา > รอคำตอบ
  function askAnswer(x) {
    var by = function (k) { return x.replies.filter(function (r) { return r.kind === k; }).map(function (r) { return r.id; }); };
    var w = by('wait'), c = by('call');
    if (w.length) {
      return '<span class="ask-ans stop">' + icon('hand') + '<span><b>อย่าเพิ่งโอน</b><small>รอ' + esc(names(w)) + 'ก่อน' +
        (c.length ? ' · ' + esc(names(c)) + 'จะโทรหา' : '') + '</small></span></span>';
    }
    if (c.length) return '<span class="ask-ans call">' + icon('phone') + '<span><b>' + esc(names(c)) + 'จะโทรหา</b><small>รอรับสาย ระหว่างนี้<span class="nw">อย่าเพิ่งโอน</span></small></span></span>';
    return '<span class="ask-ans wait">' + icon('hand') + '<span><b>รอคำตอบอยู่</b><small>ถามแล้ว ระหว่างนี้<span class="nw">อย่าเพิ่งโอน</span> วางสายได้ <span class="nw">ไม่เสียมารยาท</span></small></span></span>';
  }
  function askMineBar() {
    var x = S.ask && S.ask.mine;
    if (!x || route().page === 'ask') return '';
    return '<a class="ask-bar" href="#ask">' + askAnswer(x) + icon('chev', 'chev') + '</a>';
  }
  function pageAsk() {
    var h = '<div class="page-head"><h1>ถามก่อนโอน</h1></div>', A = S.ask;
    if (!A) {
      return h + '<section class="page empty"><h2>เปิดไม่ได้</h2><p>ต่อเน็ตไม่ได้ หรือระบบยังไม่พร้อม · อย่าเพิ่งโอน โทรหาคนในบ้านก่อน</p>' +
        '<button class="btn primary" data-act="ask-refresh">ลองใหม่</button></section>' + ask1441();
    }
    h += askAlerts();
    var x = A.mine;
    if (x) {
      var k = askKind(x.kind);
      h += '<section class="page ask-mine" role="status"><div class="ask-ans-wrap">' + askAnswer(x) + '</div>' +
        (x.replies.length ? '<p class="help-reps">' + askRepText(x.replies) + '</p>' : '') +
        '<p class="muted small">' + hm(x.at) + ' · <span aria-hidden="true">' + k.e + '</span> ' + k.t + '<br>' +
        (x.to.length ? 'ถาม' + esc(names(x.to)) + 'แล้ว' : 'ยังไม่มีใครในบ้านที่มีบัญชี โทรหาคนในบ้านแทน') + '</p>' +
        '<div class="ask-more">' +
        (S.askUp ? '<p class="muted">กำลังส่งรูป…</p>'
          : x.photo ? '<p>' + icon('check') + ' ส่งรูปหน้าจอแล้ว</p><div class="btn-row photo-acts"><button class="btn small" data-act="ask-photo" data-id="' + esc(x.id) + '">ดูรูป</button>' +
            '<button class="btn small" data-act="ask-pick">เปลี่ยนรูป</button><button class="btn small quiet danger" data-act="ask-photo-drop" data-id="' + esc(x.id) + '">เอารูปออก</button></div>'
          : '<button class="btn wide" data-act="ask-pick">' + icon('camera') + 'ส่งรูปหน้าจอให้ดู</button><p class="muted small">เช่น แชต ลิงก์ หรือเลขบัญชีที่เขาให้โอน</p>') +
        '<input type="file" accept="image/*" id="ask-file" class="visually-hidden" tabindex="-1">' +
        (x.note ? '<p class="aa-note">' + esc(x.note) + '</p>' : '') +
        '<button class="btn wide" data-act="ask-note" data-id="' + esc(x.id) + '">' + icon('pen') + (x.note ? 'แก้ที่เล่า' : 'เล่าเพิ่ม (พิมพ์หรือพูด)') + '</button></div>' +
        '<div class="btn-row"><button class="btn primary" data-act="ask-close" data-id="' + esc(x.id) + '" data-how="ok">เรียบร้อยแล้ว</button>' +
        '<button class="btn" data-act="ask-again">เตือนซ้ำ</button></div>' +
        '<div class="btn-row" style="margin-top:8px"><button class="btn quiet danger" data-act="ask-close" data-id="' + esc(x.id) + '" data-how="mistake">ยกเลิก กดผิด</button></div></section>';
    } else {
      h += '<section class="page"><h2 class="ask-q">ใครขอให้โอนเงิน แบบไหน</h2><div class="kinds">' + Object.keys(ASK_KINDS).map(function (key) {
        return '<button class="kind" data-act="ask-send" data-id="' + key + '"><span class="emo" aria-hidden="true">' + ASK_KINDS[key].e + '</span>' + ASK_KINDS[key].t + '</button>';
      }).join('') + '</div><p class="muted small">' +
        (A.to.length ? 'แตะแล้วถาม <b>' + esc(names(A.to)) + '</b> ทันที · ยังไม่ต้องโอนอะไร วางสายก่อนได้' : 'ยังไม่มีคนในบ้านที่มีบัญชี แตะแล้วจะไม่มีใครได้รับ โทรหาคนในบ้านแทน') + '</p></section>';
    }
    h += wordSection() + tipsSection() + ask1441() + careSection() + askCfgSection();
    h += '<p class="muted small help-note">แอปไม่ฟังสาย ไม่อ่านแชต ไม่ตรวจเลขบัญชี · คนที่ได้รับเห็นรูปกับที่เล่าจนกว่าจะปิดเรื่อง (ไม่เกิน 24 ชม.) แล้วลบทันที · แจ้งเตือนบอกแค่ว่าอยากถามด่วน</p>';
    return h;
  }
  function wordSection() {
    var W = S.ask.word, admin = me().role === 'admin';
    if (!W.see) return W.set ? '<section class="page"><div class="page-head"><h2>คำลับครอบครัว</h2></div><p class="muted">บ้านเรามีคำลับแล้ว ถามผู้ดูแลถ้ายังไม่รู้</p></section>' : '';
    var body = !W.set ? '<p class="muted">ยังไม่ได้ตั้งคำลับ' + (admin ? ' ตั้งได้ที่ "ตั้งคำลับและมุก" ด้านล่าง' : ' บอกผู้ดูแลให้ตั้ง') + '</p>'
      : S.askWord ? '<p class="word-big">' + esc(S.askWord) + '</p><div class="btn-row"><button class="btn quiet" data-act="ask-word-hide">ซ่อน</button></div>'
      : '<button class="btn wide" data-act="ask-word">' + icon('key') + 'แตะเพื่อดูคำลับ</button>';
    return '<section class="page word"><div class="page-head"><h2>คำลับครอบครัว</h2></div>' +
      '<p>ใครโทรมาบอกว่าเป็นลูกหลาน แล้วขอเงิน ให้ถามคำลับ ตอบไม่ได้ = ไม่ใช่คนในบ้าน วางสายได้เลย</p>' + body + '</section>';
  }
  function tipsSection() {
    var t = S.ask.tips && S.ask.tips.length ? S.ask.tips : TIPS;
    return '<section class="page"><div class="page-head"><h2>มุกที่เจอบ่อย</h2></div><ul class="tips">' +
      t.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>';
  }
  function ask1441() {
    return '<section class="page"><div class="calls"><a class="call c1441" href="tel:1441">' + icon('phone') +
      '<span>โทร 1441<small>โอนไปแล้ว หรือคิดว่าโดนหลอก แจ้งอายัดบัญชีคนร้าย 24 ชม.</small></span></a></div>' +
      '<p class="muted small" style="margin-top:8px">แล้วโทรธนาคารของคุณทันที เบอร์อยู่หลังบัตร ATM หรือในแอปธนาคาร</p></section>';
  }
  // ผู้ดูแล: คำลับ + ใครเห็น + มุก
  function askCfgSection() {
    if (me().role !== 'admin') return '';
    var A = S.ask, mine = me().id, ppl = members().filter(function (x) { return x.id !== mine && x.active && x.linked; });
    var sel = !A.word.set && !(A.viewers || []).length ? ppl.map(function (x) { return x.id; }) : (A.viewers || []);   // ครั้งแรก: ติ๊กทุกคนไว้ให้
    var tips = (A.tips && A.tips.length ? A.tips : TIPS).join('\n');
    return '<section class="page"><details class="m-details"><summary><h2>ตั้งคำลับและมุก</h2>' + icon('chev', 'chev') + '</summary>' +
      '<form id="ask-cfg-form" class="m-set" novalidate>' +
      '<label class="field"><span>' + (A.word.set ? 'เปลี่ยนคำลับ (เว้นว่าง = ใช้คำเดิม)' : 'คำลับครอบครัว') + '</span>' +
      '<input class="input" name="word" maxlength="40" autocomplete="off" spellcheck="false" placeholder="เช่น ข้าวเหนียวมะม่วง"></label>' +
      '<p class="hint">ใช้คำที่คนนอกเดาไม่ได้ ไม่ใช่วันเกิด ชื่อเล่น ชื่อสัตว์เลี้ยง หรือคำที่เคยโพสต์ในเฟซบุ๊ก บอกกันต่อหน้าหรือทางโทรศัพท์ ไม่พิมพ์ในกลุ่ม LINE</p>' +
      '<fieldset class="checks"><legend>ใครเห็นคำลับในแอป (ผู้ดูแลเห็นเสมอ)</legend>' + (ppl.length ? ppl.map(function (x) {
        return '<label class="check"><input type="checkbox" name="v" value="' + esc(x.id) + '"' + (sel.indexOf(x.id) >= 0 ? ' checked' : '') + '><span>' + esc(x.name) + '</span></label>';
      }).join('') : '<p class="muted small">ยังไม่มีคนในบ้านที่มีบัญชี</p>') + '</fieldset>' +
      '<label class="field"><span>มุกที่เจอบ่อย (บรรทัดละข้อ ไม่เกิน 8 ข้อ)</span><textarea class="input" name="tips" rows="8" maxlength="1300">' + esc(tips) + '</textarea></label>' +
      '<p class="hint">ทุกคนในบ้านเห็นมุก · ลบหมด = กลับเป็นข้อความตั้งต้น</p>' +
      '<p class="err" role="alert"></p><div class="btn-row"><button class="btn primary" type="submit">บันทึก</button>' +
      (A.word.set ? '<button class="btn quiet danger" type="button" data-act="ask-word-clear">ลบคำลับ</button>' : '') + '</div></form></details></section>';
  }
  async function askGo(btn, kind) {
    return busy(btn, async function () {
      var r = await S.api.askSend(kind ? { kind: kind } : {});
      await askLoad();
      if (location.hash !== '#ask') location.hash = '#ask'; else render();
      toast(!r.to.length ? 'ยังไม่มีใครในบ้านที่มีบัญชี อย่าเพิ่งโอน โทรหาคนในบ้านก่อน'
        : !r.sent ? 'เพิ่งถามไปเมื่อสักครู่ รอคนตอบก่อน' : r.again ? 'เตือนซ้ำแล้ว' : 'ถาม' + names(r.to) + 'แล้ว อย่าเพิ่งโอนนะ', !r.to.length);
    });
  }
  function askNoteSheet(id) {
    var x = S.ask && S.ask.mine;
    if (!x || x.id !== id) return;
    openSheet('เล่าเพิ่ม', '<form id="ask-note-form" novalidate><p class="muted" style="margin-top:8px">เช่น เขาบอกว่าเป็นใคร ให้โอนเท่าไร ไปบัญชีไหน · เห็นแค่' + esc(names(x.to)) + '</p>' +
      '<label class="field"><span>ที่อยากเล่า</span><textarea class="input" name="note" maxlength="200" rows="3" data-voice>' + esc(x.note) + '</textarea></label>' +
      '<p class="err" role="alert"></p><div class="btn-row"><button class="btn primary" type="submit">ส่ง</button></div></form>', function (el) {
      var f = $('#ask-note-form', el);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        quiet(busy(f.querySelector('[type=submit]'), async function () {
          await S.api.askMore(x.id, { note: f.note.value }); closeSheet(); await askLoad(); render(); toast('ส่งแล้ว');
        }));
      });
    });
  }
  // รูปหน้าจอ → JPEG ไม่เกิน ~1 MB (เก็บในฐานข้อมูล ปิดเรื่องแล้วลบพร้อมกัน)
  function askImage(file) {
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var tries = [[1600, 0.75], [1280, 0.65], [1000, 0.6], [800, 0.55]];
        for (var i = 0; i < tries.length; i++) {
          var k = Math.min(1, tries[i][0] / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
          var g = cv.getContext('2d');
          g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
          var d = cv.toDataURL('image/jpeg', tries[i][1]);
          if (d.length <= 1350000) return ok(d);
        }
        bad(new Error('รูปใหญ่เกินไป ลองรูปอื่น'));
      };
      img.onerror = function () { URL.revokeObjectURL(url); bad(new Error('เปิดรูปนี้ไม่ได้ ลองรูปอื่น')); };
      img.src = url;
    });
  }

  /* ในหน้า "ฉัน": ตั้งหน้าตาของตัวเอง + เบอร์โทร */
  function lookSection() {
    var m = me();
    return '<section class="page look" id="look"><div class="page-head"><h2>หน้าตาแอป</h2></div>' +
      '<label class="check"><input type="checkbox" data-look="big"' + (m.big_text ? ' checked' : '') + '><span>ตัวหนังสือใหญ่<br><span class="muted small">ใหญ่ขึ้นทุกหน้า อ่านง่ายขึ้น</span></span></label>' +
      '<label class="check"><input type="checkbox" data-look="simple"' + (m.simple_home ? ' checked' : '') + '><span>หน้าแรกแบบง่าย<br><span class="muted small">เหลือปุ่มใหญ่ไม่กี่ปุ่ม มีปุ่มโทรหาคนในบ้าน</span></span></label>' +
      '<div class="phone-row">' + icon('phone') + '<span>' +
      (m.phone ? '<b class="num">' + phoneText(m.phone) + '</b><br><span class="muted small">คนในบ้านเห็นเบอร์นี้ กดโทรหาคุณได้จากหน้าแรกแบบง่าย</span>'
        : '<b>เบอร์โทรของฉัน</b><br><span class="muted small">ใส่ไว้ คนในบ้านกดโทรหาคุณได้จากหน้าแรกแบบง่าย</span>') + '</span>' +
      '<button class="btn small" data-act="phone-set">' + (m.phone ? 'แก้' : 'ใส่เบอร์') + '</button></div>' +
      (voiceOk() ? '<p class="hint">ช่องบันทึกมีปุ่ม "พูด" แตะแล้วพูดแทนพิมพ์ได้ เสียงถูกส่งไปแปลงเป็นตัวหนังสือที่ Google หรือ Apple (ตามเครื่อง)</p>' : '') +
      '</section>';
  }
  function phoneSheet() {
    var cur = me().phone || '';
    var b = '<form id="phone-form" novalidate>' +
      '<p class="muted" style="margin-top:8px">คนในบ้านที่ใช้แอปเห็นเบอร์นี้ คนที่เปิดหน้าแรกแบบง่าย (เช่น พ่อแม่) จะมีปุ่มใหญ่ "โทรหา" ชื่อคุณ</p>' +
      '<label class="field"><span>เบอร์โทร</span><input class="input num" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="16" placeholder="เช่น 081-234-5678" value="' + esc(cur ? phoneText(cur) : '') + '"></label>' +
      '<p class="err" role="alert"></p><div class="btn-row"><button class="btn primary" type="submit">บันทึก</button>' +
      (cur ? '<button class="btn quiet danger" type="button" data-x="drop">ลบเบอร์</button>' : '') + '</div></form>';
    openSheet('เบอร์โทรของฉัน', b, function (el) {
      var f = $('#phone-form', el), err = f.querySelector('.err');
      function save(v, btn, msg) {
        busy(btn, async function () { await S.api.lookSet({ phone: v }); closeSheet(); await load(); render(); toast(msg); })
          .catch(function (x) { err.textContent = G.FamData.thaiError(x); });
      }
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var d = f.phone.value.replace(/[^0-9]/g, '');
        if (!/^0[0-9]{8,9}$/.test(d)) { err.textContent = 'เบอร์โทรต้องมี 9–10 หลัก ขึ้นต้นด้วย 0'; f.phone.focus(); return; }
        save(d, f.querySelector('[type=submit]'), 'บันทึกเบอร์โทรแล้ว');
      });
      var drop = f.querySelector('[data-x=drop]');
      if (drop) drop.addEventListener('click', function () { save('', drop, 'ลบเบอร์โทรแล้ว'); });
    });
  }

  /* ── พูดแทนพิมพ์ ─────────────────────────────────────────────────────────────
   * ช่องที่มี data-voice ได้ปุ่ม "พูด" (เมื่อเครื่องรองรับ) ใช้ตัวฟังเสียงของเบราว์เซอร์ ภาษาไทย
   * เสียงถูกส่งไปแปลงที่ Google / Apple ตามเครื่อง · เครื่องที่ฟังไทยไม่ได้ จำไว้แล้วไม่โชว์ปุ่มอีก */
  var SR = G.SpeechRecognition || G.webkitSpeechRecognition;
  function voiceOk() {
    if (!SR) return false;
    try { return localStorage.getItem(keyOf('voice-no')) !== '1'; } catch (e) { return true; }
  }
  function addVoice(root) {
    if (!voiceOk()) return;
    Array.prototype.forEach.call(root.querySelectorAll('[data-voice]'), function (inp) {
      if (inp.parentNode.classList.contains('voice-wrap')) return;
      var w = document.createElement('span'), b = document.createElement('button');
      w.className = 'voice-wrap';
      inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
      b.type = 'button'; b.className = 'mic'; b.setAttribute('aria-pressed', 'false');
      b.innerHTML = icon('mic') + '<span>พูด</span>';
      w.appendChild(b);
      b.addEventListener('click', function () { listen(inp, b); });
    });
  }
  function voiceErr(code) {
    if (code === 'language-not-supported') {
      try { localStorage.setItem(keyOf('voice-no'), '1'); } catch (e) { /* ไม่จำก็ไม่เป็นไร */ }
      Array.prototype.forEach.call(document.querySelectorAll('.mic'), function (b) { b.remove(); });
      return 'เครื่องนี้ฟังภาษาไทยไม่ได้ ใช้ปุ่มไมค์บนแป้นพิมพ์แทน';
    }
    return {
      'not-allowed': 'ยังไม่ได้อนุญาตให้ใช้ไมค์ กดอนุญาตที่เบราว์เซอร์ หรือใช้ปุ่มไมค์บนแป้นพิมพ์แทน',
      'service-not-allowed': 'เครื่องนี้ไม่ให้แอปใช้ไมค์ ใช้ปุ่มไมค์บนแป้นพิมพ์แทน',
      'audio-capture': 'หาไมค์ไม่เจอ',
      network: 'ต้องต่อเน็ตก่อนถึงจะฟังได้',
      'no-speech': 'ไม่ได้ยินเสียง แตะ "พูด" แล้วพูดใหม่อีกครั้ง',
    }[code] || 'ฟังไม่สำเร็จ ลองใหม่อีกครั้ง';
  }
  function listen(inp, b) {
    if (S.rec) { S.rec.stop(); return; }
    var r = new SR(), base = inp.value.replace(/\s+$/, ''), max = inp.maxLength > 0 ? inp.maxLength : 300;
    r.lang = 'th-TH'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    function idle() { S.rec = null; b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); b.lastChild.textContent = 'พูด'; }
    r.onresult = function (e) {
      var t = '';
      for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      inp.value = ((base ? base + ' ' : '') + t.trim()).slice(0, max);
    };
    r.onerror = function (e) { if (e.error !== 'aborted') toast(voiceErr(e.error), true); };
    r.onend = function () { idle(); inp.dispatchEvent(new Event('input', { bubbles: true })); };
    try { r.start(); } catch (x) { idle(); toast('ฟังไม่สำเร็จ ลองใหม่อีกครั้ง', true); return; }
    S.rec = r; b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); b.lastChild.textContent = 'หยุด';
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
      return h + '<section class="page empty"><img class="empty-art" src="art/empty-debts.webp" alt="" width="132" height="132" decoding="async"><h2>ยังไม่มีหนี้ในสมุด</h2>' +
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

    var po = payoff(d, c, v), paid = po && po.ok, closedNote = '<p class="note-box">ปิดหนี้ก้อนนี้แล้ว ยังดูได้ แต่จะไม่ขึ้นในหน้าบ้าน</p>';
    h += '<section class="page hero' + (done ? ' done' : '') + (paid ? ' paid' : '') + '">' +
      (paid ? paidHero(d, v, c, po)
        : done ? '<p class="hero-label">คืนครบแล้ว</p><p class="hero-amt num"><small>฿</small>0</p>'
        : '<p class="hero-label">' + esc(v.owes) + '</p><p class="hero-amt num"><small>฿</small>' + money(Math.max(0, c.bal)) + '</p>') +
      '<div class="hero-stats"><span>ยืมทั้งหมด<b class="num">' + money(c.lent) + '</b></span><span>คืนแล้ว<b class="num">' + money(c.back) + '</b></span></div>' +
      (po && !po.ok ? '<p class="note-box">รอ' + esc(v.other.name) + 'ยืนยันอีก ' + po.wait + ' รายการ ยืนยันครบแล้วจะได้ใบปิดหนี้</p>' : '') +
      (paid ? '<div class="btn-row"><button class="btn primary" data-act="paid-img" data-id="' + d.id + '">' + icon('slip') + 'ใบปิดหนี้</button>' +
          (d.closed ? '' : '<button class="btn" data-act="debt-close" data-id="' + d.id + '">' + icon('check') + 'ปิดหนี้</button>') + '</div>' +
          (d.closed ? closedNote : '<button class="btn quiet small paid-more" data-act="entry-new" data-kind="borrow" data-debt="' + d.id + '">' + icon('plus') + 'ยืมเพิ่มในก้อนนี้</button>')
        : d.closed ? closedNote :
        '<div class="btn-row"><button class="btn primary" data-act="entry-new" data-kind="repay" data-debt="' + d.id + '">' + icon('plus') + 'คืนเงิน</button>' +
        '<button class="btn amber" data-act="entry-new" data-kind="borrow" data-debt="' + d.id + '">' + icon('plus') + 'ยืมเพิ่ม</button></div>' +
        payHero(d, v, c)) +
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
    if (c.bal > 0 && !d.closed) h += '<button class="btn wide month-btn" data-act="month-img" data-id="' + d.id + '">' + icon('share') + 'รูปสรุปเดือนนี้ ส่ง LINE</button>';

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
    h += lookSection();
    h += pushSection();
    h += paySection();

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

  /* ── ตำแหน่ง ───────────────────────────────────────────────────────────────
   * แชร์ให้ใครเห็น เจ้าของเลือกเองทีละคน (ผู้ดูแลก็ไม่เห็นเอง) · ส่งตำแหน่งเฉพาะตอนเปิดแอปอยู่
   * (มือถือไม่ยอมให้เว็บแอปส่งตอนปิด) · ขอตำแหน่ง = อีกฝ่ายได้แจ้งเตือน แตะครั้งเดียวส่งกลับ
   * ปิด / หยุดชั่วคราว = ตำแหน่งถูกลบทันที · เก็บแค่จุดล่าสุด ไม่เก็บเส้นทาง */
  var BKK = [13.7563, 100.5018];
  var LEAF = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/';
  var LEAF_SRI = {
    css: 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H',
    js: 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH',
  };

  function locMe() { return (S.loc && S.loc.me) || { sharing: false, viewers: [], places: [], pings: [], loc: null }; }
  function locList() { return (S.loc && S.loc.list) || { people: [], others: [] }; }
  function sharingNow() { var l = locMe(); return !!(l.sharing && !l.paused_until); }
  function keyOf(k) { return (S.demo ? 'fam:demo:' : 'fam:') + k; }
  function geoKey() { return keyOf('geo'); }          // เครื่องนี้ยอมส่งตำแหน่งแล้ว
  function geoOk() { return localStorage.getItem(geoKey()) === '1'; }
  function skipKey() { return keyOf('ping-skip'); }   // คำขอที่กด "ไม่ใช่ตอนนี้"
  function skipMap() { try { return JSON.parse(localStorage.getItem(skipKey()) || '{}') || {}; } catch (e) { return {}; } }
  function pings() {
    var sk = skipMap();
    return (locMe().pings || []).filter(function (p) { return !(sk[p.from] && sk[p.from] >= p.at); });
  }
  function distM(lat1, lng1, lat2, lng2) {
    var r = Math.PI / 180, a = Math.sin((lat2 - lat1) * r / 2), b = Math.sin((lng2 - lng1) * r / 2);
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(a * a + Math.cos(lat1 * r) * Math.cos(lat2 * r) * b * b)));
  }
  function ago(t) {
    var s = (Date.now() - Date.parse(t)) / 1000;
    if (s < 60) return 'เมื่อสักครู่';
    if (s < 3600) return Math.floor(s / 60) + ' นาทีที่แล้ว';
    if (s < 86400) return Math.floor(s / 3600) + ' ชม.ที่แล้ว';
    return dShort(new Date(t).toISOString().slice(0, 10));
  }
  function hm(t) { return t ? new Date(t).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.' : ''; }
  function fmtM(m) { return m >= 1000 ? NF.format(Math.round(m / 100) / 10) + ' กม.' : Math.round(m) + ' ม.'; }
  function gmaps(lat, lng) { return 'https://www.google.com/maps/search/?api=1&query=' + (+lat).toFixed(6) + ',' + (+lng).toFixed(6); }
  function names(ids) { return ids.map(function (id) { return member(id).name; }).join(', '); }
  function atPlace(name) { return /^ที่/.test(name) ? 'อยู่' + name : 'อยู่ที่' + name; }
  function myPlaceAt(lat, lng) {
    var best = null, bd = Infinity;
    (locMe().places || []).forEach(function (p) { var d = distM(p.lat, p.lng, lat, lng); if (d <= p.radius && d < bd) { bd = d; best = p.name; } });
    return best;
  }

  // คำอธิบายสั้น ๆ ของตำแหน่งคนหนึ่ง: หัว (อยู่ที่บ้าน / กำลังเดินทาง) + บรรทัดรอง (อัปเดตเมื่อไร)
  function locText(p) {
    if (!p || p.lat == null) return { head: 'ยังไม่ได้ส่งตำแหน่ง', sub: 'แชร์ไว้แล้ว จะขึ้นเมื่อเปิดแอป', old: true };
    var rec = p.status && p.status_at && Date.now() - Date.parse(p.status_at) < 6 * 3600000 ? p.status : null;
    var head = p.place ? atPlace(p.place) : rec === 'leave' ? 'กำลังเดินทาง' : 'ตำแหน่งล่าสุด';
    var bits = ['อัปเดต ' + ago(p.at)];
    if (rec) bits.push((rec === 'leave' ? 'ออกเดินทาง ' : 'ถึงแล้ว ') + hm(p.status_at));
    if (p.acc > 150) bits.push('คลาดเคลื่อน ~' + fmtM(p.acc));
    return { head: head, sub: bits.join(' · '), old: Date.now() - Date.parse(p.at) > 30 * 60000 };
  }

  function locSummary() {
    if (!S.loc) return 'ดูว่าคนในบ้านอยู่ไหน';
    var l = locMe(), n = (locList().people || []).filter(function (p) { return p.lat != null; }).length;
    return [l.sharing ? (l.paused_until ? 'หยุดแชร์ชั่วคราว' : 'แชร์ให้ ' + (l.viewers || []).length + ' คน') : 'ปิดแชร์อยู่',
      n ? 'เห็นตำแหน่ง ' + n + ' คน' : ''].filter(Boolean).join(' · ');
  }

  function askItem(p) {
    return '<li><div class="what"><b>' + esc(member(p.from).name) + '</b>ขอดูตำแหน่งของคุณ<br><span class="muted small">' + ago(p.at) + '</span></div>' +
      '<button class="btn small primary" data-act="loc-reply" data-id="' + p.from + '">' + icon('locate') + 'ส่งให้</button></li>';
  }

  async function locLoad() {
    var r = await Promise.all([S.api.locMe(), S.api.locList()]);
    S.loc = { me: r[0], list: r[1] };
  }

  function pageLoc() {
    var h = '<div class="page-head"><h1>ตำแหน่ง</h1>' +
      '<button class="btn small quiet" data-act="loc-refresh">' + icon('refresh') + 'โหลดใหม่</button></div>';
    if (!S.loc) {
      return h + '<section class="page empty"><h2>เปิดตำแหน่งไม่ได้</h2><p>ต่อเน็ตไม่ได้ หรือระบบตำแหน่งยังไม่พร้อม</p>' +
        '<button class="btn primary" data-act="loc-refresh">ลองใหม่</button></section>';
    }
    return h + '<div class="map-wrap"><div id="map-slot" class="map map-wait"><p>กำลังโหลดแผนที่…</p></div>' +
      '<button class="btn small map-fit" data-act="loc-fit">' + icon('locate') + 'ดูทุกคน</button></div>' +
      '<div id="loc-body">' + locBody() + '</div>';
  }

  function locBody() {
    var l = locMe(), li = locList(), h = '', ps = pings();
    if (ps.length) {
      h += '<section class="page asks"><ul class="todo">' + ps.map(function (p) {
        return askItem(p).replace('</li>', '<button class="btn small quiet" data-act="loc-skip" data-id="' + p.from + '">ไม่ใช่ตอนนี้</button></li>');
      }).join('') + '</ul></section>';
    }

    // ของฉัน
    h += '<section class="page mine"><div class="page-head"><h2>ตำแหน่งของฉัน</h2>' +
      (l.sharing ? '<button class="btn small quiet" data-act="loc-settings">ตั้งค่า</button>' : '') + '</div>';
    if (!l.sharing) {
      h += '<p class="muted">ปิดอยู่ ไม่มีใครเห็นตำแหน่งของคุณ</p>' +
        '<button class="btn primary wide" style="margin-top:14px" data-act="loc-settings">' + icon('pin') + 'เปิดแชร์ตำแหน่ง</button>';
    } else if (l.paused_until) {
      h += '<p class="state paused">' + icon('pause') + 'หยุดแชร์ชั่วคราวถึง ' + hm(l.paused_until) + '</p>' +
        '<p class="muted small">ระหว่างนี้ไม่มีใครเห็นตำแหน่งของคุณ ครบเวลาแล้วกลับมาแชร์เอง</p>' +
        '<button class="btn primary wide" style="margin-top:14px" data-act="loc-resume">แชร์ต่อเลย</button>';
    } else {
      var vs = l.viewers || [], seen = vs.filter(function (v) { return v.seen_at; }).sort(function (a, b) { return a.seen_at < b.seen_at ? 1 : -1; })[0];
      h += '<p class="state on"><span class="live" aria-hidden="true"></span>' +
        (vs.length ? 'แชร์อยู่ ' + esc(names(vs.map(function (v) { return v.id; }))) + ' เห็นได้' : 'เปิดแชร์อยู่ แต่ยังไม่ได้เลือกใคร') + '</p>' +
        (seen ? '<p class="muted small">' + esc(member(seen.id).name) + 'เปิดดูล่าสุด ' + ago(seen.seen_at) + '</p>' : '');
      var dev, my = l.loc;
      if (!navigator.geolocation) dev = 'มือถือเครื่องนี้หาตำแหน่งไม่ได้';
      else if (S.geo.err) dev = esc(S.geo.err) + '<br><button class="btn small" data-act="loc-send">ลองอีกครั้ง</button>';
      else if (!geoOk()) dev = 'เครื่องนี้ยังไม่ได้ส่งตำแหน่ง<br><button class="btn small primary" data-act="loc-send">' + icon('locate') + 'ส่งจากเครื่องนี้</button>';
      else dev = 'ส่งเองขณะเปิดแอป' + (my ? ' · ล่าสุด ' + ago(my.at) + (my.place ? ' (' + esc(atPlace(my.place)) + ')' : '') : '');
      h += '<p class="dev small">' + dev + '</p>' +
        '<div class="btn-row"><button class="btn" data-act="loc-status" data-st="leave">' + icon('go') + 'ออกเดินทาง</button>' +
        '<button class="btn" data-act="loc-status" data-st="arrive">' + icon('flag') + 'ถึงแล้ว</button></div>' +
        (vs.length ? '<p class="hint">กดแล้ว ' + esc(names(vs.map(function (v) { return v.id; }))) + ' ได้แจ้งเตือน</p>' : '') +
        '<div class="btn-row slim"><button class="btn small quiet" data-act="loc-send">' + icon('locate') + 'ส่งตอนนี้</button>' +
        '<button class="btn small quiet" data-act="loc-pause">' + icon('pause') + 'หยุดชั่วคราว</button></div>';
    }
    h += '</section>';

    // คนในบ้าน
    var people = li.people || [], others = li.others || [];
    h += '<section class="page"><div class="page-head"><h2>คนในบ้าน</h2></div>';
    if (!people.length && !others.length) {
      h += '<p class="muted">ยังไม่มีคนในบ้านที่ใช้แอป ' + (me().role === 'admin' ? 'ส่งรหัสเชิญให้ที่หน้า "ฉัน"' : 'ให้ผู้ดูแลส่งรหัสเชิญให้') + '</p>';
    }
    if (people.length) h += '<ul class="people locs">' + people.map(personRow).join('') + '</ul>';
    if (others.length) {
      h += '<p class="sub-head">' + (people.length ? 'ยังไม่ได้แชร์ให้คุณเห็น' : 'ยังไม่มีใครแชร์ตำแหน่งให้คุณ') + '</p><ul class="people locs">' +
        others.map(function (id) {
          var m = member(id);
          return '<li><span class="ava old">' + esc(initial(m.name)) + '</span><span class="who"><b>' + esc(m.name) + '</b></span>' +
            '<button class="btn small" data-act="loc-ping" data-id="' + id + '">' + icon('ask') + 'ขอตำแหน่ง</button></li>';
        }).join('') + '</ul>';
    }
    h += '</section>';

    // ที่ประจำ
    var places = l.places || [];
    h += '<section class="page"><div class="page-head"><h2>ที่ประจำของฉัน</h2>' +
      '<button class="btn small" data-act="place-new">' + icon('plus') + 'เพิ่มที่</button></div>' +
      (places.length ? '<ul class="people">' + places.map(function (p) {
        return '<li><span class="ava place">' + icon('pin') + '</span><span class="who"><b>' + esc(p.name) + '</b><br>' +
          '<span class="muted small">รัศมี ' + fmtM(p.radius) + '</span></span>' +
          '<button class="btn small quiet" data-act="place-edit" data-id="' + p.id + '">แก้</button></li>';
      }).join('') + '</ul>'
        : '<p class="muted">ตั้งชื่อที่ไว้ เช่น บ้าน ที่ทำงาน คนที่เห็นตำแหน่งของคุณจะเห็นว่า "อยู่บ้าน" ไม่ต้องดูแผนที่</p>') +
      '</section>';

    h += '<details class="page howto"><summary>อยากให้เห็นตลอด แม้ปิดแอป</summary>' +
      '<p class="muted">มือถือไม่ยอมให้เว็บแอปส่งตำแหน่งตอนปิดอยู่ ถ้าอยากให้แม่เห็นตลอด ใช้ Google Maps คู่กันได้ ฟรี</p>' +
      '<ol class="steps"><li>เปิดแอป Google Maps แตะรูปโปรไฟล์มุมขวาบน</li><li>เลือก "แชร์ตำแหน่ง" แล้วแตะ "แชร์ตำแหน่งใหม่"</li>' +
      '<li>เลือก "จนกว่าคุณจะปิด" แล้วเลือกคนในบ้าน (เขาต้องมีบัญชี Google)</li></ol>' +
      '<p class="muted small">ปิดได้ที่หน้าเดียวกัน · ถ้าทุกคนใช้ iPhone ใช้แอป "ค้นหาของฉัน" (Find My) แทนได้</p></details>';
    return h;
  }

  function personRow(p) {
    var m = member(p.id), t = locText(p), has = p.lat != null;
    return '<li><button class="ava-btn" type="button" data-act="loc-focus" data-id="' + p.id + '"' + (has ? '' : ' disabled') +
      ' aria-label="ดู' + esc(m.name) + 'บนแผนที่"><span class="ava' + (t.old ? ' old' : '') + '">' + esc(initial(m.name)) + '</span></button>' +
      '<span class="who"><b>' + esc(m.name) + '</b> <span class="where' + (t.old ? ' old' : '') + '">' + esc(t.head) + '</span><br>' +
      '<span class="muted small">' + esc(t.sub) + '</span></span>' +
      '<span class="row-acts"><button class="btn small" data-act="loc-ping" data-id="' + p.id + '">' + icon('ask') + 'ขอตำแหน่ง</button>' +
      (has ? '<a class="btn small quiet" href="' + gmaps(p.lat, p.lng) + '" target="_blank" rel="noopener" aria-label="เปิดตำแหน่งของ' + esc(m.name) + 'ใน Google Maps">Google Maps</a>' : '') +
      '</span></li>';
  }

  /* แชร์ตำแหน่ง: เลือกคนที่เห็น — opt.add = ติ๊กคนที่ขอไว้ให้ · opt.reply = ส่งตอบคำขอทันที */
  function locShareSheet(opt) {
    opt = opt || {};
    var l = locMe(), mine = me().id, on = {};
    var cand = members().filter(function (m) { return m.id !== mine && m.active && m.linked; });
    (l.viewers || []).forEach(function (v) { on[v.id] = 1; });
    if (opt.add) on[opt.add] = 1;
    var body = '<form id="share-form">' +
      (opt.add ? '<p class="note-box">' + esc(member(opt.add).name) + 'ขอดูตำแหน่งของคุณ ติ๊กชื่อไว้ให้แล้ว</p>'
        : '<p class="muted" style="margin-top:6px">เลือกคนที่เห็นตำแหน่งของคุณได้</p>') +
      (cand.length ? '<div class="checks">' + cand.map(function (m) {
        return '<label class="check"><input type="checkbox" name="v" value="' + m.id + '"' + (on[m.id] ? ' checked' : '') + '>' +
          '<span class="ava sm" aria-hidden="true">' + esc(initial(m.name)) + '</span>' + esc(m.name) + '</label>';
      }).join('') + '</div>' : '<p class="note-box">ยังไม่มีคนในบ้านที่ใช้แอป ให้ผู้ดูแลส่งรหัสเชิญก่อน</p>') +
      '<ul class="facts"><li>ส่งตำแหน่งเฉพาะตอนเปิดแอป หรือตอนคุณกดส่ง</li>' +
      '<li>เก็บแค่จุดล่าสุด ไม่เก็บเส้นทาง เก่าเกิน 24 ชม. ลบเอง</li>' +
      '<li>ปิดเมื่อไรก็ได้ ตำแหน่งถูกลบทันที ผู้ดูแลก็เปิดแทนคุณไม่ได้</li></ul>' +
      '<p class="err" role="alert"></p>' +
      (cand.length ? '<button class="btn primary wide" type="submit" style="margin-top:18px">' +
        (opt.reply ? 'แชร์และส่งตำแหน่งให้' : l.sharing ? 'บันทึก' : 'เปิดแชร์ตำแหน่ง') + '</button>' : '') +
      (l.sharing && !opt.reply ? '<button class="btn danger wide" type="button" style="margin-top:10px" data-act="loc-off">ปิดแชร์ตำแหน่ง</button>' : '') +
      '</form>';
    openSheet(l.sharing && !opt.reply ? 'ตั้งค่าการแชร์ตำแหน่ง' : 'แชร์ตำแหน่ง', body, function (el) {
      var f = $('#share-form', el);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var vs = Array.prototype.map.call(f.querySelectorAll('[name=v]:checked'), function (x) { return x.value; });
        var err = f.querySelector('.err');
        if (!vs.length) { err.textContent = 'เลือกอย่างน้อย 1 คน'; return; }
        busy(f.querySelector('[type=submit]'), async function () {
          var was = sharingNow(), p = l.sharing ? { viewers: vs } : { sharing: true, viewers: vs };
          if (opt.reply && l.paused_until) p.pause_minutes = 0;
          await S.api.locShare(p);
          await locLoad(); closeSheet();
          if (!was || opt.reply) {
            try { await sendNow(opt.reply ? { reply: true } : {}); }
            catch (x) { await locLoad(); render(); return toast('เปิดแชร์แล้ว แต่ยังส่งตำแหน่งไม่ได้: ' + G.FamData.thaiError(x), true); }
            await locLoad(); render();
            return toast(opt.reply ? 'ส่งตำแหน่งให้' + member(opt.add).name + 'แล้ว' : 'เปิดแชร์ตำแหน่งแล้ว');
          }
          render(); toast('บันทึกแล้ว');
        }).catch(function (x) { err.textContent = G.FamData.thaiError(x); });
      });
    });
  }

  function pauseSheet() {
    openSheet('หยุดแชร์ชั่วคราว', '<p class="muted" style="margin-top:6px">ระหว่างนี้ไม่มีใครเห็นตำแหน่ง ตำแหน่งล่าสุดถูกลบทันที ครบเวลาแล้วกลับมาแชร์เอง</p>' +
      '<div class="btn-row">' + [[30, '30 นาที'], [60, '1 ชั่วโมง'], [180, '3 ชั่วโมง'], [480, '8 ชั่วโมง']].map(function (x) {
        return '<button type="button" class="btn" data-act="loc-pause-go" data-min="' + x[0] + '">' + x[1] + '</button>';
      }).join('') + '</div>');
  }

  /* ที่ประจำ: ชื่อ + รัศมี + จุด (ที่ฉันอยู่ตอนนี้ / กลางแผนที่ / ที่เดิม) */
  function placeSheet(id) {
    var p = id ? (locMe().places || []).find(function (x) { return x.id === id; }) : null, r0 = p ? p.radius : 200;
    var radii = [100, 200, 300, 500, 1000];
    if (radii.indexOf(r0) < 0) radii.push(r0);
    var body = '<form id="place-form">' +
      '<label class="field"><span>ชื่อที่</span><input class="input" name="pname" maxlength="30" required autocomplete="off" value="' + esc(p ? p.name : '') + '" placeholder="เช่น บ้าน ที่ทำงาน โรงเรียน"></label>' +
      '<label class="field"><span>ถือว่าอยู่ที่นี่ ถ้าอยู่ไม่เกิน</span><select class="input" name="radius">' + radii.sort(function (a, b) { return a - b; }).map(function (r) {
        return '<option value="' + r + '"' + (r === r0 ? ' selected' : '') + '>' + fmtM(r) + '</option>';
      }).join('') + '</select></label>' +
      '<div class="field"><span>จุดบนแผนที่</span><div class="seg col">' +
      (p ? '<label><input type="radio" name="where" value="keep" checked><span>ที่เดิม</span></label>' : '') +
      '<label><input type="radio" name="where" value="here"' + (p ? '' : ' checked') + '><span>ที่ฉันอยู่ตอนนี้</span></label>' +
      (S.map ? '<label><input type="radio" name="where" value="map"><span>กลางแผนที่ตอนนี้ (เลื่อนแผนที่ไว้ก่อน)</span></label>' : '') +
      '</div></div><p class="err" role="alert"></p>' +
      '<div class="btn-row"><button class="btn primary" type="submit">บันทึก</button>' +
      (p ? '<button class="btn danger" type="button" data-act="place-delete" data-id="' + p.id + '">ลบที่นี้</button>' : '') + '</div></form>';
    openSheet(p ? 'แก้ที่ประจำ' : 'เพิ่มที่ประจำ', body, function (el) {
      var f = $('#place-form', el);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var err = f.querySelector('.err'), where = f.elements.namedItem('where').value;
        var q = { id: p ? p.id : null, name: f.elements.namedItem('pname').value, radius: +f.elements.namedItem('radius').value };
        if (!q.name.trim()) { err.textContent = 'ตั้งชื่อที่ก่อน เช่น บ้าน'; return; }
        busy(f.querySelector('[type=submit]'), async function () {
          if (where === 'here') { var c = await getPos(); q.lat = c.latitude; q.lng = c.longitude; }
          else if (where === 'map' && S.map) { var ce = S.map.getCenter(); q.lat = ce.lat; q.lng = ce.lng; }
          await S.api.placeSave(q); await locLoad(); closeSheet(); render(); toast('บันทึกที่ประจำแล้ว');
        }).catch(function (x) { err.textContent = G.FamData.thaiError(x); });
      });
    });
  }

  /* ── หาตำแหน่งของเครื่องนี้ แล้วส่ง ─────────────────────────────────────────── */
  function geoErr(e) {
    if (e && e.code === 1) return 'ยังไม่ได้อนุญาตให้แอปรู้ตำแหน่ง — เปิดในการตั้งค่าของเบราว์เซอร์ / มือถือ';
    if (e && e.code === 3) return 'หาตำแหน่งนานเกินไป ลองออกที่โล่ง หรือเปิด GPS';
    return 'หาตำแหน่งไม่ได้ — เปิด GPS แล้วลองใหม่';
  }
  function getPos() {
    return new Promise(function (ok, no) {
      if (!navigator.geolocation) return no(new Error('มือถือเครื่องนี้หาตำแหน่งไม่ได้'));
      navigator.geolocation.getCurrentPosition(function (p) { ok(p.coords); },
        function (e) { S.geo.err = geoErr(e); no(new Error(geoErr(e))); },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 });
    });
  }
  async function sendNow(extra) {
    var c = await getPos();
    S.geo.last = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, t: Date.now() };
    S.geo.err = null;
    localStorage.setItem(geoKey(), '1');
    var r = await sendPos(extra);
    geoSync();
    return r;
  }
  async function sendPos(extra) {
    var g = S.geo.last;
    var r = await S.api.locUpdate(Object.assign({ lat: +g.lat.toFixed(6), lng: +g.lng.toFixed(6), acc: Math.round(g.acc || 0) }, extra || {}));
    if (r && r.saved !== false) {
      S.geo.sent = { lat: g.lat, lng: g.lng, t: Date.now() };
      if (S.loc && S.loc.me) {
        var prev = S.loc.me.loc || {};
        S.loc.me.loc = { lat: g.lat, lng: g.lng, acc: g.acc, at: new Date().toISOString(), place: myPlaceAt(g.lat, g.lng),
          status: (extra && extra.status) || prev.status || null, status_at: extra && extra.status ? new Date().toISOString() : prev.status_at || null };
      }
    }
    return r;
  }
  // ส่งเองขณะเปิดแอป: ขยับเกิน 75 ม. (ห่างกันอย่างน้อย 15 วิ) หรือทุก 2 นาที
  function onPos(p) {
    var c = p.coords, now = Date.now(), s = S.geo.sent;
    S.geo.last = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, t: now };
    if (S.geo.err) { S.geo.err = null; paintLocLive(); }
    if (s && (now - s.t < 15000 || (distM(s.lat, s.lng, c.latitude, c.longitude) < 75 && now - s.t < 120000))) return;
    if (S.geo.sending) return;
    S.geo.sending = true;
    sendPos({}).then(function () { if (route().page === 'loc') paintLocLive(); })
      .catch(function () { quiet(locLoad().then(function () { geoSync(); paintLocLive(); })); })
      .finally(function () { S.geo.sending = false; });
  }
  function onPosErr(e) {
    S.geo.err = geoErr(e);
    if (e && e.code === 1) { localStorage.removeItem(geoKey()); geoSync(); }
    paintLocLive();
  }
  function geoSync() {
    var want = !!(S.sess && S.lock && S.lock.unlocked() && !S.pin && sharingNow() && geoOk() &&
      document.visibilityState === 'visible' && navigator.geolocation);
    if (want && S.geo.watch == null) {
      S.geo.watch = navigator.geolocation.watchPosition(onPos, onPosErr, { enableHighAccuracy: true, maximumAge: 15000, timeout: 60000 });
    } else if (!want && S.geo.watch != null) {
      navigator.geolocation.clearWatch(S.geo.watch);
      S.geo.watch = null;
    }
  }
  // หน้าตำแหน่งเปิดอยู่ → ดึงตำแหน่งคนอื่นใหม่ทุก 15 วินาที (ไม่วาดแผนที่ใหม่ทั้งหน้า)
  function pollSync() {
    var want = !!(S.sess && !S.pin && route().page === 'loc' && document.visibilityState === 'visible');
    if (want && !S.poll) S.poll = setInterval(function () { quiet(locLoad().then(paintLocLive)); }, 15000);
    else if (!want && S.poll) { clearInterval(S.poll); S.poll = null; }
    // ขอความช่วยเหลือ: มีเรื่องเปิดอยู่ = ดูทุก 15 วินาที · ปกติ = ทุก 1 นาที (แจ้งเตือนในเครื่องเป็นทางหลัก)
    var live = !!(S.help && (S.help.mine || S.help.calls.length)) || !!(S.ask && (S.ask.mine || S.ask.calls.length));
    var every = S.sess && !S.pin && S.info && S.info.me && document.visibilityState === 'visible' ? (live ? 15000 : 60000) : 0;
    if (S.hpoll && S.hpollMs !== every) { clearInterval(S.hpoll); S.hpoll = null; }
    if (every && !S.hpoll) { S.hpollMs = every; S.hpoll = setInterval(helpTick, every); }
  }
  function helpTick() {   // ขอความช่วยเหลือ + ถามก่อนโอน
    var was = JSON.stringify([S.help, S.ask]);
    quiet(Promise.all([helpLoad(), askLoad()]).then(function () {
      if (JSON.stringify([S.help, S.ask]) === was || sheet.open) return pollSync();
      var a = document.activeElement;
      if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return pollSync();   // กำลังพิมพ์อยู่ ไม่วาดทับ
      render();
    }));
  }
  function paintLocLive() {
    var b = $('#loc-body');
    if (!b || route().page !== 'loc' || sheet.open) return;
    b.innerHTML = locBody();
    drawMarkers(false);
  }

  /* ── แผนที่ (Leaflet + OpenStreetMap) ─────────────────────────────────────── */
  function loadLeaflet() {
    if (G.L && G.L.map) return Promise.resolve(G.L);
    if (loadLeaflet.p) return loadLeaflet.p;
    function tag(name, attrs) {
      return new Promise(function (ok, no) {
        var t = document.createElement(name);
        Object.keys(attrs).forEach(function (k) { t[k] = attrs[k]; });
        t.onload = ok; t.onerror = function () { no(new Error('โหลดแผนที่ไม่ได้')); };
        document.head.appendChild(t);
      });
    }
    loadLeaflet.p = Promise.all([
      tag('link', { rel: 'stylesheet', href: LEAF + 'leaflet.css', integrity: LEAF_SRI.css, crossOrigin: 'anonymous' }),
      tag('script', { src: LEAF + 'leaflet.js', integrity: LEAF_SRI.js, crossOrigin: 'anonymous' }),
    ]).then(function () { return G.L; }, function (e) { loadLeaflet.p = null; throw e; });
    return loadLeaflet.p;
  }
  function mountMap() {
    var slot = $('#map-slot');
    if (!slot) return;
    if (S.map && S.mapEl) { slot.replaceWith(S.mapEl); S.map.invalidateSize(); drawMarkers(false); return; }
    loadLeaflet().then(function (Lf) {
      var slot2 = $('#map-slot');
      if (!slot2 || S.map) return mountMap();
      var el = document.createElement('div');
      el.className = 'map';
      el.setAttribute('role', 'region');
      el.setAttribute('aria-label', 'แผนที่ตำแหน่งคนในบ้าน');
      slot2.replaceWith(el);
      S.mapEl = el;
      S.map = Lf.map(el, { zoomControl: false, scrollWheelZoom: false }).setView(BKK, 11);
      Lf.control.zoom({ position: 'bottomright', zoomInTitle: 'ขยาย', zoomOutTitle: 'ย่อ' }).addTo(S.map);
      Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(S.map);
      S.mapLayer = Lf.layerGroup().addTo(S.map);
      drawMarkers(true);
    }).catch(function () {
      var s2 = $('#map-slot');
      if (s2) s2.innerHTML = '<p>โหลดแผนที่ไม่ได้ ยังดูรายชื่อด้านล่าง และเปิดใน Google Maps ได้</p>';
    });
  }
  function mk(letter, label, cls) {
    return G.L.divIcon({ className: 'mk' + (cls ? ' ' + cls : ''), html: '<b>' + esc(letter) + '</b><i>' + esc(label) + '</i>', iconSize: [40, 48], iconAnchor: [20, 48] });
  }
  function myPos() {
    if (!sharingNow()) return null;
    var g = S.geo.last, l = locMe().loc;
    if (g && (!l || g.t >= Date.parse(l.at))) return g;
    return l && l.lat != null ? l : null;
  }
  function drawMarkers(fit) {
    if (!S.map || !G.L || !S.mapLayer) return;
    var Lf = G.L, pts = [];
    S.mapLayer.clearLayers();
    (locMe().places || []).forEach(function (p) {
      Lf.circle([p.lat, p.lng], { radius: p.radius, color: '#0B5E4F', weight: 1.5, dashArray: '4 6', fillColor: '#0B5E4F', fillOpacity: 0.06, interactive: false }).addTo(S.mapLayer);
    });
    (locList().people || []).forEach(function (p) {
      if (p.lat == null) return;
      var m = member(p.id), t = locText(p);
      Lf.marker([p.lat, p.lng], { icon: mk(initial(m.name), m.name, t.old ? 'old' : ''), title: m.name + ' — ' + t.head, keyboard: false }).addTo(S.mapLayer);
      pts.push([p.lat, p.lng]);
    });
    var my = myPos();
    if (my) {
      Lf.marker([my.lat, my.lng], { icon: mk(initial(me().name), 'ฉัน', 'me'), title: 'ตำแหน่งของฉัน', keyboard: false, zIndexOffset: 500 }).addTo(S.mapLayer);
      pts.push([my.lat, my.lng]);
    }
    if (!fit) return;
    if (pts.length > 1) S.map.fitBounds(pts, { padding: [56, 56], maxZoom: 15 });
    else if (pts.length) S.map.setView(pts[0], 15);
  }

  /* ── แจ้งเตือน (Web Push) ────────────────────────────────────────────────────
   * เครื่องสมัครรับเอง ข้อความเข้ารหัสจากตัวส่งถึงเครื่องโดยตรง · บน iPhone ต้องติดตั้งเป็นแอปก่อน (iOS 16.4+) */
  function pushSupport() {
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    var standalone = G.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (S.demo) return 'ok';
    if (!('serviceWorker' in navigator) || !('PushManager' in G) || !('Notification' in G)) return ios && !standalone ? 'ios-install' : 'none';
    if (Notification.permission === 'denied') return 'denied';
    return 'ok';
  }
  function swStart() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    quiet(navigator.serviceWorker.register('./sw.js'));
    navigator.serviceWorker.addEventListener('message', function (e) {
      var to = e.data && e.data.open;
      if (!to) return;
      var h = '';
      try { h = new URL(to).hash; } catch (x) { return; }
      if (h && location.hash !== h) location.hash = h;
      else if (S.sess && !S.pin) reload();
    });
  }
  function swReady() {
    return navigator.serviceWorker.register('./sw.js').then(function () {
      return Promise.race([navigator.serviceWorker.ready, new Promise(function (ok, no) {
        setTimeout(function () { no(new Error('เปิดตัวรับแจ้งเตือนไม่สำเร็จ ลองโหลดหน้าใหม่')); }, 10000);
      })]);
    });
  }
  function unb64(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); });
  }
  function b64(buf) {
    var a = new Uint8Array(buf), s = '';
    for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function deviceLabel() {
    var ua = navigator.userAgent;
    return /iphone/i.test(ua) ? 'iPhone' : /ipad/i.test(ua) ? 'iPad' : /android/i.test(ua) ? 'Android' : 'คอมพิวเตอร์';
  }
  async function pushDevice() { // เครื่องนี้รับแจ้งเตือนอยู่ไหม (คืน PushSubscription / true / null)
    if (S.demo) return localStorage.getItem(keyOf('push')) === '1';
    if (pushSupport() !== 'ok') return null;
    var reg = await navigator.serviceWorker.getRegistration();
    return reg ? reg.pushManager.getSubscription() : null;
  }
  function pushRemember(sub) {
    var j = sub.toJSON();
    return S.api.pushSave({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, label: deviceLabel() });
  }
  async function pushOn() {
    if (S.demo) { await S.api.pushSave({}); localStorage.setItem(keyOf('push'), '1'); return; }
    var sup = pushSupport();
    if (sup !== 'ok') throw new Error(sup === 'denied' ? 'เครื่องนี้ปิดแจ้งเตือนของแอปไว้ — เปิดในการตั้งค่าเบราว์เซอร์ก่อน' : 'เครื่องนี้รับแจ้งเตือนไม่ได้');
    var key = await S.api.pushKey();
    if (!key) throw new Error('ระบบส่งแจ้งเตือนยังตั้งค่าไม่เสร็จ ลองใหม่ภายหลัง');
    var perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error(perm === 'denied' ? 'ถูกปิดแจ้งเตือนไว้ — เปิดในการตั้งค่าเบราว์เซอร์ก่อน' : 'ยังไม่ได้กดอนุญาตแจ้งเตือน');
    var reg = await swReady();
    var sub = await reg.pushManager.getSubscription();
    if (sub && sub.options && sub.options.applicationServerKey && b64(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(key) });
    await pushRemember(sub);
    S.pushSynced = true;
  }
  async function pushForget() { // ปิดในเครื่องนี้ (และตอนออกจากระบบ) — ไม่ค้างส่งหาเครื่องที่คนอื่นจะมาใช้
    try {
      if (S.demo) { localStorage.removeItem(keyOf('push')); if (S.sess) await S.api.pushDelete(''); return; }
      var sub = await pushDevice();
      if (!sub || !sub.endpoint) return;
      var ep = sub.endpoint;
      await sub.unsubscribe();
      if (S.sess) await Promise.race([S.api.pushDelete(ep), new Promise(function (ok) { setTimeout(ok, 3000); })]);
    } catch (e) { /* ไม่มีเน็ตก็ปิดในเครื่องได้ */ }
  }
  function pushSection() {
    var sup = pushSupport(), st = S.push || {}, h = '<section class="page" id="notify"><div class="page-head"><h2>แจ้งเตือน</h2></div>';
    if (sup === 'ios-install') h += '<p class="muted">บน iPhone / iPad ต้องติดตั้งแอปลงหน้าจอโฮมก่อน (iOS 16.4 ขึ้นไป) แล้วเปิดจากไอคอน "บ้านเรา" จึงเปิดแจ้งเตือนได้ ดูวิธีติดตั้งด้านล่าง</p>';
    else if (sup === 'none') h += '<p class="muted">เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้ ลองเปิดใน Chrome</p>';
    else if (sup === 'denied') h += '<p class="muted">เครื่องนี้ปิดแจ้งเตือนของแอปไว้ เปิดได้ที่การตั้งค่าเบราว์เซอร์ (แตะไอคอนข้างที่อยู่เว็บ → การแจ้งเตือน → อนุญาต) แล้วกลับมาหน้านี้</p>';
    else if (S.pushDev) {
      h += '<p class="state on"><span class="live" aria-hidden="true"></span>เครื่องนี้รับแจ้งเตือนอยู่</p>' +
        '<div class="btn-row slim"><button class="btn small" data-act="push-test">' + icon('bell') + 'ลองส่งหาตัวเอง</button>' +
        '<button class="btn small quiet" data-act="push-off">ปิดในเครื่องนี้</button></div>';
    } else {
      h += '<p class="muted">เด้งบอกบนมือถือเมื่อมีรายการรอคุณยืนยัน ถึงวันผ่อน หรือมีคนขอตำแหน่ง แม้ไม่ได้เปิดแอป</p>' +
        '<button class="btn primary wide" style="margin-top:14px" data-act="push-on">' + icon('bell') + 'เปิดแจ้งเตือนในเครื่องนี้</button>' +
        (S.push && S.push.ready === false && !S.demo ? '<p class="hint">ระบบส่งแจ้งเตือนยังตั้งค่าไม่เสร็จ</p>' : '');
    }
    h += '<div class="prefs"><p class="sub-head" style="border:0;padding:0;margin-top:14px">เรื่องที่อยากให้บอก</p>' +
      '<label class="check"><input type="checkbox" data-pref="debt"' + (st.debt !== false ? ' checked' : '') + '><span>สมุดหนี้<br><span class="muted small">รายการรอยืนยัน ถึงวันผ่อน</span></span></label>' +
      '<label class="check"><input type="checkbox" data-pref="loc"' + (st.loc !== false ? ' checked' : '') + '><span>ตำแหน่ง<br><span class="muted small">มีคนขอตำแหน่ง ออกเดินทาง ถึงแล้ว</span></span></label></div>' +
      '<p class="hint">ข้อความแจ้งเตือนไม่บอกยอดเงินหรือที่อยู่ คนที่เห็นหน้าจอมือถือคุณจะไม่รู้รายละเอียด</p></section>';
    return h;
  }

  /* ── พร้อมเพย์ ───────────────────────────────────────────────────────────────
   * คนให้ยืมใส่เลขของตัวเองในหน้า "ฉัน" → คนที่ยังค้างเขากด "สแกนจ่าย" ได้ QR ตามยอดผ่อน
   * QR สร้างในเครื่อง (pay.js + vendor/qrcode.js) · เลขเห็นแค่เจ้าของกับคนที่ยังค้างเจ้าของ
   * จ่ายจากมือถือเครื่องเดียวกัน: บันทึกรูป QR → แอปธนาคารสแกนจากอัลบั้ม → กลับมาจดคืนเงิน + สลิป */
  var PP = G.FamPay;
  var NF2 = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function payMe() { return (S.pay && S.pay.me) || null; }
  function payOf(memberId) { return (S.pay && S.pay.lenders && S.pay.lenders[memberId]) || null; }
  function paySuggest(d) { var c = calc(d), p = plan(d, c); return round2(p && p.need > 0 ? p.need : Math.max(0, c.bal)); }

  function loadQR() {
    if (G.qrcode) return Promise.resolve(G.qrcode);
    if (loadQR.p) return loadQR.p;
    loadQR.p = new Promise(function (ok, no) {
      var t = document.createElement('script');
      t.src = 'vendor/qrcode.js';
      t.onload = function () { G.qrcode ? ok(G.qrcode) : no(new Error('สร้าง QR ไม่ได้')); };
      t.onerror = function () { loadQR.p = null; t.remove(); no(new Error('โหลดตัวสร้าง QR ไม่ได้ ลองใหม่อีกครั้ง')); };
      document.head.appendChild(t);
    });
    return loadQR.p;
  }
  function qrMatrix(text) { var q = G.qrcode(0, 'M'); q.addData(text); q.make(); return q; }
  // วาด QR ลง canvas — ขอบขาว 4 ช่องตามมาตรฐาน · ช่องละเท่ากันทุกช่อง (สแกนง่าย)
  function paintQR(g, q, x, y, k) {
    var n = q.getModuleCount();
    g.fillStyle = '#fff'; g.fillRect(x, y, k * (n + 8), k * (n + 8));
    g.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect(x + (c + 4) * k, y + (r + 4) * k, k, k);
  }
  function drawQR(cv, text, px) {
    var q = qrMatrix(text), all = q.getModuleCount() + 8, dpr = Math.min(3, G.devicePixelRatio || 1);
    var k = Math.max(2, Math.floor(px * dpr / all));
    cv.width = cv.height = k * all;
    cv.style.width = cv.style.height = Math.round(k * all / dpr) + 'px';
    paintQR(cv.getContext('2d'), q, 0, 0, k);
  }

  // รูปสำหรับบันทึกลงอัลบั้ม: ชื่อคนรับ + QR + ยอด (ตัวหนังสือวาดเองด้วย canvas)
  async function qrImage(text, o) {
    try { await Promise.all([document.fonts.load('600 48px Pridi'), document.fonts.load('500 26px "IBM Plex Sans Thai Looped"')]); } catch (e) { /* ใช้ฟอนต์เครื่องแทน */ }
    var q = qrMatrix(text), all = q.getModuleCount() + 8, k = Math.floor(520 / all), side = k * all;
    var W = 720, cy = 186, H = cy + 30 + side + 70 + 92 + 52 + 50, cv = document.createElement('canvas'), g = cv.getContext('2d');
    var sans = '"IBM Plex Sans Thai Looped", sans-serif', serif = 'Pridi, serif';
    cv.width = W; cv.height = H;
    g.fillStyle = '#0B5E4F'; g.fillRect(0, 0, W, H);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '500 26px ' + sans; g.fillText('บ้านเรา · คืนเงิน', W / 2, 74);
    g.fillStyle = '#fff'; g.font = '600 48px ' + serif; g.fillText('จ่ายให้ ' + o.to, W / 2, 140);
    var cx = 50, cw = W - 100, ch = H - cy - 50;
    g.fillStyle = '#fff';
    if (g.roundRect) { g.beginPath(); g.roundRect(cx, cy, cw, ch, 28); g.fill(); } else g.fillRect(cx, cy, cw, ch);
    paintQR(g, q, (W - side) / 2, cy + 30, k);
    var y = cy + 30 + side + 70;
    g.fillStyle = '#1C2B28'; g.font = '600 56px ' + serif;
    g.fillText(o.amount > 0 ? '฿' + NF2.format(o.amount) : 'ไม่ระบุยอด', W / 2, y);
    g.fillStyle = '#566865'; g.font = '500 26px ' + sans;
    g.fillText('พร้อมเพย์ ' + o.target, W / 2, y + 50);
    g.fillText('สแกนด้วยแอปธนาคาร · สร้างเมื่อ ' + dLong(today()), W / 2, y + 92);
    if (o.demo) {
      g.save(); g.translate(W / 2, cy + 30 + side / 2); g.rotate(-0.32);
      g.fillStyle = 'rgba(179,38,30,.85)'; g.font = '600 64px ' + serif; g.fillText('ตัวอย่าง ห้ามโอน', 0, 20); g.restore();
    }
    return new Promise(function (ok, no) { cv.toBlob(function (b) { b ? ok(b) : no(new Error('สร้างรูปไม่ได้')); }, 'image/png'); });
  }

  // iPhone: แชร์ → "บันทึกรูปภาพ" · เครื่องอื่น: ดาวน์โหลด (ไปอยู่ในอัลบั้ม Download)
  function downloadFile(file) {
    var a = document.createElement('a'), u = URL.createObjectURL(file);
    a.href = u; a.download = file.name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 4000);
    return 'download';
  }
  function saveImage(file) {
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file] }).then(function () { return 'share'; }, function (e) {
        return e && e.name === 'AbortError' ? 'cancel' : downloadFile(file);
      });
    }
    return Promise.resolve(downloadFile(file));
  }

  function qrSheet(debtId) {
    var d = S.debts.find(function (x) { return x.id === debtId; });
    if (!d) return;
    var v = side(d), c = calc(d), p = plan(d, c), to = payOf(d.lender);
    if (!to) return toast(v.other.name + 'ยังไม่ได้ใส่พร้อมเพย์', true);
    var bal = round2(Math.max(0, c.bal)), sug = paySuggest(d), quick = [];
    if (p && p.need > 0 && p.need < bal) quick.push(['ตามแผน ' + money(p.need), p.need]);
    if (bal > 0) quick.push(['คืนหมด ' + money(bal), bal]);
    quick.push(['ไม่ใส่ยอด', '']);
    var b = '<div class="qr-card" id="qr-card">' +
      '<p class="qr-to">จ่ายให้ <b>' + esc(v.other.name) + '</b><br><span class="muted small">พร้อมเพย์ ' + esc(PP.mask(to)) + '</span></p>' +
      '<div class="qr-box"><canvas id="qr-cv" role="img" aria-label="QR พร้อมเพย์"></canvas>' +
      (S.api.demo ? '<span class="qr-demo" aria-hidden="true">ตัวอย่าง<br>ห้ามโอน</span>' : '') + '</div>' +
      '<p class="qr-amt num" id="qr-amt" aria-live="polite"></p></div>' +
      (S.api.demo ? '<p class="note-box">โหมดทดลอง: เลขพร้อมเพย์เป็นเลขปลอม ห้ามโอนจริง</p>' : '') +
      '<label class="field"><span>ยอดที่จะโอน (บาท)</span><input class="input money" id="qr-in" inputmode="decimal" autocomplete="off" placeholder="ไม่ใส่ก็ได้" value="' + (sug > 0 ? sug : '') + '"></label>' +
      '<div class="quick" id="qr-quick">' + quick.map(function (x) { return '<button type="button" data-v="' + x[1] + '">' + x[0] + '</button>'; }).join('') + '</div>' +
      '<p class="err" role="alert" id="qr-err"></p>' +
      '<div class="btn-row"><button class="btn primary" type="button" data-x="save">' + icon('share') + 'บันทึกรูป QR</button>' +
      '<button class="btn" type="button" data-x="paid">' + icon('check') + 'จดว่าโอนแล้ว</button></div>' +
      '<details class="howto qr-how"><summary>จ่ายจากมือถือเครื่องนี้</summary><ol class="steps">' +
      '<li>กด "บันทึกรูป QR" รูปจะไปอยู่ในอัลบั้ม</li>' +
      '<li>เปิดแอปธนาคาร → สแกน → เลือกรูปจากอัลบั้ม</li>' +
      '<li>ดูชื่อผู้รับในแอปธนาคารว่าเป็น' + esc(v.other.name) + ' แล้วโอน</li>' +
      '<li>กลับมากด "จดว่าโอนแล้ว" แนบสลิป ' + esc(v.other.name) + 'จะได้กดยืนยัน</li></ol>' +
      '<p class="muted small">จ่ายจากมือถืออีกเครื่อง สแกนจอนี้ได้เลย</p></details>';
    openSheet('สแกนจ่ายพร้อมเพย์', b, function (el) {
      var inp = $('#qr-in', el), cv = $('#qr-cv', el), amtEl = $('#qr-amt', el), err = $('#qr-err', el), card = $('#qr-card', el);
      var ready = null, seq = 0, tm = null;
      function amount() { var s = String(inp.value).replace(/[,\s฿]/g, ''); return s === '' ? 0 : Number(s); }
      function bad(msg) { err.textContent = msg; card.classList.add('off'); amtEl.textContent = ''; ready = null; }
      function paint() {
        var a = amount(), my = ++seq;
        ready = null; err.textContent = '';
        if (!isFinite(a) || a < 0) return bad('ใส่ยอดเป็นตัวเลข');
        a = round2(a);
        if (bal > 0 && a > bal) return bad('เกินยอดที่ค้างอยู่ ' + money(bal) + ' บาท');
        if (a > 9999999.99) return bad('ยอดสูงเกินไป');
        var text = PP.payload(to.value, a);
        loadQR().then(function () {
          if (my !== seq) return;
          drawQR(cv, text, 236);
          card.classList.remove('off');
          amtEl.innerHTML = a > 0 ? '<small>฿</small>' + NF2.format(a) : '<span class="small muted">ไม่ใส่ยอด — พิมพ์ยอดเองในแอปธนาคาร</span>';
          cv.setAttribute('aria-label', 'QR พร้อมเพย์ จ่ายให้' + v.other.name + (a > 0 ? ' ' + money(a) + ' บาท' : ' ไม่ใส่ยอด'));
          return qrImage(text, { to: v.other.name, target: PP.mask(to), amount: a, demo: S.api.demo }).then(function (blob) {
            if (my === seq) ready = new File([blob], 'baanrao-qr-' + today() + (a > 0 ? '-' + a : '') + '.png', { type: 'image/png' });
          });
        }).catch(function (x) { if (my === seq) bad(x.message); });
      }
      inp.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(paint, 250); });
      $('#qr-quick', el).addEventListener('click', function (ev) {
        var q = ev.target.closest('[data-v]'); if (!q) return;
        inp.value = q.dataset.v; paint();
      });
      el.querySelector('[data-x=save]').addEventListener('click', function () {
        if (!ready) return toast(err.textContent ? 'แก้ยอดก่อน' : 'กำลังสร้างรูป ลองกดอีกครั้ง', !!err.textContent);
        saveImage(ready).then(function (r) {
          if (r === 'download') toast('บันทึกรูปแล้ว เปิดแอปธนาคาร → สแกน → เลือกรูป');
          else if (r === 'share') toast('เปิดแอปธนาคาร → สแกน → เลือกรูปจากอัลบั้ม');
        }).catch(function (x) { toast(x.message || 'บันทึกรูปไม่ได้', true); });
      });
      el.querySelector('[data-x=paid]').addEventListener('click', function () {
        var a = amount();
        closeSheet();
        var ok = isFinite(a) && a > 0 && !(bal > 0 && round2(a) > bal);
        entryForm(d.id, 'repay', null, { amount: ok ? round2(a) : '', note: 'โอนพร้อมเพย์' });
      });
      paint();
    });
  }

  function paySheet() {
    var cur = payMe();
    var b = '<form id="pay-form" novalidate>' +
      '<p class="muted" style="margin-top:8px">คนที่ยังค้างเงินคุณอยู่ กด "สแกนจ่าย" แล้วได้ QR ตามยอดผ่อน โอนเข้าพร้อมเพย์นี้ได้ทันที คนอื่นในบ้านไม่เห็นเลขนี้</p>' +
      '<label class="field"><span>เบอร์มือถือ เลขบัตรประชาชน หรือ e-Wallet ที่ผูกพร้อมเพย์ไว้</span>' +
      '<input class="input num" name="pp" inputmode="numeric" autocomplete="off" maxlength="24" placeholder="เช่น 081-234-5678" value="' + (cur ? esc(PP.pretty(cur)) : '') + '"></label>' +
      '<p class="small ok-text" id="pp-kind" aria-live="polite"></p>' +
      '<p class="hint">แนะนำเบอร์มือถือ จะได้ไม่ต้องให้เลขบัตรประชาชน</p>' +
      '<p class="err" role="alert"></p>' +
      '<div class="btn-row"><button class="btn primary" type="submit">บันทึก</button>' +
      (cur ? '<button class="btn quiet danger" type="button" data-x="drop">ลบออก</button>' : '') + '</div></form>';
    openSheet('พร้อมเพย์ของฉัน', b, function (el) {
      var f = $('#pay-form', el), kind = $('#pp-kind', el), err = f.querySelector('.err');
      function show() {
        var r = PP.parse(f.pp.value);
        kind.textContent = r.error ? '' : PP.kindName(r.kind) + ' ' + PP.pretty(r);
        err.textContent = '';
      }
      f.pp.addEventListener('input', show); show();
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var r = PP.parse(f.pp.value);
        if (r.error) { err.textContent = r.error; f.pp.focus(); return; }
        busy(f.querySelector('[type=submit]'), async function () {
          await S.api.paySet(r.value); closeSheet(); await load(); render(); toast('บันทึกพร้อมเพย์แล้ว');
        }).catch(function (x) { err.textContent = G.FamData.thaiError(x); });
      });
      var drop = f.querySelector('[data-x=drop]');
      if (drop) drop.addEventListener('click', function () {
        busy(drop, async function () { await S.api.paySet(''); closeSheet(); await load(); render(); toast('ลบพร้อมเพย์แล้ว'); })
          .catch(function (x) { err.textContent = G.FamData.thaiError(x); });
      });
    });
  }

  function paySection() {
    var cur = payMe();
    return '<section class="page"><div class="page-head"><h2>พร้อมเพย์ของฉัน</h2>' +
      (cur ? '<button class="btn small" data-act="pay-set">แก้</button>' : '') + '</div>' +
      (cur ? '<div class="pay-row">' + icon('qr') + '<span><b class="num">' + esc(PP.pretty(cur)) + '</b><br>' +
        '<span class="muted small">' + PP.kindName(cur.kind) + ' · คนที่ยังค้างคุณสแกนคืนได้ คนอื่นไม่เห็น</span></span></div>'
        : '<p class="muted">ใส่ไว้ คนที่ยืมเงินคุณกด "สแกนจ่าย" แล้วได้ QR ตามยอดผ่อน โอนคืนได้ทันที</p>' +
          '<button class="btn wide" style="margin-top:12px" data-act="pay-set">' + icon('qr') + 'ใส่พร้อมเพย์</button>') +
      '</section>';
  }

  // ในกรอบยอดค้างของหน้าหนี้: เราเป็นคนยืม + คนให้ยืมมีพร้อมเพย์ = ปุ่มสแกนจ่าย · เราให้ยืมแต่ยังไม่ใส่ = ชวนใส่
  function payHero(d, v, c) {
    if (c.bal <= 0) return '';
    if (v.iBorrow) {
      if (payOf(d.lender)) return '<button class="btn wide qr-go" data-act="pay-qr" data-id="' + d.id + '">' + icon('qr') + 'สแกนจ่ายพร้อมเพย์</button>';
      return v.other.linked ? '<p class="small muted qr-tip">ถ้า' + esc(v.other.name) + 'ใส่พร้อมเพย์ในหน้า "ฉัน" จะกดสแกนจ่ายจากตรงนี้ได้</p>' : '';
    }
    if (payMe() || !v.other.linked) return '';
    return '<div class="note-box qr-ask"><span>ใส่พร้อมเพย์ของคุณ ' + esc(v.other.name) + 'จะสแกนคืนได้ทันที</span>' +
      '<button class="btn small" data-act="pay-set">' + icon('qr') + 'ใส่พร้อมเพย์</button></div>';
  }

  /* ── ปิดหนี้ + รูปสรุป (C3) ─────────────────────────────────────────────────
   * คืนครบ (ยอด ≤ 0) + อีกฝ่ายยืนยันครบทุกรายการ → หน้าฉลอง + ใบปิดหนี้
   * อีกฝ่ายยังไม่มีบัญชี = ยืนยันไม่ได้อยู่แล้ว → ฉลองได้ แต่ใบปิดหนี้บอกว่ายังไม่ได้ยืนยันในแอป
   * รูปทุกใบวาดด้วย canvas เอง ตัวหนังสือไทยไม่ได้มาจาก AI */
  function ymIndex(ym) { return +ym.slice(0, 4) * 12 + (+ym.slice(5, 7)) - 1; }
  function payoff(d, c, v) {
    if (!(c.lent > 0) || c.bal > 0) return null;
    var open = (d.entries || []).filter(function (e) { return !e.ok_at; }).length;
    var repays = c.rows.filter(function (e) { return e.kind === 'repay'; });
    var start = c.rows[0].on_date, end = repays.length ? repays[repays.length - 1].on_date : c.rows[c.rows.length - 1].on_date;
    return {
      ok: open === 0 || !v.other.linked, wait: v.other.linked ? open : 0, unconfirmed: open,
      start: start, end: end, times: repays.length,
      months: ymIndex(end.slice(0, 7)) - ymIndex(start.slice(0, 7)) + 1,
      over: round2(Math.max(0, -c.bal)),
    };
  }
  function paidHero(d, v, c, po) {
    return '<div class="paid-top"><img class="paid-art" src="art/paid-off.webp" alt="" width="132" height="132" decoding="async">' +
      '<span class="stamp big" data-paid="' + d.id + '"><b>ชำระครบ</b><i>' + dShort(po.end) + '</i></span></div>' +
      '<p class="paid-title">หมดหนี้แล้ว</p>' +
      '<p class="paid-sum">' + dShort(po.start) + ' ถึง ' + dShort(po.end) + ' · คืน ' + po.times + ' ครั้ง ใน ' + po.months + ' เดือน' +
      (po.over ? '<br>คืนเกินไป ' + money(po.over) + ' บาท' : '') + '</p>';
  }

  function closeDebt(id, btn) {
    var d = S.debts.find(function (x) { return x.id === id; });
    if (!d) return;
    return busy(btn, async function () {
      await S.api.saveDebt({ id: d.id, title: d.title || '', plan_amount: d.plan_amount ? String(Number(d.plan_amount)) : '',
        plan_day: d.plan_day ? String(d.plan_day) : '', note: d.note || '', closed: true });
      await load(); render(); toast('ปิดหนี้ก้อนนี้แล้ว ดูย้อนหลังได้ในสมุดหนี้');
    }).catch(function (x) { toast(G.FamData.thaiError(x), true); });
  }

  // ── วาดรูปด้วย canvas ──
  var PAPER = '#FBF8EF', JADE = '#0B5E4F', INK = '#1C2B28', INK2 = '#566865', RULE = '#D7E2DC', RED = '#C2352B', AMBER = '#9A5B0C';
  var SANS = '"IBM Plex Sans Thai Looped", sans-serif', SERIF = 'Pridi, serif';
  async function canvasFonts() {
    try {
      await Promise.all([document.fonts.load('600 60px Pridi'), document.fonts.load('500 30px "IBM Plex Sans Thai Looped"'),
        document.fonts.load('600 30px "IBM Plex Sans Thai Looped"')]);
    } catch (e) { /* ใช้ฟอนต์เครื่องแทน */ }
  }
  function loadImg(src) {
    return new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = src; });
  }
  // ตัวหนังสือยาวเกินที่ → ย่อฟอนต์ลงจนพอดี
  function fitText(g, text, x, y, maxW, weight, size, family, align) {
    var s = size;
    do { g.font = weight + ' ' + s + 'px ' + family; s -= 2; } while (g.measureText(text).width > maxW && s > 14);
    g.textAlign = align || 'left';
    g.fillText(text, x, y);
  }
  // กระดาษครีม + กรอบเขียวสองเส้น แบบปกสมุดบัญชี
  function paper(W, H) {
    var cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = W; cv.height = H;
    g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
    g.strokeStyle = JADE; g.lineWidth = 6; g.strokeRect(36, 36, W - 72, H - 72);
    g.globalAlpha = .5; g.lineWidth = 1.5; g.strokeRect(52, 52, W - 104, H - 104); g.globalAlpha = 1;
    g.textBaseline = 'alphabetic';
    return { cv: cv, g: g };
  }
  // ตรายางกลมแดง มีเม็ดหมึกขาด ๆ เหมือนประทับจริง (สุ่มแบบคงที่ ทำซ้ำได้รูปเดิม)
  function drawStamp(g, x, y, r, top, bottom, rot) {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.strokeStyle = RED; g.fillStyle = RED; g.globalAlpha = .9;
    g.lineWidth = r * .07; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke();
    g.lineWidth = r * .025; g.beginPath(); g.arc(0, 0, r * .84, 0, Math.PI * 2); g.stroke();
    fitText(g, top, 0, r * .1, r * 1.5, '600', Math.round(r * .38), SERIF, 'center');
    fitText(g, bottom, 0, r * .44, r * 1.3, '500', Math.round(r * .2), SANS, 'center');
    g.globalAlpha = .55; g.fillStyle = PAPER;
    var s = 11;
    function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    for (var i = 0; i < 320; i++) {
      var a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * r * 1.06;
      g.fillRect(Math.cos(a) * rr, Math.sin(a) * rr, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    g.restore();
  }
  function toBlob(cv) {
    return new Promise(function (ok, no) { cv.toBlob(function (b) { b ? ok(b) : no(new Error('สร้างรูปไม่ได้')); }, 'image/png'); });
  }

  // ใบปิดหนี้: ชื่อ 2 คน ยอดรวม วันเริ่ม–วันจบ จำนวนครั้ง + ตรายาง "ชำระครบ"
  async function receiptImage(d) {
    await canvasFonts();
    var c = calc(d), v = side(d), po = payoff(d, c, v), art = await loadImg('art/paid-off.webp');
    var W = 1080, H = 1350, k = paper(W, H), g = k.g;
    g.textAlign = 'center';
    g.fillStyle = INK2; g.font = '500 30px ' + SANS; g.fillText('บ้านเรา', W / 2, 128);
    g.fillStyle = JADE; g.font = '600 80px ' + SERIF; g.fillText('ใบปิดหนี้', W / 2, 220);
    if (art) g.drawImage(art, W / 2 - 125, 250, 250, 250);
    drawStamp(g, W - 236, 380, 108, 'ชำระครบ', dLong(po.end), -0.2);
    var rows = [['ผู้ยืม', member(d.borrower).name], ['ผู้ให้ยืม', member(d.lender).name]];
    if (d.title) rows.push(['เรื่อง', d.title]);
    rows.push(['ยืมรวม', '฿' + money(c.lent)], ['คืนรวม', '฿' + money(c.back)],
      ['เริ่มยืม', dLong(po.start)], ['คืนครบ', dLong(po.end)], ['คืนทั้งหมด', po.times + ' ครั้ง ใน ' + po.months + ' เดือน']);
    var y = 572, L = 124, R = W - 124;
    rows.forEach(function (r) {
      g.fillStyle = INK2; g.font = '500 32px ' + SANS; g.textAlign = 'left'; g.fillText(r[0], L, y);
      g.fillStyle = INK; fitText(g, r[1], R, y, R - L - 230, '600', 38, /^฿/.test(r[1]) ? SERIF : SANS, 'right');
      g.strokeStyle = RULE; g.lineWidth = 2; g.beginPath(); g.moveTo(L, y + 24); g.lineTo(R, y + 24); g.stroke();
      y += 76;
    });
    g.fillStyle = INK2;
    fitText(g, po.unconfirmed ? v.other.name + 'ยังไม่มีบัญชีในแอป รายการยังไม่ได้ยืนยัน' : 'ยืนยันครบทุกรายการในแอปบ้านเรา',
      W / 2, Math.max(y + 34, 1214), W - 240, '500', 28, SANS, 'center');
    g.font = '500 26px ' + SANS; g.fillText('ทำเมื่อ ' + dLong(today()), W / 2, Math.max(y + 78, 1258));
    return toBlob(k.cv);
  }

  // ยอดของเดือนหนึ่ง: คืนในเดือน ยืมเพิ่มในเดือน และยอด ณ สิ้นเดือน
  function monthStats(c, ym) {
    var lent = 0, back = 0, bal = 0, borrowed = 0;
    c.rows.forEach(function (e) {
      var m = e.on_date.slice(0, 7), a = Number(e.amount);
      if (m > ym) return;
      if (e.kind === 'borrow') { lent += a; if (m === ym) borrowed += a; } else back += a;
      bal = e.bal;
    });
    return { paid: c.byMonth[ym] || 0, borrowed: round2(borrowed), lent: round2(lent), back: round2(back), bal: bal };
  }
  function drawCheck(g, x, y, s) {
    g.beginPath(); g.moveTo(x - s * .5, y); g.lineTo(x - s * .12, y + s * .38); g.lineTo(x + s * .55, y - s * .4); g.stroke();
  }

  // รูปสรุปเดือน: เดือนนี้คืนเท่าไร ตามแผนไหม เหลือเท่าไร จบเดือนไหน
  async function monthImage(d, ym) {
    await canvasFonts();
    var c = calc(d), p = plan(d, c), s = monthStats(c, ym), now = ym === today().slice(0, 7);
    var amount = Number(d.plan_amount) || 0, art = await loadImg('art/mod-debt.webp');
    var W = 1080, H = 1350, k = paper(W, H), g = k.g;
    if (art) g.drawImage(art, 96, 78, 132, 132);
    g.textAlign = 'center';
    g.fillStyle = INK2; g.font = '500 30px ' + SANS; g.fillText('บ้านเรา · สรุปเดือน', W / 2, 128);
    g.fillStyle = JADE; g.font = '600 72px ' + SERIF; g.fillText(monthName(ym), W / 2, 212);
    g.fillStyle = INK;
    fitText(g, member(d.borrower).name + ' ยืม ' + member(d.lender).name + (d.title ? ' · ' + d.title : ''), W / 2, 272, W - 260, '500', 34, SANS, 'center');

    g.fillStyle = INK2; g.font = '500 34px ' + SANS; g.textAlign = 'center';
    g.fillText(now ? 'เดือนนี้คืนแล้ว' : 'เดือนนี้คืนไป', W / 2, 382);
    g.fillStyle = JADE; g.font = '600 120px ' + SERIF; g.fillText('฿' + money(s.paid), W / 2, 510);
    var y = 574;
    if (amount > 0) {
      var short = now && p ? p.need : s.bal > 0 ? round2(Math.max(0, amount - s.paid)) : 0;
      g.fillStyle = short > 0 ? AMBER : JADE;
      fitText(g, 'แผนเดือนละ ฿' + money(amount) + ' · ' + (short > 0 ? 'ยังขาด ฿' + money(short) + (now && p ? ' ภายในวันที่ ' + p.due : '') : 'ครบแล้ว'),
        W / 2, y, W - 220, '600', 34, SANS, 'center');
    }
    if (s.borrowed > 0) {
      g.fillStyle = INK2; g.font = '500 30px ' + SANS; g.textAlign = 'center';
      g.fillText('เดือนนี้ยืมเพิ่ม ฿' + money(s.borrowed), W / 2, y + (amount > 0 ? 48 : 0));
    }

    // ยังค้าง | คืนแล้วทั้งหมด
    g.strokeStyle = RULE; g.lineWidth = 2; g.beginPath(); g.moveTo(124, 660); g.lineTo(W - 124, 660); g.stroke();
    [[W * .3, now ? 'ยังค้างอยู่' : 'ค้าง ณ สิ้นเดือน', Math.max(0, s.bal)], [W * .7, 'คืนแล้วทั้งหมด', s.back]].forEach(function (x) {
      g.fillStyle = INK2; g.font = '500 30px ' + SANS; g.textAlign = 'center'; g.fillText(x[1], x[0], 722);
      g.fillStyle = INK; fitText(g, '฿' + money(x[2]), x[0], 798, W * .36, '600', 60, SERIF, 'center');
    });
    var pct = s.lent > 0 ? Math.min(1, s.back / s.lent) : 0, bx = 124, bw = W - 248;
    g.fillStyle = '#DDEEE8'; g.beginPath(); g.roundRect ? g.roundRect(bx, 846, bw, 26, 13) : g.rect(bx, 846, bw, 26); g.fill();
    if (pct > 0) { g.fillStyle = '#0E7A66'; g.beginPath(); g.roundRect ? g.roundRect(bx, 846, Math.max(26, bw * pct), 26, 13) : g.rect(bx, 846, bw * pct, 26); g.fill(); }
    g.fillStyle = INK2; g.font = '500 28px ' + SANS; g.textAlign = 'center';
    g.fillText('คืนแล้ว ' + Math.floor(pct * 100) + '% ของยอดยืม ฿' + money(s.lent), W / 2, 920);

    // 6 เดือนล่าสุด (เฉพาะหนี้ที่มีแผน)
    var yEnd = 960;
    if (amount > 0) {
      var ms = [];
      for (var i = 5; i >= 0; i--) {
        var m = addMonths(ym, -i), paidM = c.byMonth[m] || 0;
        if (m < c.first || (m === c.first && !paidM)) continue;
        ms.push({ ym: m, paid: paidM });
      }
      var bw2 = 116, gap = 20, x0 = (W - (ms.length * bw2 + (ms.length - 1) * gap)) / 2;
      ms.forEach(function (m, i) {
        var x = x0 + i * (bw2 + gap), full = m.paid >= amount, part = !full && m.paid > 0;
        g.beginPath(); g.roundRect ? g.roundRect(x, 990, bw2, 92, 18) : g.rect(x, 990, bw2, 92);
        g.fillStyle = full ? '#0E7A66' : part ? '#FBEFD9' : '#FFFFFF'; g.fill();
        g.lineWidth = m.ym === ym ? 4 : 2; g.strokeStyle = full ? '#0E7A66' : part ? '#E8C79A' : RULE; g.stroke();
        if (full) { g.strokeStyle = '#fff'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round'; drawCheck(g, x + bw2 / 2, 1036, 40); }
        else if (part) { g.fillStyle = AMBER; g.font = '600 30px ' + SANS; g.textAlign = 'center'; g.fillText(Math.round(m.paid / amount * 100) + '%', x + bw2 / 2, 1047); }
        g.fillStyle = INK2; g.font = '500 26px ' + SANS; g.textAlign = 'center'; g.fillText(monthName(m.ym, 'short'), x + bw2 / 2, 1124);
      });
      yEnd = ms.length ? 1180 : 980;
    }
    if (now && p && p.end) {
      g.fillStyle = INK; fitText(g, 'คืนตามแผน หมดหนี้ประมาณ ' + monthName(p.end) + ' (อีก ' + p.left + ' งวด)', W / 2, Math.max(yEnd + 20, 1200), W - 240, '600', 32, SANS, 'center');
    }
    g.fillStyle = INK2; g.font = '500 26px ' + SANS; g.textAlign = 'center';
    g.fillText('ทำเมื่อ ' + dLong(today()), W / 2, 1262);
    return toBlob(k.cv);
  }

  function canShareFiles() {
    try { return !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] })); } catch (e) { return false; }
  }
  // แชร์รูป (เลือก LINE ได้จากหน้าแชร์ของมือถือ) · เครื่องที่แชร์ไฟล์ไม่ได้ = ดาวน์โหลดแทน
  function shareImage(file) {
    if (canShareFiles()) return navigator.share({ files: [file] }).then(function () { return 'share'; }, function (e) {
      if (e && e.name === 'AbortError') return 'cancel';
      throw e;
    });
    return Promise.resolve(downloadFile(file));
  }

  // แผ่นดูรูปก่อนส่ง: รูปจริงที่จะบันทึก + ปุ่มส่ง LINE / บันทึกรูป
  function imgSheet(title, o) {
    var share = canShareFiles();
    var b = (o.head || '') + '<div class="img-prev" id="img-prev" aria-live="polite"><p class="muted">กำลังทำรูป…</p></div>' +
      '<p class="err" role="alert" id="img-err"></p>' +
      '<div class="btn-row">' + (share ? '<button class="btn primary" type="button" data-x="share">' + icon('share') + 'ส่ง LINE / แชร์</button>' : '') +
      '<button class="btn' + (share ? '' : ' primary') + '" type="button" data-x="save">' + icon('check') + 'บันทึกรูป</button></div>' +
      (o.foot || '');
    openSheet(title, b, function (el) {
      var prev = $('#img-prev', el), err = $('#img-err', el), file = null, url = null, seq = 0;
      function build(arg) {
        var my = ++seq;
        file = null; err.textContent = '';
        prev.innerHTML = '<p class="muted">กำลังทำรูป…</p>';
        o.make(arg).then(function (blob) {
          if (my !== seq) return;
          file = new File([blob], o.name(arg), { type: 'image/png' });
          if (url) URL.revokeObjectURL(url);
          url = URL.createObjectURL(blob);
          prev.innerHTML = '<img src="' + url + '" alt="' + esc(o.alt(arg)) + '">';
        }).catch(function (x) { if (my === seq) { prev.innerHTML = ''; err.textContent = x.message || 'สร้างรูปไม่ได้'; } });
      }
      function go(fn, done) {
        if (!file) return toast('กำลังทำรูป รอสักครู่');
        fn(file).then(function (r) { if (r === 'download') toast('บันทึกรูปแล้ว'); else if (r === 'share' && done) toast(done); })
          .catch(function (x) { toast(x.message || 'ส่งรูปไม่ได้', true); });
      }
      var sb = el.querySelector('[data-x=share]');
      if (sb) sb.addEventListener('click', function () { go(shareImage); });
      el.querySelector('[data-x=save]').addEventListener('click', function () { go(saveImage); });
      if (o.mount) o.mount(el, build);
      build(o.arg);
    });
  }

  function receiptSheet(id) {
    var d = S.debts.find(function (x) { return x.id === id; });
    if (!d) return;
    var v = side(d), c = calc(d), po = payoff(d, c, v);
    if (!po || !po.ok) return toast('ยังไม่ครบ ยังทำใบปิดหนี้ไม่ได้', true);
    imgSheet('ใบปิดหนี้', {
      make: function () { return receiptImage(d); },
      name: function () { return 'baanrao-paid-' + po.end + '.png'; },
      alt: function () { return 'ใบปิดหนี้ ' + v.head + ' คืนครบ ' + money(c.back) + ' บาท'; },
      foot: '<p class="hint">เก็บไว้เป็นหลักฐาน หรือส่งในกลุ่ม LINE บ้านก็ได้</p>',
    });
  }

  function monthSheet(id) {
    var d = S.debts.find(function (x) { return x.id === id; });
    if (!d) return;
    var v = side(d), c = calc(d), cur = today().slice(0, 7), prev = addMonths(cur, -1);
    var opts = [[cur, 'เดือนนี้']];
    if (c.first <= prev) opts.push([prev, 'เดือนที่แล้ว']);
    imgSheet('รูปสรุปเดือน', {
      arg: cur,
      head: opts.length > 1 ? '<div class="quick pick" role="group" aria-label="เลือกเดือน">' + opts.map(function (o, i) {
        return '<button type="button" data-ym="' + o[0] + '" aria-pressed="' + (i ? 'false' : 'true') + '">' + o[1] + ' (' + monthName(o[0], 'short') + ')</button>';
      }).join('') + '</div>' : '',
      make: function (ym) { return monthImage(d, ym); },
      name: function (ym) { return 'baanrao-' + ym + '.png'; },
      alt: function (ym) { return 'สรุปเดือน' + monthName(ym) + ' ' + v.head; },
      mount: function (el, build) {
        var pk = el.querySelector('.pick');
        if (pk) pk.addEventListener('click', function (e) {
          var q = e.target.closest('[data-ym]'); if (!q) return;
          pk.querySelectorAll('[data-ym]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === q)); });
          build(q.dataset.ym);
        });
      },
    });
  }

  /* ── แผ่นเลื่อนขึ้น ────────────────────────────────────────────────────────── */
  function openSheet(title, body, onMount) {
    sheet.innerHTML = '<div class="sheet-in"><div class="sheet-grip" aria-hidden="true"></div>' +
      '<div class="sheet-head"><h2 id="sheet-title">' + esc(title) + '</h2><button class="x" type="button" data-act="close" aria-label="ปิด">' + icon('x') + '</button></div>' +
      body + '</div>';
    if (!sheet.open) sheet.showModal();
    if (onMount) onMount(sheet);
    addVoice(sheet);
  }
  function closeSheet() { if (S.rec) S.rec.abort(); if (sheet.open) sheet.close(); sheet.innerHTML = ''; }
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
  sheet.addEventListener('close', function () { if (S.rec) S.rec.abort(); sheet.innerHTML = ''; });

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
      '<label class="field"><span>บันทึกเพิ่ม (ไม่ใส่ก็ได้)</span><textarea class="input" name="note" maxlength="300" data-voice>' + esc(d ? d.note : '') + '</textarea></label>';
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
  function entryForm(debtId, kind, id, preset) {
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
      '<label class="field"><span>จำนวนเงิน (บาท)</span><input class="input money" name="amount" inputmode="decimal" autocomplete="off" placeholder="0" value="' + (e ? Number(e.amount) : preset && preset.amount ? preset.amount : '') + '"></label>' +
      '<div class="quick" id="quick">' + quick.map(function (q) { return '<button type="button" data-v="' + q[1] + '">' + q[0] + '</button>'; }).join('') + '</div>' +
      '<label class="field"><span>วันที่</span><input class="input" type="date" name="on_date" value="' + (e ? e.on_date : today()) + '" max="' + today() + '"></label>' +
      '<label class="field"><span>บันทึก (ไม่ใส่ก็ได้)</span><input class="input" name="note" maxlength="200" data-voice placeholder="เช่น งวดเดือนนี้" value="' + esc(e ? e.note : preset && preset.note ? preset.note : '') + '"></label>' +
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
        '<label class="check"><input type="checkbox" name="active"' + (m.active ? ' checked' : '') + '>ใช้งานอยู่ (เอาออก = ปิดบัญชีนี้ เห็นอะไรไม่ได้อีก)</label>' +
        '<p class="sub-head">หน้าตาแอปของ' + esc(m.name) + '</p>' +
        '<label class="check"><input type="checkbox" name="big"' + (m.big ? ' checked' : '') + '>ตัวหนังสือใหญ่</label>' +
        '<label class="check"><input type="checkbox" name="simple"' + (m.simple ? ' checked' : '') + '>หน้าแรกแบบง่าย (ปุ่มใหญ่ + ปุ่มโทรหา)</label>' +
        '<p class="hint">ตั้งให้ก่อนส่งรหัสเชิญได้ เปิดแอปครั้งแรกก็ใช้ง่ายเลย เจ้าตัวเปลี่ยนเองได้ในหน้า "ฉัน"</p>';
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
          if (m) {
            await S.api.setMember(m.id, f.name.value, f.role.value, f.active.checked);
            if (f.big.checked !== !!m.big || f.simple.checked !== !!m.simple) await S.api.lookSet({ big: f.big.checked, simple: f.simple.checked }, m.id);
          } else await S.api.addPerson(f.name.value);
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
    var b = '<img class="sheet-art" src="art/invite-key.webp" alt="" width="88" height="88" decoding="async"><p class="muted">ส่งรหัสนี้ให้ ' + esc(m.name) + ' ใช้ได้ครั้งเดียว ถึง ' + esc(until) + '</p>' +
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
      case 'loc-settings': return locShareSheet();
      case 'loc-off':
        if (!confirm('ปิดแชร์ตำแหน่ง? ตำแหน่งล่าสุดของคุณจะถูกลบทันที')) return;
        return busy(btn, async function () {
          await S.api.locShare({ sharing: false }); localStorage.removeItem(geoKey());
          closeSheet(); await locLoad(); render(); toast('ปิดแชร์ตำแหน่งแล้ว');
        });
      case 'loc-pause': return pauseSheet();
      case 'loc-pause-go':
        return busy(btn, async function () {
          await S.api.locShare({ pause_minutes: +btn.dataset.min }); closeSheet(); await locLoad(); render();
          toast('หยุดแชร์ถึง ' + hm(locMe().paused_until));
        });
      case 'loc-resume':
        return busy(btn, async function () {
          await S.api.locShare({ pause_minutes: 0 }); await locLoad();
          if (geoOk()) await sendNow({});
          await locLoad(); render(); toast('แชร์ตำแหน่งต่อแล้ว');
        });
      case 'loc-send':
        return busy(btn, async function () { await sendNow({}); await locLoad(); render(); toast('ส่งตำแหน่งแล้ว'); });
      case 'loc-status':
        return busy(btn, async function () {
          var st = btn.dataset.st, res = await sendNow({ status: st });
          await locLoad(); render();
          toast((st === 'leave' ? 'บอกแล้วว่าออกเดินทาง' : 'บอกแล้วว่าถึงแล้ว') + (res && res.told ? ' (แจ้ง ' + res.told + ' คน)' : ''));
        });
      case 'loc-ping':
        return busy(btn, async function () {
          await S.api.locPing(id);
          var nm = member(id).name;
          toast('ขอแล้ว — ' + nm + 'จะได้แจ้งเตือน หรือเห็นคำขอตอนเปิดแอป');
        });
      case 'loc-reply': {
        var lm = locMe(), isViewer = (lm.viewers || []).some(function (v) { return v.id === id; });
        if (!lm.sharing || lm.paused_until || !isViewer) return locShareSheet({ add: id, reply: true });
        return busy(btn, async function () {
          await sendNow({ reply: true }); await locLoad(); render(); toast('ส่งตำแหน่งให้' + member(id).name + 'แล้ว');
        });
      }
      case 'loc-skip': {
        var sk = skipMap(), pg = (locMe().pings || []).find(function (x) { return x.from === id; });
        if (pg) { sk[id] = pg.at; localStorage.setItem(skipKey(), JSON.stringify(sk)); }
        return render();
      }
      case 'loc-refresh': return busy(btn, async function () { await locLoad(); render(); });
      case 'help-refresh': return busy(btn, async function () { await helpLoad(); render(); });
      case 'ask-refresh': return busy(btn, async function () { await askLoad(); render(); });
      case 'ask-send': return askGo(btn, id);
      case 'ask-again': return askGo(btn, null);
      case 'ask-pick': { var af = $('#ask-file'); if (af) af.click(); return; }
      case 'ask-note': return askNoteSheet(id);
      case 'ask-photo': return busy(btn, async function () {
        var d = await S.api.askPhoto(id);
        if (!d) throw new Error('ไม่พบรูปนี้ อาจปิดเรื่องไปแล้ว');
        openSheet('รูปหน้าจอ', '<img class="ask-img" src="' + esc(d) + '" alt="รูปหน้าจอที่ส่งมา">');
      });
      case 'ask-photo-drop': return busy(btn, async function () {
        await S.api.askMore(id, { photo: null }); await askLoad(); render(); toast('เอารูปออกแล้ว');
      });
      case 'ask-reply': {
        var ac = askCalls().find(function (c) { return c.id === id; }), an = ac ? member(ac.member).name : '';
        return busy(btn, async function () {
          await S.api.askReply(id, btn.dataset.k); await askLoad(); render();
          toast(btn.dataset.k === 'wait' ? 'บอก' + an + 'แล้ว ว่าอย่าเพิ่งโอน' : 'บอก' + an + 'แล้ว ว่าจะโทรหา โทรเลยนะ');
        });
      }
      case 'ask-close': {
        var ah = btn.dataset.how;
        if (ah === 'ok' && !confirm('ปิดเรื่องนี้ว่าเรียบร้อยแล้ว? รูปกับที่เล่าไว้จะถูกลบ')) return;
        return busy(btn, async function () {
          await S.api.askClose(id, ah); await askLoad(); render();
          toast(ah === 'mistake' ? 'ยกเลิกแล้ว บอกทุกคนว่ากดผิด' : 'ปิดเรื่องแล้ว บอกทุกคนแล้ว');
        });
      }
      case 'ask-word': return busy(btn, async function () {
        var w = await S.api.askWord();
        if (!w) throw new Error('ดูคำลับไม่ได้ ถามผู้ดูแล');
        S.askWord = w; render();
      });
      case 'ask-word-hide': S.askWord = null; return render();
      case 'ask-word-clear':
        if (!confirm('ลบคำลับครอบครัว? คนในบ้านจะไม่เห็นคำลับในแอปอีก')) return;
        return busy(btn, async function () { await S.api.askCfg({ word: null }); S.askWord = null; await askLoad(); render(); toast('ลบคำลับแล้ว'); });
      case 'help-ask':
        if (btn.dataset.fired) { delete btn.dataset.fired; return; }   // กดค้างส่งไปแล้ว
        return helpAsk();
      case 'help-again': return helpGo(btn);
      case 'help-locate': return helpLocate();
      case 'help-reply': return busy(btn, async function () {
        await S.api.helpReply(id, btn.dataset.k); await helpLoad(); render();
        toast('บอกทุกคนแล้วว่าคุณ' + REPLY[btn.dataset.k]);
      });
      case 'help-close': {
        var how = btn.dataset.how;
        if (how === 'ok' && !confirm('ปิดเรื่องนี้ว่าเรียบร้อยแล้ว? ตำแหน่งที่ส่งมาจะถูกลบ')) return;
        return busy(btn, async function () {
          await S.api.helpClose(id, how); await helpLoad(); render();
          toast(how === 'mistake' ? 'ยกเลิกแล้ว บอกทุกคนว่ากดผิด' : 'ปิดเรื่องแล้ว บอกทุกคนแล้ว');
        });
      }
      case 'morning-refresh': return busy(btn, async function () { await mornLoad(); render(); });
      case 'morning-send': return busy(btn, async function () {
        var was = mornMe() && mornMe().today;
        await S.api.morningSend(id);
        S.mornEdit = false; await mornLoad(); render();
        var mm = mornMe();
        if (id === 'unwell' && mm.on && mm.watchers.length && !(was && was.mood === 'unwell')) toast('บอก' + names(mm.watchers) + 'แล้ว ว่าอยากให้โทรหา');
        else if (was) toast('เปลี่ยนแล้ว');
        if (!was) morningCardSheet();
      });
      case 'morning-card': return morningCardSheet();
      case 'morning-mood': S.mornEdit = true; return render();
      case 'morning-cancel': S.mornEdit = false; return render();
      case 'morning-seen': return busy(btn, async function () {
        await S.api.morningSeen(id); await mornLoad(); render(); toast('ส่งหัวใจให้' + member(id).name + 'แล้ว ❤');
      });
      case 'loc-fit': return drawMarkers(true);
      case 'loc-focus': {
        var pp = (locList().people || []).find(function (x) { return x.id === id; });
        if (!pp || pp.lat == null || !S.map) return;
        S.map.setView([pp.lat, pp.lng], 16);
        var mw = $('.map-wrap'); if (mw) mw.scrollIntoView({ block: 'start' });
        return;
      }
      case 'place-new': return placeSheet(null);
      case 'place-edit': return placeSheet(id);
      case 'place-delete':
        if (!confirm('ลบที่นี้?')) return;
        return busy(btn, async function () { await S.api.placeDelete(id); closeSheet(); await locLoad(); render(); toast('ลบแล้ว'); });
      case 'paid-img': return receiptSheet(id);
      case 'month-img': return monthSheet(id);
      case 'debt-close': return closeDebt(id, btn);
      case 'pay-set': return paySheet();
      case 'phone-set': return phoneSheet();
      case 'pay-qr': return qrSheet(id);
      case 'push-on': return busy(btn, async function () { await pushOn(); await load(); render(); toast('เปิดแจ้งเตือนในเครื่องนี้แล้ว'); });
      case 'push-off':
        return busy(btn, async function () { await pushForget(); await load(); render(); toast('ปิดแจ้งเตือนในเครื่องนี้แล้ว'); });
      case 'push-test':
        return busy(btn, async function () {
          var ok = await S.api.pushTest();
          toast(S.api.demo ? 'โหมดทดลองไม่ส่งจริง — ของจริงจะเด้งขึ้นบนมือถือ' : ok ? 'ส่งแล้ว รอสักครู่จะเด้งขึ้นมา' : 'บัญชีนี้ยังไม่มีเครื่องที่รับแจ้งเตือน', !ok && !S.api.demo);
        });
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
  // ติ๊กหน้าตาแอปของตัวเอง (ตัวหนังสือใหญ่ / หน้าแรกแบบง่าย) — วาดหน้าใหม่ทันทีให้เห็นผล
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t.matches || !t.matches('[data-look]')) return;
    var k = t.dataset.look, p = {}, on = t.checked;
    p[k] = on; t.disabled = true;
    S.api.lookSet(p).then(function () {
      me()[k === 'big' ? 'big_text' : 'simple_home'] = on;
      render();
      var box = $('[data-look="' + k + '"]'); if (box) box.focus();
      toast(k === 'big' ? (on ? 'ตัวหนังสือใหญ่ขึ้นแล้ว' : 'กลับเป็นตัวหนังสือปกติแล้ว')
        : (on ? 'เปิดหน้าแรกแบบง่ายแล้ว กด "บ้าน" เพื่อดู' : 'กลับเป็นหน้าแรกแบบเต็มแล้ว'));
    }).catch(function (x) { t.checked = !on; t.disabled = false; toast(G.FamData.thaiError(x), true); });
  });
  // คนที่จะได้รับเมื่อขอความช่วยเหลือ
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || f.id !== 'care-form') return;
    e.preventDefault();
    var btn = f.querySelector('[type=submit]'), ids = [].slice.call(f.querySelectorAll('[name=w]:checked')).map(function (x) { return x.value; });
    quiet(busy(btn, async function () {
      await S.api.careSet(ids); await Promise.all([helpLoad(), askLoad(), S.api.morning().then(function (m) { S.morning = m; })]); render();
      toast(ids.length ? 'บันทึกแล้ว' : 'บันทึกแล้ว จะบอกทุกคนในบ้าน');
    }));
  });
  // ถามก่อนโอน: ส่งรูปหน้าจอ
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || t.id !== 'ask-file') return;
    var fl = t.files && t.files[0], x = S.ask && S.ask.mine;
    t.value = '';
    if (!fl || !x) return;
    S.askUp = true; render();
    quiet(askImage(fl).then(function (d) { return S.api.askMore(x.id, { photo: d }); })
      .then(function () { return askLoad(); })
      .then(function () { toast('ส่งรูปแล้ว'); }, function (err) { toast(G.FamData.thaiError(err), true); throw err; })
      .finally(function () { S.askUp = false; render(); }));
  });
  // ถามก่อนโอน: ผู้ดูแลตั้งคำลับ + ใครเห็น + มุก
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || f.id !== 'ask-cfg-form') return;
    e.preventDefault();
    var err = f.querySelector('.err'), btn = f.querySelector('[type=submit]');
    var w = f.elements.word.value.replace(/\s+/g, ' ').trim();
    var lines = f.elements.tips.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    err.textContent = '';
    if (w && w.length < 2) { err.textContent = 'คำลับต้องยาวอย่างน้อย 2 ตัวอักษร'; return; }
    if (lines.length > 8) { err.textContent = 'มุกใส่ได้ไม่เกิน 8 ข้อ'; return; }
    var p = { viewers: [].slice.call(f.querySelectorAll('[name=v]:checked')).map(function (x) { return x.value; }),
      tips: lines.length && lines.join('\n') !== TIPS.join('\n') ? lines : null };
    if (w) p.word = w;
    quiet(busy(btn, async function () {
      await S.api.askCfg(p); S.askWord = null; await askLoad(); render();
      toast(w ? 'บันทึกคำลับแล้ว บอกคนในบ้านด้วยปากนะ' : 'บันทึกแล้ว');
    }).catch(function (x) { err.textContent = G.FamData.thaiError(x); }));
  });
  // ปุ่มแดง: กดค้าง 2 วินาที = ส่งเลย (ปล่อยก่อน / เลื่อนนิ้ว = ยกเลิก)
  function holdStop() { if (S.hold) { clearTimeout(S.hold.t); S.hold.b.classList.remove('holding'); S.hold = null; } }
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('[data-hold]');
    if (!b || b.disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    holdStop();
    b.classList.add('holding');
    S.hold = { b: b, t: setTimeout(function () {
      S.hold = null; b.classList.remove('holding'); b.dataset.fired = '1';
      if (navigator.vibrate) navigator.vibrate(200);
      quiet(helpGo(b));
    }, HOLD_MS) };
  });
  ['pointerup', 'pointercancel'].forEach(function (t) { document.addEventListener(t, holdStop); });
  document.addEventListener('pointerout', function (e) {
    if (S.hold && e.target.closest && e.target.closest('[data-hold]') === S.hold.b && !(e.relatedTarget && S.hold.b.contains(e.relatedTarget))) holdStop();
  });
  document.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('[data-hold]')) e.preventDefault(); });
  // ตั้งค่าสวัสดีตอนเช้า
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || f.id !== 'morning-form') return;
    e.preventDefault();
    var err = f.querySelector('.err'), btn = f.querySelector('[type=submit]');
    var p = { on: f.elements.on.checked, remind_at: f.elements.remind.value, alert_at: f.elements.alert.value,
      watchers: [].slice.call(f.querySelectorAll('[name=w]:checked')).map(function (x) { return x.value; }) };
    err.textContent = '';
    if (p.alert_at && p.alert_at <= p.remind_at) { err.textContent = 'เวลาบอกคนที่เลือก ต้องหลังเวลาเตือน'; return; }
    var first = !mornMe().set;
    quiet(busy(btn, async function () {
      await S.api.morningSet(p); await mornLoad(); render();
      toast(first && p.on ? 'เริ่มใช้แล้ว' : 'บันทึกแล้ว');
    }));
  });
  // ติ๊กเปิด / ปิดแจ้งเตือนแต่ละเรื่อง
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t.matches || !t.matches('[data-pref]')) return;
    var k = t.dataset.pref, p = {};
    p[k] = t.checked; t.disabled = true;
    S.api.prefsSet(p).then(function () {
      if (S.push) S.push[k] = t.checked;
      toast((t.checked ? 'เปิด' : 'ปิด') + 'แจ้งเตือนเรื่อง' + (k === 'debt' ? 'สมุดหนี้' : 'ตำแหน่ง') + 'แล้ว');
    }).catch(function (x) { t.checked = !t.checked; toast(G.FamData.thaiError(x), true); })
      .finally(function () { t.disabled = false; });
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
    if (document.visibilityState === 'hidden') { S.away = Date.now(); geoSync(); pollSync(); return; }
    if (S.lock.unlocked() && S.away && Date.now() - S.away > LOCK_AFTER) {
      S.away = 0; closeSheet(); S.lock.lock(); S.sess = null; S.info = null; S.debts = []; S.loc = null;
      geoSync(); pollSync();
      return paintUnlock();
    }
    if (S.sess && !S.pin && !sheet.open && Date.now() - (S.seen || 0) > 30000) { S.seen = Date.now(); reload(); }
    else { geoSync(); pollSync(); }
  });

  /* ── เริ่ม ──────────────────────────────────────────────────────────────── */
  (async function boot() {
    var cfg = G.FAMILY_CONFIG || {};
    var demo = /[?&]demo\b/.test(location.search) || !cfg.url || !cfg.anonKey;
    S.demo = demo;
    try { if (localStorage.getItem(keyOf('big')) === '1') document.documentElement.classList.add('big'); } catch (e) { /* ไม่เป็นไร */ }
    S.lock = G.FamLock(demo ? 'fam:demo:' : 'fam:');
    swStart();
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
