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
      // หน้าตาแอป + เบอร์โทร — member ว่าง = ของตัวเอง / ใส่ = ผู้ดูแลตั้งให้ (เปลี่ยนเบอร์คนอื่นไม่ได้)
      lookSet: function (p, member) { return rpc('fam_look_set', member ? { p: p, p_member: member } : { p: p }); },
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
      // ตำแหน่ง
      locMe: function () { return rpc('fam_loc_me'); },
      locList: function () { return rpc('fam_loc_list'); },
      locShare: function (p) { return rpc('fam_loc_share', { p: p }); },
      locUpdate: function (p) { return rpc('fam_loc_update', { p: p }); },
      locPing: function (to) { return rpc('fam_loc_ping', { p_to: to }); },
      placeSave: function (p) { return rpc('fam_place_save', { p: p }); },
      placeDelete: function (id) { return rpc('fam_place_delete', { p_id: id }); },
      // แจ้งเตือน
      pushKey: function () { return rpc('fam_push_key'); },
      pushStatus: function () { return rpc('fam_push_status'); },
      pushSave: function (p) { return rpc('fam_push_save', { p: p }); },
      pushDelete: function (endpoint) { return rpc('fam_push_delete', { p_endpoint: endpoint }); },
      prefsSet: function (p) { return rpc('fam_prefs_set', { p: p }); },
      pushTest: function () { return rpc('fam_push_test'); },
      // พร้อมเพย์
      payList: function () { return rpc('fam_pay_list'); },
      paySet: function (v) { return rpc('fam_pay_set', { p_value: v }); },
      // สวัสดีตอนเช้า (C7)
      morning: function () { return rpc('fam_morning'); },
      morningSend: function (mood) { return rpc('fam_morning_send', { p_mood: mood }); },
      morningSeen: function (member) { return rpc('fam_morning_seen', { p_member: member }); },
      morningSet: function (p) { return rpc('fam_morning_set', { p: p }); },
      // ขอความช่วยเหลือ (C28)
      help: function () { return rpc('fam_help'); },
      helpSend: function () { return rpc('fam_help_send'); },
      helpLoc: function (p) { return rpc('fam_help_loc', { p: p }); },
      helpReply: function (call, kind) { return rpc('fam_help_reply', { p_call: call, p_kind: kind }); },
      helpClose: function (call, how) { return rpc('fam_help_close', { p_call: call, p_how: how }); },
      careSet: function (ids) { return rpc('fam_care_set', { p_ids: ids }); },
      // ถามก่อนโอน (C26)
      ask: function () { return rpc('fam_ask'); },
      askSend: function (p) { return rpc('fam_ask_send', { p: p || {} }); },
      askMore: function (call, p) { return rpc('fam_ask_more', { p_call: call, p: p }); },
      askPhoto: function (call) { return rpc('fam_ask_photo', { p_call: call }); },
      askReply: function (call, kind) { return rpc('fam_ask_reply', { p_call: call, p_kind: kind }); },
      askClose: function (call, how) { return rpc('fam_ask_close', { p_call: call, p_how: how }); },
      askWord: function () { return rpc('fam_ask_word'); },
      askCfg: function (p) { return rpc('fam_ask_cfg', { p: p }); },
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
    // หน้าตาแอป (C6): แม่ในโหมดทดลองเปิดตัวหนังสือใหญ่ + หน้าแรกแบบง่ายไว้ · ลูกใส่เบอร์ปลอม (โทรไม่ติดใคร)
    if (!D.lookV) {
      D.lookV = 1;
      D.members.forEach(function (m) {
        m.big_text = m.name === 'แม่'; m.simple_home = m.name === 'แม่';
        m.phone = m.name === 'พี่ต้น' ? '0000000000' : m.name === 'น้องเบียร์' ? '0000000001' : null;
      });
      save();
    }
    // สวัสดีตอนเช้า (C7): แม่เปิดใช้ ให้พี่ต้น + น้องเบียร์รู้ · 2 สัปดาห์ที่ผ่านมาส่งเกือบทุกวัน · วันนี้ยังไม่ส่ง
    function bkkDay(t) { return new Date((t == null ? Date.now() : t) + 7 * 3600000).toISOString().slice(0, 10); }
    function morn() {
      if (!D.morning) {
        var M = D.morning = { cfg: {}, watchers: [], checkins: [], seen: [] };
        var by = function (n) { return D.members.find(function (m) { return m.name === n; }); };
        var mom = by('แม่');
        if (mom) {
          M.cfg[mom.id] = { enabled: true, remind_at: '10:00', alert_at: '18:00' };
          [by('พี่ต้น'), by('น้องเบียร์')].forEach(function (w) { if (w && w.user_id) M.watchers.push({ member_id: mom.id, watcher_id: w.id }); });
          for (var i = 13; i >= 1; i--) {
            if (i === 6 || i === 10) continue;                         // วันที่ลืมส่ง
            var d = bkkDay(Date.now() - i * 864e5);
            M.checkins.push({ member_id: mom.id, day: d, mood: i === 3 ? 'tired' : 'good',
              at: d + 'T0' + (6 + (i % 3)) + ':' + String(10 + i * 3).slice(-2) + ':00+07:00' });
          }
        }
        save();
      }
      return D.morning;
    }
    function watcherOf(owner, viewer) {
      return active(owner) && active(viewer) && morn().watchers.some(function (w) { return w.member_id === owner && w.watcher_id === viewer; });
    }
    function mornOn(id) { var c = morn().cfg[id]; return !!(c && c.enabled); }
    // ขอความช่วยเหลือ (C28): รายชื่อคนที่เลือกใช้ชุดเดียวกับสวัสดีตอนเช้า · ไม่เลือกใคร = ทุกคนในบ้านที่มีบัญชี
    function helps() { if (!D.help) { D.help = { calls: [], replies: [] }; save(); } return D.help; }
    function careIds(id) {
      var w = morn().watchers.filter(function (x) { return x.member_id === id && D.members.some(function (m) { return m.id === x.watcher_id && m.active && m.user_id; }); })
        .map(function (x) { return x.watcher_id; });
      return w.length ? w : D.members.filter(function (m) { return m.id !== id && m.active && m.user_id; }).map(function (m) { return m.id; });
    }
    function openCall(id) { return helps().calls.find(function (c) { return c.id === id && !c.closed_at; }); }
    // ถามก่อนโอน (C26): ผู้รับชุดเดียวกับขอความช่วยเหลือ · คำลับตัวอย่าง ให้ทุกคนที่มีบัญชีเห็น · มุกใช้แบบตั้งต้นในแอป
    function asks() {
      if (!D.ask) {
        D.ask = { calls: [], replies: [], photos: {}, cfg: { word: 'ข้าวเหนียวมะม่วง', tips: null },
          viewers: D.members.filter(function (m) { return m.active && m.user_id; }).map(function (m) { return m.id; }) };
        save();
      }
      return D.ask;
    }
    function openAsk(id) { return asks().calls.find(function (c) { return c.id === id && !c.closed_at; }); }
    function wordOk() { var me = mid(); return !!me && (admin() || asks().viewers.indexOf(me) >= 0); }
    function pays() {
      if (!D.pay) {
        D.pay = {};
        var mom = D.members.find(function (m) { return m.name === 'แม่'; });
        if (mom) D.pay[mom.id] = { kind: 'phone', value: '0000000000' };
        save();
      }
      return D.pay;
    }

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
              phone: x.active ? x.phone || null : null,
              big: isAdmin ? !!x.big_text : null, simple: isAdmin ? !!x.simple_home : null,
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
      lookSet: function (p, member) {
        var me = mid();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!p || typeof p !== 'object' || Array.isArray(p)) return no('ข้อมูลไม่ถูกต้อง');
        var id = member || me;
        if (id !== me) {
          if (!admin()) return no('เฉพาะผู้ดูแล');
          if ('phone' in p) return no('เบอร์โทรต้องให้เจ้าตัวใส่เอง');
        }
        var m = D.members.find(function (x) { return x.id === id; });
        if (!m) return no('ไม่พบชื่อนี้ในบ้าน');
        var ph;
        if ('phone' in p) {
          ph = String(p.phone == null ? '' : p.phone).replace(/[^0-9]/g, '');
          if (ph && !/^0[0-9]{8,9}$/.test(ph)) return no('เบอร์โทรต้องมี 9–10 หลัก ขึ้นต้นด้วย 0');
        }
        if ('big' in p) m.big_text = !!p.big;
        if ('simple' in p) m.simple_home = !!p.simple;
        if ('phone' in p) m.phone = ph || null;
        save(); return wait();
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

      // ── ตำแหน่ง (กฎเดียวกับ fam_loc_* ในฐานข้อมูล) ──
      locMe: function () {
        var me = mid();
        if (!me) return wait(null);
        var L = loc(), s = L.share[me] || {}, p = L.pos[me];
        return wait(copy({
          sharing: !!s.sharing,
          paused_until: s.paused_until && s.paused_until > iso() ? s.paused_until : null,
          viewers: L.viewers.filter(function (v) { return v.member_id === me && active(v.viewer_id); })
            .map(function (v) { return { id: v.viewer_id, seen_at: v.seen_at || null }; }),
          loc: p ? Object.assign({}, p, { place: placeOf(me, p.lat, p.lng) }) : null,
          places: L.places.filter(function (x) { return x.owner_id === me; }),
          pings: pingsFor(me),
        }));
      },
      locList: function () {
        var me = mid();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        var L = loc(), now = iso();
        L.viewers.forEach(function (v) { if (v.viewer_id === me && locOn(v.member_id)) v.seen_at = now; });
        save();
        var others = D.members.filter(function (m) { return m.id !== me && m.active && m.user_id; });
        return wait(copy({
          people: others.filter(function (m) { return canSee(m.id, me); }).map(function (m) {
            var p = L.pos[m.id] || {};
            return { id: m.id, lat: p.lat, lng: p.lng, acc: p.acc, at: p.at, status: p.status, status_at: p.status_at,
              place: p.lat != null ? placeOf(m.id, p.lat, p.lng) : null };
          }),
          others: others.filter(function (m) { return !canSee(m.id, me); }).map(function (m) { return m.id; }),
        }));
      },
      locShare: function (p) {
        var me = mid();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        var L = loc(), s = L.share[me] = L.share[me] || { sharing: false, paused_until: null };
        if (p.viewers) {
          var ok = p.viewers.filter(function (id) { return id !== me && D.members.some(function (m) { return m.id === id && m.active && m.user_id; }); });
          var keep = L.viewers.filter(function (v) { return v.member_id !== me || ok.indexOf(v.viewer_id) >= 0; });
          ok.forEach(function (id) { if (!keep.some(function (v) { return v.member_id === me && v.viewer_id === id; })) keep.push({ member_id: me, viewer_id: id, seen_at: null }); });
          L.viewers = keep;
        }
        if ('sharing' in p) { s.sharing = !!p.sharing; s.paused_until = null; if (!s.sharing) delete L.pos[me]; }
        if ('pause_minutes' in p) {
          var mins = Math.min(Math.max(+p.pause_minutes || 0, 0), 1440);
          s.paused_until = mins ? new Date(Date.now() + mins * 60000).toISOString() : null;
          if (mins) delete L.pos[me];
        }
        save(); return wait();
      },
      locUpdate: function (p) {
        var me = mid();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!locOn(me)) return no('ยังไม่ได้เปิดแชร์ตำแหน่ง');
        if (!(Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180)) return no('ตำแหน่งไม่ถูกต้อง');
        var L = loc(), prev = L.pos[me], now = Date.now(), told = 0;
        if (prev && !p.status && !p.reply && now - Date.parse(prev.at) < 10000) return wait({ saved: false, told: 0 });
        var fresh = p.status && !(prev && prev.status === p.status && now - Date.parse(prev.status_at) < 120000);
        L.pos[me] = { lat: +p.lat, lng: +p.lng, acc: p.acc == null ? null : Math.min(+p.acc, 100000), at: iso(),
          status: p.status || (prev && prev.status) || null, status_at: p.status ? iso() : (prev && prev.status_at) || null };
        if (fresh) told += L.viewers.filter(function (v) { return v.member_id === me && active(v.viewer_id); }).length;
        if (p.reply) {
          var asked = {};
          L.pings.forEach(function (x) {
            if (x.to_id === me && !x.answered_at && now - Date.parse(x.at) < 7200000 && canSee(me, x.from_id)) asked[x.from_id] = 1;
            if (x.to_id === me && !x.answered_at) x.answered_at = iso();
          });
          told += Object.keys(asked).length;
        }
        save(); return wait({ saved: true, told: told });
      },
      locPing: function (to) {
        var me = mid();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!to || to === me || !D.members.some(function (m) { return m.id === to && m.active && m.user_id; })) return no('ขอตำแหน่งคนนี้ไม่ได้');
        var L = loc();
        if (L.pings.some(function (x) { return x.from_id === me && x.to_id === to && Date.now() - Date.parse(x.at) < 300000; })) return no('เพิ่งขอไป รอสัก 5 นาทีค่อยขออีกครั้ง');
        L.pings.push({ from_id: me, to_id: to, at: iso(), answered_at: null });
        save(); return wait();
      },
      placeSave: function (p) {
        var me = mid(), name = clean(p.name, 30), r = p.radius == null || p.radius === '' ? 200 : +p.radius;
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!name) return no('ตั้งชื่อที่ก่อน เช่น บ้าน');
        if (!(r >= 50 && r <= 2000)) return no('รัศมีต้องอยู่ระหว่าง 50–2,000 เมตร');
        var L = loc(), x;
        if (p.id) {
          x = L.places.find(function (y) { return y.id === p.id && y.owner_id === me; });
          if (!x) return no('ไม่พบที่นี้');
        } else {
          if (p.lat == null) return no('ยังไม่มีตำแหน่ง');
          if (L.places.filter(function (y) { return y.owner_id === me; }).length >= 20) return no('มีที่ประจำครบ 20 ที่แล้ว');
          x = { id: uuid(), owner_id: me, at: iso() }; L.places.push(x);
        }
        x.name = name; x.radius = r;
        if (p.lat != null) { x.lat = +p.lat; x.lng = +p.lng; }
        save(); return wait(x.id);
      },
      placeDelete: function (id) {
        var L = loc(), n = L.places.length, me = mid();
        L.places = L.places.filter(function (y) { return !(y.id === id && y.owner_id === me); });
        if (L.places.length === n) return no('ไม่พบที่นี้');
        save(); return wait();
      },
      // ── แจ้งเตือน (โหมดทดลองไม่ส่งจริง) ──
      pushKey: function () { return wait('demo'); },
      pushStatus: function () {
        var me = mid(), L = loc(), pr = L.prefs[me] || {};
        return wait(me ? { ready: true, devices: L.subs[me] ? 1 : 0, debt: pr.debt !== false, loc: pr.loc !== false } : null);
      },
      pushSave: function () { loc().subs[mid()] = 1; save(); return wait(); },
      pushDelete: function () { delete loc().subs[mid()]; save(); return wait(); },
      prefsSet: function (p) {
        var L = loc(), me = mid(), pr = L.prefs[me] = L.prefs[me] || {};
        if ('debt' in p) pr.debt = !!p.debt;
        if ('loc' in p) pr.loc = !!p.loc;
        save(); return wait();
      },
      pushTest: function () { return wait(!!loc().subs[mid()]); },
      // พร้อมเพย์ — แม่ในโหมดทดลองใช้เลขปลอม 000-000-0000 (ไม่มีบัญชีจริง โอนไม่ได้)
      payList: function () {
        var me = mid(), P = pays();
        if (!me) return wait(null);
        var lenders = {};
        D.debts.forEach(function (d) {
          var l = D.members.find(function (x) { return x.id === d.lender && x.active; });
          if (d.borrower === me && !d.closed && l && P[l.id]) lenders[l.id] = P[l.id];
        });
        return wait(copy({ me: P[me] || null, lenders: lenders }));
      },
      paySet: function (v) {
        var me = mid(), P = pays();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!G.FamPay.digits(v)) { delete P[me]; save(); return wait(null); }
        var r = G.FamPay.parse(v);
        if (r.error) return no(r.error);
        P[me] = { kind: r.kind, value: r.value }; save(); return wait(copy(P[me]));
      },
      morning: function () {
        var me = mid(), M = morn(), day = bkkDay();
        if (!me) return wait(null);
        var c = M.cfg[me];
        var todayOf = function (id) { var k = M.checkins.find(function (x) { return x.member_id === id && x.day === day; }); return k ? { mood: k.mood, at: k.at } : null; };
        var days = function (id) {
          var from = bkkDay(Date.now() - 13 * 864e5);
          return M.checkins.filter(function (x) { return x.member_id === id && x.day >= from; })
            .sort(function (a, b) { return a.day < b.day ? -1 : 1; }).map(function (x) { return { day: x.day, mood: x.mood }; });
        };
        return wait(copy({
          day: day,
          me: { on: !!(c && c.enabled), set: !!c, remind_at: c ? c.remind_at : '10:00', alert_at: c ? c.alert_at : '18:00',
            watchers: M.watchers.filter(function (w) { return w.member_id === me; }).map(function (w) { return w.watcher_id; }),
            today: todayOf(me),
            seen: M.seen.filter(function (s) { return s.member_id === me && s.day === day && watcherOf(me, s.viewer_id); }).map(function (s) { return { id: s.viewer_id, at: s.at }; }),
            days: days(me) },
          watch: Object.keys(M.cfg).filter(function (id) { return M.cfg[id].enabled && watcherOf(id, me); }).map(function (id) {
            return { id: id, remind_at: M.cfg[id].remind_at, today: todayOf(id),
              seen: M.seen.some(function (s) { return s.member_id === id && s.day === day && s.viewer_id === me; }), days: days(id) };
          }),
        }));
      },
      morningSend: function (mood) {
        var me = mid(), M = morn(), day = bkkDay();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (['good', 'tired', 'unwell'].indexOf(mood) < 0) return no('เลือกความรู้สึกก่อน');
        var k = M.checkins.find(function (x) { return x.member_id === me && x.day === day; });
        if (k) { k.mood = mood; k.at = iso(); } else M.checkins.push({ member_id: me, day: day, mood: mood, at: iso() });
        save(); return wait({ day: day, mood: mood, at: iso() });
      },
      morningSeen: function (member) {
        var me = mid(), M = morn(), day = bkkDay();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!watcherOf(member, me) || !mornOn(member)) return no('ไม่พบ');
        if (!M.checkins.some(function (x) { return x.member_id === member && x.day === day; })) return no('วันนี้ยังไม่ได้ส่งสวัสดี');
        if (!M.seen.some(function (s) { return s.member_id === member && s.day === day && s.viewer_id === me; }))
          M.seen.push({ member_id: member, day: day, viewer_id: me, at: iso() });
        save(); return wait();
      },
      help: function () {
        var me = mid(), H = helps();
        if (!me) return wait(null);
        var reps = function (c) { return H.replies.filter(function (r) { return r.call_id === c.id; }).map(function (r) { return { id: r.member_id, kind: r.kind, at: r.at }; }); };
        var mine = H.calls.find(function (c) { return c.member_id === me && !c.closed_at; });
        return wait(copy({
          to: careIds(me), chosen: morn().watchers.some(function (w) { return w.member_id === me; }),
          mine: mine ? { id: mine.id, at: mine.at, to: mine.to_ids, loc: mine.lat != null, acc: mine.acc, loc_at: mine.loc_at, replies: reps(mine) } : null,
          calls: H.calls.filter(function (c) { return !c.closed_at && c.to_ids.indexOf(me) >= 0 && active(c.member_id); }).map(function (c) {
            return { id: c.id, member: c.member_id, at: c.at, lat: c.lat, lng: c.lng, acc: c.acc, loc_at: c.loc_at,
              place: c.lat != null && D.loc ? placeOf(c.member_id, c.lat, c.lng) : null, replies: reps(c) };
          }),
        }));
      },
      helpSend: function () {
        var me = mid(), H = helps();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        var c = H.calls.find(function (x) { return x.member_id === me && !x.closed_at; });
        if (c) {
          if (Date.now() - Date.parse(c.pinged_at) < 60000) return wait({ id: c.id, to: c.to_ids, again: true, sent: false });
          c.pinged_at = iso(); save(); return wait({ id: c.id, to: c.to_ids, again: true, sent: true });
        }
        c = { id: 'h' + Date.now().toString(36), member_id: me, to_ids: careIds(me), at: iso(), pinged_at: iso(), lat: null, lng: null, acc: null, loc_at: null, closed_at: null };
        H.calls.push(c); save();
        return wait({ id: c.id, to: c.to_ids, again: false, sent: true });
      },
      helpLoc: function (p) {
        var me = mid(), c = helps().calls.find(function (x) { return x.member_id === me && !x.closed_at; });
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!p || typeof p.lat !== 'number' || typeof p.lng !== 'number' || Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180) return no('ตำแหน่งไม่ถูกต้อง');
        if (!c) return no('ไม่มีเรื่องที่เปิดอยู่');
        c.lat = p.lat; c.lng = p.lng; c.acc = typeof p.acc === 'number' ? p.acc : null; c.loc_at = iso(); save(); return wait();
      },
      helpReply: function (call, kind) {
        var me = mid(), H = helps(), c = openCall(call);
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (kind !== 'going' && kind !== 'called') return no('ข้อมูลไม่ถูกต้อง');
        if (!c || c.to_ids.indexOf(me) < 0) return no('ไม่พบ หรือเรื่องนี้ปิดไปแล้ว');
        var r = H.replies.find(function (x) { return x.call_id === call && x.member_id === me; });
        if (r) { r.kind = kind; r.at = iso(); } else H.replies.push({ call_id: call, member_id: me, kind: kind, at: iso() });
        save(); return wait();
      },
      helpClose: function (call, how) {
        var me = mid(), c = openCall(call);
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!c || (c.member_id !== me && c.to_ids.indexOf(me) < 0)) return no('ไม่พบ หรือเรื่องนี้ปิดไปแล้ว');
        if ((how !== 'ok' && how !== 'mistake') || (how === 'mistake' && c.member_id !== me)) return no('ข้อมูลไม่ถูกต้อง');
        c.closed_at = iso(); c.closed_by = me; c.closed_how = how; c.lat = c.lng = c.acc = null; save(); return wait();
      },
      ask: function () {
        var me = mid(), A = asks();
        if (!me) return wait(null);
        var reps = function (c) { return A.replies.filter(function (r) { return r.call_id === c.id; }).map(function (r) { return { id: r.member_id, kind: r.kind, at: r.at }; }); };
        var row = function (c) { return { id: c.id, at: c.at, kind: c.kind, note: c.note, photo: !!A.photos[c.id], replies: reps(c) }; };
        var mine = A.calls.find(function (c) { return c.member_id === me && !c.closed_at; });
        return wait(copy({
          to: careIds(me), chosen: morn().watchers.some(function (w) { return w.member_id === me; }),
          mine: mine ? Object.assign(row(mine), { to: mine.to_ids }) : null,
          calls: A.calls.filter(function (c) { return !c.closed_at && c.to_ids.indexOf(me) >= 0 && active(c.member_id); })
            .sort(function (a, b) { return a.at < b.at ? 1 : -1; }).map(function (c) { return Object.assign(row(c), { member: c.member_id }); }),
          word: { set: !!A.cfg.word, see: wordOk() },
          tips: A.cfg.tips,
          viewers: admin() ? A.viewers.slice().sort() : null,
        }));
      },
      askSend: function (p) {
        var me = mid(), A = asks();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        var c = A.calls.find(function (x) { return x.member_id === me && !x.closed_at; });
        if (c) {
          if (Date.now() - Date.parse(c.pinged_at) < 60000) return wait({ id: c.id, to: c.to_ids, again: true, sent: false });
          c.pinged_at = iso(); save(); return wait({ id: c.id, to: c.to_ids, again: true, sent: true });
        }
        if (!p || ['official', 'kin', 'link', 'app', 'other'].indexOf(p.kind) < 0) return no('เลือกก่อนว่าเป็นแบบไหน');
        c = { id: 'a' + Date.now().toString(36), member_id: me, kind: p.kind, note: '', to_ids: careIds(me), at: iso(), pinged_at: iso(), closed_at: null };
        A.calls.push(c); save();
        return wait({ id: c.id, to: c.to_ids, again: false, sent: true });
      },
      askMore: function (call, p) {
        var me = mid(), A = asks(), c = openAsk(call);
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!p || typeof p !== 'object') return no('ข้อมูลไม่ถูกต้อง');
        if (!c || c.member_id !== me) return no('ไม่พบ หรือเรื่องนี้ปิดไปแล้ว');
        if ('note' in p) { if (typeof p.note !== 'string') return no('ข้อมูลไม่ถูกต้อง'); c.note = p.note.trim().slice(0, 200); }
        if ('photo' in p) {
          if (p.photo === null) delete A.photos[c.id];
          else if (typeof p.photo === 'string' && p.photo.length <= 1400000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.photo)) A.photos[c.id] = p.photo;
          else return no('รูปนี้ใช้ไม่ได้ หรือใหญ่เกินไป');
        }
        try { save(); } catch (e) { delete A.photos[c.id]; return Promise.reject(e); }
        return wait();
      },
      askPhoto: function (call) {
        var me = mid(), A = asks(), c = openAsk(call);
        return wait(c && me && (c.member_id === me || c.to_ids.indexOf(me) >= 0) ? A.photos[c.id] || null : null);
      },
      askReply: function (call, kind) {
        var me = mid(), A = asks(), c = openAsk(call);
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (kind !== 'call' && kind !== 'wait') return no('ข้อมูลไม่ถูกต้อง');
        if (!c || c.to_ids.indexOf(me) < 0) return no('ไม่พบ หรือเรื่องนี้ปิดไปแล้ว');
        var r = A.replies.find(function (x) { return x.call_id === call && x.member_id === me; });
        if (r) { r.kind = kind; r.at = iso(); } else A.replies.push({ call_id: call, member_id: me, kind: kind, at: iso() });
        save(); return wait();
      },
      askClose: function (call, how) {
        var me = mid(), A = asks(), c = openAsk(call);
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!c || (c.member_id !== me && c.to_ids.indexOf(me) < 0)) return no('ไม่พบ หรือเรื่องนี้ปิดไปแล้ว');
        if ((how !== 'ok' && how !== 'mistake') || (how === 'mistake' && c.member_id !== me)) return no('ข้อมูลไม่ถูกต้อง');
        c.closed_at = iso(); c.closed_by = me; c.closed_how = how; c.note = ''; delete A.photos[c.id]; save(); return wait();
      },
      askWord: function () { return wait(wordOk() ? asks().cfg.word : null); },
      askCfg: function (p) {
        var A = asks();
        if (!admin()) return no('เฉพาะผู้ดูแล');
        if (!p || typeof p !== 'object' || Array.isArray(p)) return no('ข้อมูลไม่ถูกต้อง');
        var cfg = { word: A.cfg.word, tips: A.cfg.tips }, viewers = A.viewers;
        if ('word' in p) {
          if (p.word === null) cfg.word = null;
          else if (typeof p.word === 'string') {
            var w = p.word.replace(/\s+/g, ' ').trim();
            if (w.length < 2 || w.length > 40) return no('คำลับต้องยาว 2–40 ตัวอักษร');
            cfg.word = w;
          } else return no('ข้อมูลไม่ถูกต้อง');
        }
        if ('viewers' in p) {
          if (!Array.isArray(p.viewers) || p.viewers.length > 20) return no('ข้อมูลไม่ถูกต้อง');
          if (p.viewers.some(function (i) { return !D.members.some(function (m) { return m.id === i && m.active && m.user_id; }); })) return no('เลือกได้เฉพาะคนในบ้านที่มีบัญชี');
          viewers = p.viewers.filter(function (x, i, a) { return a.indexOf(x) === i; });
        }
        if ('tips' in p) {
          if (p.tips === null) cfg.tips = null;
          else if (Array.isArray(p.tips) && p.tips.every(function (t) { return typeof t === 'string'; })) {
            var tl = p.tips.map(function (t) { return t.trim().slice(0, 140); }).filter(Boolean);
            if (tl.length > 8) return no('มุกใส่ได้ไม่เกิน 8 ข้อ');
            cfg.tips = tl.length ? tl : null;
          } else return no('ข้อมูลไม่ถูกต้อง');
        }
        A.cfg = cfg; A.viewers = viewers; save(); return wait();
      },
      careSet: function (ids) {
        var me = mid(), M = morn();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!Array.isArray(ids) || ids.some(function (i) { return i === me || !D.members.some(function (m) { return m.id === i && m.active && m.user_id; }); }))
          return no('เลือกได้เฉพาะคนในบ้านที่มีบัญชี');
        M.watchers = M.watchers.filter(function (w) { return w.member_id !== me; })
          .concat(ids.filter(function (x, i, a) { return a.indexOf(x) === i; }).map(function (i) { return { member_id: me, watcher_id: i }; }));
        save(); return wait();
      },
      morningSet: function (p) {
        var me = mid(), M = morn();
        if (!me) return no('ยังไม่ได้อยู่ในบ้าน');
        if (!p || typeof p !== 'object' || Array.isArray(p)) return no('ข้อมูลไม่ถูกต้อง');
        var c = M.cfg[me] || { enabled: true, remind_at: '10:00', alert_at: '18:00' };
        var rem = 'remind_at' in p ? String(p.remind_at || '').slice(0, 5) : c.remind_at;
        var al = 'alert_at' in p ? (p.alert_at ? String(p.alert_at).slice(0, 5) : null) : c.alert_at;
        if (!/^\d\d:\d\d$/.test(rem) || rem < '05:00' || rem > '20:00') return no('เวลาเตือนต้องอยู่ระหว่าง 05:00–20:00');
        if (al && al <= rem) return no('เวลาบอกคนที่เลือก ต้องหลังเวลาเตือน');
        if ('watchers' in p) {
          var ids = Array.isArray(p.watchers) ? p.watchers.filter(function (x, i, a) { return a.indexOf(x) === i; }) : null;
          if (!ids || ids.some(function (i) { return i === me || !D.members.some(function (m) { return m.id === i && m.active && m.user_id; }); }))
            return no('เลือกได้เฉพาะคนในบ้านที่มีบัญชี');
          M.watchers = M.watchers.filter(function (w) { return w.member_id !== me; }).concat(ids.map(function (i) { return { member_id: me, watcher_id: i }; }));
        }
        if ('on' in p) c.enabled = !!p.on;
        c.remind_at = rem; c.alert_at = al; M.cfg[me] = c;
        save(); return wait();
      },
    };

    function iso() { return new Date().toISOString(); }
    function active(id) { return D.members.some(function (m) { return m.id === id && m.active; }); }
    function loc() {
      if (!D.loc) { D.loc = locSeed(D); save(); }
      var L = D.loc, me = mid(), cut = Date.now() - 3 * 3600000;
      // คนในบ้านจำลองยังแชร์อยู่ — ตำแหน่งเก่าเกิน 3 ชม. ทำให้ดูเหมือนเพิ่งส่ง (ให้โหมดทดลองไม่ว่าง)
      Object.keys(L.pos).forEach(function (id) {
        if (id !== me && Date.parse(L.pos[id].at) < cut) L.pos[id].at = new Date(Date.now() - (4 + Math.random() * 20) * 60000).toISOString();
      });
      return L;
    }
    function locOn(id) {
      var s = D.loc.share[id], m = D.members.find(function (x) { return x.id === id; });
      return !!(s && s.sharing && m && m.active && m.user_id && (!s.paused_until || s.paused_until <= iso()));
    }
    function canSee(owner, viewer) {
      return locOn(owner) && active(viewer) && D.loc.viewers.some(function (v) { return v.member_id === owner && v.viewer_id === viewer; });
    }
    function placeOf(owner, lat, lng) {
      var best = null, bd = Infinity;
      D.loc.places.forEach(function (x) {
        if (x.owner_id !== owner) return;
        var d = distM(x.lat, x.lng, lat, lng);
        if (d <= x.radius && d < bd) { bd = d; best = x.name; }
      });
      return best;
    }
    function pingsFor(me) {
      var by = {}, now = Date.now();
      D.loc.pings.forEach(function (x) {
        if (x.to_id !== me || x.answered_at || now - Date.parse(x.at) > 7200000 || !active(x.from_id)) return;
        if (!by[x.from_id] || by[x.from_id] < x.at) by[x.from_id] = x.at;
      });
      return Object.keys(by).sort(function (a, b) { return by[a] < by[b] ? 1 : -1; }).map(function (f) {
        return { from: f, at: by[f], viewer: D.loc.viewers.some(function (v) { return v.member_id === me && v.viewer_id === f; }) };
      });
    }
  }

  // ระยะทางเป็นเมตร (สูตรเดียวกับ private.dist_m)
  function distM(lat1, lng1, lat2, lng2) {
    var r = Math.PI / 180, a = Math.sin((lat2 - lat1) * r / 2), b = Math.sin((lng2 - lng1) * r / 2);
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(a * a + Math.cos(lat1 * r) * Math.cos(lat2 * r) * b * b)));
  }

  // ข้อมูลตำแหน่งตั้งต้นของโหมดทดลอง: แม่อยู่บ้าน · น้องเบียร์กำลังเดินทาง · เรายังไม่แชร์ · น้องเบียร์ขอตำแหน่งเรา
  function locSeed(D) {
    var ms = D.members, me = ms[0] && ms[0].id, mom = ms[1] && ms[1].id, sis = ms[2] && ms[2].id;
    var ago = function (min) { return new Date(Date.now() - min * 60000).toISOString(); };
    var L = { share: {}, viewers: [], pos: {}, places: [], pings: [], prefs: {}, subs: {} };
    if (mom) {
      L.share[mom] = { sharing: true, paused_until: null };
      L.pos[mom] = { lat: 13.76512, lng: 100.64705, acc: 18, at: ago(6), status: 'arrive', status_at: ago(95) };
      L.places.push({ id: uuid(), owner_id: mom, name: 'บ้าน', lat: 13.76530, lng: 100.64690, radius: 200, at: ago(9000) });
      [me, sis].forEach(function (v) { if (v) L.viewers.push({ member_id: mom, viewer_id: v, seen_at: ago(40) }); });
    }
    if (sis) {
      L.share[sis] = { sharing: true, paused_until: null };
      L.pos[sis] = { lat: 13.72795, lng: 100.52405, acc: 35, at: ago(3), status: 'leave', status_at: ago(24) };
      L.places.push({ id: uuid(), owner_id: sis, name: 'ที่ทำงาน', lat: 13.7240, lng: 100.5290, radius: 250, at: ago(9000) });
      [me, mom].forEach(function (v) { if (v) L.viewers.push({ member_id: sis, viewer_id: v, seen_at: ago(12) }); });
      if (me) L.pings.push({ from_id: sis, to_id: me, at: ago(7), answered_at: null });
    }
    if (me) L.places.push({ id: uuid(), owner_id: me, name: 'บ้าน', lat: 13.76530, lng: 100.64690, radius: 200, at: ago(9000) });
    return L;
  }

  G.FamData = { supa: supa, demo: demo, thaiError: thaiError };
})(window);
