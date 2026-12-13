/* data.js — ที่เก็บข้อมูลของแอป
 * FamData.supa(cfg) = ของจริงบน Supabase · FamData.demo() = ทดลองในเครื่อง (localStorage)
 * ทั้งสองแบบมีคำสั่งชุดเดียวกัน หน้าแอปเรียกแบบไหนก็ได้
 */
(function (G) {
  'use strict';
  var SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';

  function thaiError(e) {
    var m = String((e && (e.message || e.error_description || e.msg)) || e || '');
    if (/Invalid login credentials/i.test(m)) return 'อีเมลหรือรหัสผ่านไม่ถูก';
    if (/already registered|already been registered|already exists/i.test(m)) return 'อีเมลนี้สมัครไว้แล้ว — กด "เข้าสู่ระบบ" แทน';
    if (/Password should be at least|password.*(short|characters)/i.test(m)) return 'รหัสผ่านต้องยาวอย่างน้อย 6 ตัว';
    if (/valid email|invalid format|Unable to validate email/i.test(m)) return 'อีเมลไม่ถูกรูปแบบ';
    if (/Email not confirmed/i.test(m)) return 'บัญชียังไม่ได้ยืนยันอีเมล';
    if (/anonymous sign-ins are disabled/i.test(m)) return 'ยังเข้าด้วยรหัสเชิญไม่ได้ — ผู้ดูแลต้องเปิด "Allow anonymous sign-ins" ใน Supabase ก่อน';
    if (/rate limit|too many/i.test(m)) return 'ลองบ่อยเกินไป รอสักครู่แล้วลองใหม่';
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return 'ต่อเน็ตไม่ได้ — เช็กสัญญาณแล้วลองใหม่';
    if (/JWT expired|invalid jwt/i.test(m)) return 'หมดเวลาเข้าสู่ระบบ — เข้าใหม่อีกครั้ง';
    if (/payload too large|exceeded the maximum/i.test(m)) return 'รูปใหญ่เกินไป';
    if (/[฀-๿]/.test(m)) return m; // ข้อความไทยจากกฎในฐานข้อมูล
    return 'ทำไม่สำเร็จ: ' + m;
  }
  function fail(e) { return new Error(thaiError(e)); }

  function rand(n) {
    var a = new Uint8Array(n || 12), s = '';
    (G.crypto || G.msCrypto).getRandomValues(a);
    for (var i = 0; i < a.length; i++) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[a[i] % 36];
    return s;
  }
  function uuid() {
    if (G.crypto && G.crypto.randomUUID) return G.crypto.randomUUID();
    var h = rand(32).replace(/[g-z]/g, function (c) { return (c.charCodeAt(0) % 16).toString(16); });
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20, 32);
  }

  /* ══ ของจริง — Supabase ══════════════════════════════════════════════════ */
  function loadSdk() {
    if (G.supabase && G.supabase.createClient) return Promise.resolve(G.supabase);
    return new Promise(function (ok, no) {
      var s = document.createElement('script');
      s.src = SDK;
      s.onload = function () { ok(G.supabase); };
      s.onerror = function () { no(fail('Failed to fetch')); };
      document.head.appendChild(s);
    });
  }

  // store = ที่เก็บบัญชีที่เข้ารหัสด้วยรหัส 6 หลัก (lock.js)
  async function supa(cfg, store) {
    var S = await loadSdk();
    var sb = S.createClient(cfg.url.replace(/\/$/, ''), cfg.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'fam:auth', storage: store },
    });
    async function check(r) { r = await r; if (!r || !r.ok) throw new Error((r && r.msg) || 'ทำไม่สำเร็จ'); return r; }
    async function rpc(fn, args) {
      var r = await sb.rpc(fn, args || {});
      if (r.error) throw fail(r.error);
      return r.data;
    }
    var slips = function () { return sb.storage.from('slips'); };
    return {
      demo: false,
      async session() {
        var r = await sb.auth.getSession();
        var s = r.data && r.data.session;
        return s ? { id: s.user.id, email: s.user.email || '' } : null;
      },
      // เข้าแบบไม่ใช้อีเมล (ใช้คู่กับรหัสเชิญ)
      async signInAnon() {
        var r = await sb.auth.signInAnonymously();
        if (r.error) throw fail(r.error);
      },
      invitePeek: function (code) { return check(rpc('fam_invite_peek', { p_code: code })); },
      redeem: function (code) { return check(rpc('fam_redeem', { p_code: code })); },
      invite: function (member) { return rpc('fam_invite', { p_member: member }); },
      inviteCancel: function (member) { return rpc('fam_invite_cancel', { p_member: member }); },
      onSignedOut(cb) { sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') cb(); }); },
      async signIn(email, pw) {
        var r = await sb.auth.signInWithPassword({ email: email, password: pw });
        if (r.error) throw fail(r.error);
      },
      async signUp(email, pw) {
        var r = await sb.auth.signUp({ email: email, password: pw });
        if (r.error) throw fail(r.error);
        if (!r.data.session) throw new Error('ระบบยังรอยืนยันอีเมล — ผู้ดูแลต้องปิด "Confirm email" ใน Supabase ก่อน (หรืออีเมลนี้สมัครไว้แล้ว ลองกดเข้าสู่ระบบ)');
      },
      async signOut() { try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* ไม่มีเน็ตก็ออกจากเครื่องได้ */ } },
      me: function () { return rpc('fam_me'); },
      claimFirst: function (name) { return rpc('fam_claim_first', { p_name: name }); },
      request: function (name) { return rpc('fam_request', { p_name: name }); },
      approve: function (uid, member, role) { return rpc('fam_approve', { p_user: uid, p_member: member || null, p_role: role || 'member' }); },
      reject: function (uid) { return rpc('fam_reject', { p_user: uid }); },
      addPerson: function (name) { return rpc('fam_add_person', { p_name: name }); },
      setMember: function (id, name, role, active) { return rpc('fam_member_set', { p_id: id, p_name: name, p_role: role, p_active: active }); },
      setMyName: function (name) { return rpc('fam_set_my_name', { p_name: name }); },
      async debts() {
        var r = await sb.from('debts').select('*, entries:debt_entries(*)').order('at');
        if (r.error) throw fail(r.error);
        return r.data || [];
      },
      saveDebt: function (p) { return rpc('fam_debt_save', { p: p }); },
      // ลบไฟล์สลิปก่อน (หลังลบหนี้แล้วสิทธิ์เปิดไฟล์จะหายไปด้วย)
      async deleteDebt(id, slipPaths) {
        if (slipPaths && slipPaths.length) await slips().remove(slipPaths);
        await rpc('fam_debt_delete', { p_id: id });
      },
      saveEntry: function (p) { return rpc('fam_entry_save', { p: p }); },
      async deleteEntry(id) {
        var slip = await rpc('fam_entry_delete', { p_id: id });
        if (slip) await slips().remove([slip]);
      },
      okEntry: function (id, on) { return rpc('fam_entry_ok', { p_id: id, p_on: !!on }); },
      async uploadSlip(debtId, blob) {
        var path = debtId + '/' + rand(16) + '.jpg';
        var r = await slips().upload(path, blob, { contentType: 'image/jpeg', upsert: false });
        if (r.error) throw fail(r.error);
        return path;
      },
      async slipUrl(path) {
        var r = await slips().createSignedUrl(path, 3600);
        if (r.error) throw fail(r.error);
        return r.data.signedUrl;
      },
      async removeSlips(paths) { if (paths && paths.length) await slips().remove(paths); },
    };
  }

  /* ══ ทดลอง — ข้อมูลอยู่ในเครื่องนี้ (ทำตามกฎเดียวกับฐานข้อมูลจริงแบบย่อ) ══════════ */
  var DKEY = 'fam:demo:v3';
  function demoSeed() {
    var ids = { me: uuid(), mom: uuid(), sis: uuid() }, m = { me: uuid(), mom: uuid(), sis: uuid() };
    var now = new Date(), y = now.getFullYear(), mo = now.getMonth();
    function day(back, d) { // เดือนย้อนหลัง back เดือน วันที่ d
      var t = new Date(y, mo - back, Math.min(d, 28));
      return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    }
    var debt = uuid(), at = new Date(y, mo - 9, 1).toISOString();
    var E = function (kind, amount, date, note, by, ok) {
      return { id: uuid(), debt_id: debt, kind: kind, amount: amount, on_date: date, note: note || '', slip: null,
        created_by: by, at: date + 'T12:00:00Z', ok_by: ok || null, ok_at: ok ? date + 'T13:00:00Z' : null };
    };
    return {
      session: ids.me,
      users: [{ id: ids.me, email: 'me@demo', pw: 'demo' }, { id: ids.mom, email: 'mom@demo', pw: 'demo' }, { id: ids.sis, email: 'sis@demo', pw: 'demo' }],
      members: [
        { id: m.me, user_id: ids.me, email: 'me@demo', name: 'พี่ต้น', role: 'admin', active: true, at: at },
        { id: m.mom, user_id: ids.mom, email: 'mom@demo', name: 'แม่', role: 'member', active: true, at: at },
        { id: m.sis, user_id: ids.sis, email: 'sis@demo', name: 'น้องเบียร์', role: 'member', active: true, at: at },
      ],
      requests: [],
      invites: [],
      debts: [{ id: debt, lender: m.mom, borrower: m.me, title: 'ค่าดาวน์รถ', plan_amount: 3000, plan_day: 25, note: '', closed: false, created_by: m.me, at: at }],
      entries: [
        E('borrow', 50000, day(9, 3), 'ดาวน์รถ', m.me, m.mom),
        E('repay', 3000, day(8, 25), 'งวดแรก', m.me, m.mom),
        E('repay', 3000, day(7, 25), '', m.me, m.mom),
        E('repay', 3000, day(6, 26), '', m.me, m.mom),
        E('borrow', 5000, day(5, 2), 'ค่าซ่อมรถ', m.mom, m.me),
        E('repay', 3000, day(5, 25), '', m.me, m.mom),
        E('repay', 2000, day(4, 25), 'เดือนนี้ช็อต', m.me, m.mom),
        E('repay', 3000, day(3, 24), '', m.me, m.mom),
        E('repay', 4000, day(2, 25), 'โบนัสนิดหน่อย', m.me, m.mom),
        E('repay', 3000, day(1, 25), '', m.me, m.mom),
        E('repay', 1500, day(0, 2), 'คืนก่อนครึ่งหนึ่ง', m.me, null),
      ],
      slips: {},
    };
  }

  function demo() {
    var D;
    try { D = JSON.parse(localStorage.getItem(DKEY) || 'null'); } catch (e) { D = null; }
    if (!D) D = demoSeed();
    function save() { try { localStorage.setItem(DKEY, JSON.stringify(D)); } catch (e) { throw new Error('เครื่องนี้เต็ม เก็บข้อมูลทดลองไม่ได้'); } }
    save();
    var wait = function (v) { return new Promise(function (ok) { setTimeout(function () { ok(v); }, 120); }); };
    var no = function (m) { return Promise.reject(new Error(m)); };
    function user() { return D.users.find(function (u) { return u.id === D.session; }) || null; }
    function meRow() { var u = user(); return u ? D.members.find(function (m) { return m.user_id === u.id; }) || null : null; }
    function mid() { var m = meRow(); return m && m.active ? m.id : null; }
    function admin() { var m = meRow(); return !!(m && m.active && m.role === 'admin'); }
    function debt(id) { return D.debts.find(function (d) { return d.id === id; }); }
    function party(id) { var d = debt(id), me = mid(); return !!(d && me && (d.lender === me || d.borrower === me)); }
    function clean(s, n) { return String(s == null ? '' : s).trim().slice(0, n); }
    function keepAdmin() {
      if (!D.members.some(function (m) { return m.role === 'admin' && m.active && m.user_id; })) throw new Error('ต้องเหลือผู้ดูแลที่ใช้งานอยู่อย่างน้อย 1 คน');
    }
    function copy(v) { return JSON.parse(JSON.stringify(v)); }

    return {
      demo: true,
      demoUsers: function () {
        return D.users.map(function (u) {
          var m = D.members.find(function (x) { return x.user_id === u.id; });
          return { id: u.id, name: m ? m.name : u.email, current: u.id === D.session };
        });
      },
      demoSwitch: function (uid) { D.session = uid; save(); return wait(); },
      demoReset: function () { localStorage.removeItem(DKEY); D = demoSeed(); save(); return wait(); },
      session: function () { var u = user(); return wait(u ? { id: u.id, email: u.email || '' } : null); },
      signInAnon: function () {
        var u = { id: uuid(), email: '', pw: null }; D.users.push(u); D.session = u.id; save(); return wait();
      },
      invite: function (member) {
        if (!admin()) return no('เฉพาะผู้ดูแล');
        var code = String(Math.floor(Math.random() * 1e6)).padStart(6, '0'), exp = new Date(Date.now() + 3 * 864e5).toISOString();
        D.invites = (D.invites || []).filter(function (i) { return i.member_id !== member; });
        D.invites.push({ member_id: member, code: code, expires_at: exp });
        save(); return wait({ code: code, expires_at: exp });
      },
      inviteCancel: function (member) {
        if (!admin()) return no('เฉพาะผู้ดูแล');
        D.invites = (D.invites || []).filter(function (i) { return i.member_id !== member; }); save(); return wait();
      },
      invitePeek: function (code) {
        code = String(code).replace(/\D/g, '');
        var i = (D.invites || []).find(function (x) { return x.code === code && x.expires_at > new Date().toISOString(); });
        var m = i && D.members.find(function (x) { return x.id === i.member_id; });
        return m ? wait({ ok: true, name: m.name }) : no('รหัสเชิญไม่ถูก หรือหมดอายุแล้ว');
      },
      redeem: function (code) {
        var u = user(); code = String(code).replace(/\D/g, '');
        if (!u) return no('ยังไม่ได้เข้าสู่ระบบ');
        var i = (D.invites || []).find(function (x) { return x.code === code && x.expires_at > new Date().toISOString(); });
        if (!i) return no('รหัสเชิญไม่ถูก หรือหมดอายุแล้ว');
        var m = D.members.find(function (x) { return x.id === i.member_id; });
        if (D.members.some(function (x) { return x.user_id === u.id && x !== m; })) return no('บัญชีนี้เป็นของคนอื่นในบ้านอยู่แล้ว — ออกจากระบบก่อน');
        m.user_id = u.id; m.email = u.email || ''; m.active = true;
        D.invites = D.invites.filter(function (x) { return x !== i; });
        D.requests = D.requests.filter(function (r) { return r.user_id !== u.id; });
        save(); return wait({ ok: true, name: m.name });
      },
      onSignedOut: function () {},
      signIn: function (email, pw) {
        var u = D.users.find(function (x) { return x.email === String(email).trim().toLowerCase(); });
        if (!u || u.pw !== pw) return no('อีเมลหรือรหัสผ่านไม่ถูก');
        D.session = u.id; save(); return wait();
      },
      signUp: function (email, pw) {
        email = String(email).trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+$/.test(email)) return no('อีเมลไม่ถูกรูปแบบ');
        if (String(pw).length < 6) return no('รหัสผ่านต้องยาวอย่างน้อย 6 ตัว');
        if (D.users.some(function (u) { return u.email === email; })) return no('อีเมลนี้สมัครไว้แล้ว — กด "เข้าสู่ระบบ" แทน');
        var u = { id: uuid(), email: email, pw: pw }; D.users.push(u); D.session = u.id; save(); return wait();
      },
      signOut: function () { D.session = null; save(); return wait(); },
      me: function () {
        var u = user(), m = meRow(), isAdmin = admin();
        return wait(copy({
          empty: D.members.length === 0,
          me: m,
          request: u ? D.requests.find(function (r) { return r.user_id === u.id; }) || null : null,
          members: m && m.active ? D.members.map(function (x) {
            var inv = isAdmin && (D.invites || []).find(function (i) { return i.member_id === x.id && i.expires_at > new Date().toISOString(); });
            return { id: x.id, name: x.name, role: x.role, active: x.active, linked: !!x.user_id, email: isAdmin ? x.email : null,
              invite_until: inv ? inv.expires_at : null };
          }) : [],
          requests: isAdmin ? D.requests : [],
        }));
      },
      claimFirst: function (name) {
        var u = user(); name = clean(name, 40);
        if (!u) return no('ยังไม่ได้เข้าสู่ระบบ');
        if (!name) return no('ใส่ชื่อก่อน');
        if (!u.email) return no('ผู้ดูแลคนแรกต้องเข้าด้วยอีเมล (ไว้กู้บัญชีตอนเปลี่ยนเครื่อง)');
        if (D.members.length) return no('บ้านนี้มีผู้ดูแลแล้ว — กดขอเข้าบ้านแทน');
        D.members.push({ id: uuid(), user_id: u.id, email: u.email, name: name, role: 'admin', active: true, at: new Date().toISOString() });
        save(); return wait();
      },
      request: function (name) {
        var u = user(); name = clean(name, 40);
        if (!u) return no('ยังไม่ได้เข้าสู่ระบบ');
        if (!u.email) return no('ขอรหัสเชิญจากผู้ดูแลในบ้านแทน');
        if (!name) return no('ใส่ชื่อก่อน');
        D.requests = D.requests.filter(function (r) { return r.user_id !== u.id; });
        D.requests.push({ user_id: u.id, email: u.email, name: name, at: new Date().toISOString() });
        save(); return wait();
      },
      approve: function (uid, member, role) {
        if (!admin()) return no('เฉพาะผู้ดูแล');
        var r = D.requests.find(function (x) { return x.user_id === uid; });
        if (!r) return no('ไม่พบคำขอนี้ (อาจรับไปแล้ว)');
        if (member && member === mid()) return no('ผูกกับชื่อของตัวเองไม่ได้');
        if (member) {
          var m = D.members.find(function (x) { return x.id === member; });
          if (!m) return no('ไม่พบชื่อนี้ในบ้าน');
          m.user_id = r.user_id; m.email = r.email; m.active = true; m.role = role || 'member';
        } else {
          D.members.push({ id: uuid(), user_id: r.user_id, email: r.email, name: r.name, role: role || 'member', active: true, at: new Date().toISOString() });
        }
        D.requests = D.requests.filter(function (x) { return x !== r; });
        save(); return wait();
      },
      reject: function (uid) {
        if (!admin()) return no('เฉพาะผู้ดูแล');
        D.requests = D.requests.filter(function (x) { return x.user_id !== uid; }); save(); return wait();
      },
      addPerson: function (name) {
        if (!admin()) return no('เฉพาะผู้ดูแล');
        name = clean(name, 40); if (!name) return no('ใส่ชื่อก่อน');
        var id = uuid();
        D.members.push({ id: id, user_id: null, email: '', name: name, role: 'member', active: true, at: new Date().toISOString() });
        save(); return wait(id);
      },
      setMember: function (id, name, role, active) {
        if (!admin()) return no('เฉพาะผู้ดูแล');
        name = clean(name, 40); if (!name) return no('ใส่ชื่อก่อน');
        var m = D.members.find(function (x) { return x.id === id; });
        if (!m) return no('ไม่พบชื่อนี้ในบ้าน');
        var old = copy(m);
        m.name = name; m.role = role; m.active = active !== false;
        try { keepAdmin(); } catch (e) { Object.assign(m, old); return no(e.message); }
        save(); return wait();
      },
      setMyName: function (name) {
        var m = meRow(); name = clean(name, 40);
        if (!m || !m.active) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!name) return no('ใส่ชื่อก่อน');
        m.name = name; save(); return wait();
      },
      debts: function () {
        var me = mid();
        return wait(copy(D.debts.filter(function (d) { return me && (d.lender === me || d.borrower === me); }).map(function (d) {
          return Object.assign({}, d, { entries: D.entries.filter(function (e) { return e.debt_id === d.id; }) });
        })));
      },
      saveDebt: function (p) {
        var me = mid(), plan = Number(p.plan_amount) > 0 ? Math.round(Number(p.plan_amount) * 100) / 100 : null;
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!p.id) {
          var other = D.members.find(function (x) { return x.id === p.other && x.active; });
          if (!other || other.id === me) return no('เลือกคนที่ยืมด้วยก่อน');
          if (p.i_am !== 'borrower' && p.i_am !== 'lender') return no('เลือกก่อนว่าเราเป็นคนยืมหรือคนให้ยืม');
          var id = uuid();
          D.debts.push({ id: id, lender: p.i_am === 'borrower' ? other.id : me, borrower: p.i_am === 'borrower' ? me : other.id,
            title: clean(p.title, 60), plan_amount: plan, plan_day: p.plan_day ? Number(p.plan_day) : null,
            note: clean(p.note, 300), closed: false, created_by: me, at: new Date().toISOString() });
          if (Number(p.first_amount) > 0) {
            var dt = p.first_date || new Date().toISOString().slice(0, 10);
            D.entries.push({ id: uuid(), debt_id: id, kind: 'borrow', amount: Math.round(Number(p.first_amount) * 100) / 100,
              on_date: dt, note: clean(p.first_note, 200), slip: null, created_by: me, at: new Date().toISOString(), ok_by: null, ok_at: null });
          }
          save(); return wait(id);
        }
        if (!party(p.id)) return no('ไม่พบหนี้ก้อนนี้');
        var d = debt(p.id);
        d.title = clean(p.title, 60); d.plan_amount = plan; d.plan_day = p.plan_day ? Number(p.plan_day) : null;
        d.note = clean(p.note, 300); d.closed = !!p.closed;
        save(); return wait(d.id);
      },
      deleteDebt: function (id) {
        var d = debt(id);
        if (!d || d.created_by !== mid()) return no('ลบได้เฉพาะคนที่สร้างหนี้ก้อนนี้');
        D.entries.filter(function (e) { return e.debt_id === id && e.slip; }).forEach(function (e) { delete D.slips[e.slip]; });
        D.entries = D.entries.filter(function (e) { return e.debt_id !== id; });
        D.debts = D.debts.filter(function (x) { return x.id !== id; });
        save(); return wait();
      },
      saveEntry: function (p) {
        var me = mid(), amt = Math.round(Number(p.amount) * 100) / 100, e = null;
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (p.kind !== 'borrow' && p.kind !== 'repay') return no('เลือกว่ายืมหรือคืน');
        if (!(amt > 0)) return no('ใส่จำนวนเงินมากกว่า 0');
        if (!p.on_date) return no('ใส่วันที่');
        if (p.id) { e = D.entries.find(function (x) { return x.id === p.id; }); if (!e) return no('ไม่พบรายการนี้'); }
        var debtId = e ? e.debt_id : p.debt_id;
        if (!party(debtId)) return no('ไม่พบหนี้ก้อนนี้');
        if (!e) {
          var id = uuid();
          D.entries.push({ id: id, debt_id: debtId, kind: p.kind, amount: amt, on_date: p.on_date, note: clean(p.note, 200),
            slip: p.slip || null, created_by: me, at: new Date().toISOString(), ok_by: null, ok_at: null });
          save(); return wait(id);
        }
        if (e.created_by !== me) return no('แก้ได้เฉพาะคนที่จดรายการนี้');
        if (e.ok_at) return no('อีกฝ่ายยืนยันแล้ว — ให้เขากดยกเลิกยืนยันก่อนจึงแก้ได้');
        e.kind = p.kind; e.amount = amt; e.on_date = p.on_date; e.note = clean(p.note, 200); e.slip = p.slip || null;
        save(); return wait(e.id);
      },
      deleteEntry: function (id) {
        var e = D.entries.find(function (x) { return x.id === id; });
        if (!e || !party(e.debt_id)) return no('ไม่พบรายการนี้');
        if (e.created_by !== mid()) return no('ลบได้เฉพาะคนที่จดรายการนี้');
        if (e.ok_at) return no('อีกฝ่ายยืนยันแล้ว — ให้เขากดยกเลิกยืนยันก่อนจึงลบได้');
        if (e.slip) delete D.slips[e.slip];
        D.entries = D.entries.filter(function (x) { return x !== e; }); save(); return wait();
      },
      okEntry: function (id, on) {
        var e = D.entries.find(function (x) { return x.id === id; }), me = mid();
        if (!e || !party(e.debt_id)) return no('ไม่พบรายการนี้');
        if (e.created_by === me) return no('ยืนยันรายการที่ตัวเองจดไม่ได้ — ให้อีกฝ่ายกด');
        if (on) { e.ok_by = me; e.ok_at = new Date().toISOString(); }
        else { if (e.ok_by !== me) return no('ยกเลิกได้เฉพาะคนที่กดยืนยัน'); e.ok_by = null; e.ok_at = null; }
        save(); return wait();
      },
      uploadSlip: function (debtId, blob) {
        return new Promise(function (ok, bad) {
          var r = new FileReader();
          r.onload = function () {
            var path = debtId + '/' + rand(16) + '.jpg';
            D.slips[path] = r.result;
            try { save(); ok(path); } catch (e) { delete D.slips[path]; bad(e); }
          };
          r.onerror = function () { bad(new Error('อ่านรูปไม่ได้')); };
          r.readAsDataURL(blob);
        });
      },
      slipUrl: function (path) { return D.slips[path] ? wait(D.slips[path]) : no('ไม่พบรูปนี้'); },
      removeSlips: function (paths) { (paths || []).forEach(function (p) { delete D.slips[p]; }); save(); return wait(); },
    };
  }

  G.FamData = { supa: supa, demo: demo, thaiError: thaiError };
})(window);
