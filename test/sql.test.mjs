// ทดสอบกฎความปลอดภัยของ supabase/family.sql บน Postgres จริง (PGlite)
// รัน: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const SQL = readFileSync(new URL('../supabase/family.sql', import.meta.url), 'utf8');
// ของที่ Supabase มีให้อยู่แล้ว — ทำแบบย่อพอให้กฎทำงานเหมือนจริง
const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant all on storage.objects to anon, authenticated;
`;

const U = {
  gun: '11111111-1111-4111-8111-111111111111',
  mom: '22222222-2222-4222-8222-222222222222',
  sis: '33333333-3333-4333-8333-333333333333',
  out: '44444444-4444-4444-8444-444444444444',
  phone: '55555555-5555-4555-8555-555555555555',   // บัญชีแบบไม่มีอีเมล (เข้าด้วยรหัสเชิญ)
  phone2: '66666666-6666-4666-8666-666666666666',
};

async function setup() {
  const db = new PGlite();
  await db.exec(STUB);
  await db.exec(SQL);
  await db.exec(SQL); // วางซ้ำได้
  for (const [k, id] of Object.entries(U)) await db.query('insert into auth.users values ($1, $2)', [id, k + '@x.th']);
  async function as(who) {
    await db.exec('reset role');
    if (who === 'owner') return;
    if (who === 'anon') { await db.exec("set role anon; select set_config('request.jwt.claim.sub', '', false)"); return; }
    const id = U[who];
    await db.query('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)",
      [id, JSON.stringify(who.startsWith('phone') ? { sub: id, role: 'authenticated', is_anonymous: true }
        : { sub: id, email: who + '@x.th', role: 'authenticated' })]);
  }
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const one = async (sql, args) => Object.values((await q(sql, args))[0])[0];
  const err = async (sql, args) => { try { await db.query(sql, args); } catch (e) { return e.message; } return null; };
  return { db, as, q, one, err };
}

test('ทั้งเรื่อง: เรายืมแม่ แม่เห็น พี่น้องไม่เห็น', async () => {
  const { as, q, one, err } = await setup();

  // คนนอก (ยังไม่ล็อกอิน) — เรียกได้แค่ ping
  await as('anon');
  assert.equal(await one('select public.fam_ping()'), 'ok');
  assert.match(await err('select public.fam_me()'), /permission denied/);
  assert.match(await err('select * from public.debts'), /permission denied/);
  assert.match(await err('select * from public.members'), /permission denied/);

  // คนแรกเป็นผู้ดูแล
  await as('gun');
  let me = await one('select public.fam_me()');
  assert.equal(me.empty, true);
  await q("select public.fam_claim_first('กัน')");
  me = await one('select public.fam_me()');
  assert.equal(me.me.role, 'admin');
  assert.equal(me.members.length, 1);

  await as('sis');
  assert.match(await err("select public.fam_claim_first('แอบ')"), /มีผู้ดูแลแล้ว/);
  await q("select public.fam_request('เบียร์')");
  me = await one('select public.fam_me()');
  assert.equal(me.me, null);
  assert.equal(me.request.name, 'เบียร์');
  assert.deepEqual(me.members, []);
  assert.match(await err("select public.fam_approve($1)", [U.sis]), /เฉพาะผู้ดูแล/);

  // ผู้ดูแลใส่ชื่อ "แม่" ไว้ก่อน (แม่ยังไม่มีบัญชี) แล้วจดหนี้ที่ยืมแม่ได้เลย
  await as('gun');
  const momId = await one("select public.fam_add_person('แม่')");
  const gunId = (await one('select public.fam_me()')).me.id;
  const debt = await one('select public.fam_debt_save($1)', [{ other: momId, i_am: 'borrower', title: '', plan_amount: 5000, plan_day: 25, first_amount: 60000, first_date: '2026-06-01', first_note: 'ค่ารถ' }]);
  let rows = await q('select * from public.debts');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].lender, momId);
  assert.equal(rows[0].borrower, gunId);
  rows = await q('select * from public.debt_entries');
  assert.equal(rows.length, 1);
  assert.equal(Number(rows[0].amount), 60000);

  // เขียนตารางตรง ๆ ไม่ได้
  assert.match(await err("insert into public.debt_entries (debt_id, kind, amount, on_date, created_by) values ($1, 'repay', 1, current_date, $2)", [debt, gunId]), /permission denied/);
  assert.match(await err('update public.debts set lender = borrower'), /permission denied/);
  assert.match(await err('delete from public.debt_entries'), /permission denied/);

  // พี่น้องเข้าบ้าน (คนใหม่) — แม่สมัครแล้วผู้ดูแลผูกกับชื่อ "แม่"
  await q('select public.fam_approve($1)', [U.sis]);
  await as('mom');
  await q("select public.fam_request('แม่ค่ะ')");
  await as('gun');
  me = await one('select public.fam_me()');
  assert.equal(me.requests.length, 1);
  assert.match(await err('select public.fam_approve($1, $2)', [U.mom, gunId]), /ของตัวเอง/);
  await q('select public.fam_approve($1, $2)', [U.mom, momId]);
  me = await one('select public.fam_me()');
  assert.equal(me.members.length, 3);
  assert.equal(me.requests.length, 0);

  // แม่เห็นหนี้ก้อนนี้ พี่น้องไม่เห็น
  await as('mom');
  assert.equal((await q('select * from public.debts')).length, 1);
  assert.equal((await q('select * from public.debt_entries')).length, 1);
  assert.equal((await one('select public.fam_me()')).me.id, momId);
  await as('sis');
  assert.equal((await q('select * from public.debts')).length, 0);
  assert.equal((await q('select * from public.debt_entries')).length, 0);
  assert.equal((await one('select public.fam_me()')).members[0].email, null); // ไม่ใช่ผู้ดูแล ไม่เห็นอีเมล
  assert.match(await err('select public.fam_entry_save($1)', [{ debt_id: debt, kind: 'repay', amount: 100, on_date: '2026-12-01' }]), /ไม่พบหนี้/);
  assert.match(await err('select public.fam_debt_save($1)', [{ id: debt, title: 'แอบแก้' }]), /ไม่พบหนี้/);
  assert.match(await err('select public.fam_debt_delete($1)', [debt]), /เฉพาะคนที่สร้าง/);

  // รูปสลิป: ใส่ได้ / เปิดได้เฉพาะ 2 คน
  const slip = `${debt}/abc123xyz.jpg`;
  assert.match(await err("insert into storage.objects (bucket_id, name) values ('slips', $1)", [slip]), /row-level security/);
  await as('gun');
  await q("insert into storage.objects (bucket_id, name) values ('slips', $1)", [slip]);
  assert.match(await err("insert into storage.objects (bucket_id, name) values ('slips', $1)", ['../etc/passwd.jpg']), /row-level security/);
  await as('sis');
  assert.equal((await q("select * from storage.objects where bucket_id = 'slips'")).length, 0);
  await as('mom');
  assert.equal((await q("select * from storage.objects where bucket_id = 'slips'")).length, 1);

  // คืนเงินพร้อมสลิป → แม่กดยืนยัน → ล็อกแก้/ลบ
  await as('gun');
  assert.match(await err('select public.fam_entry_save($1)', [{ debt_id: debt, kind: 'repay', amount: 5000, on_date: '2026-12-01', slip: `${momId}/abc123xyz.jpg` }]), /สลิปไม่ถูกที่/);
  assert.match(await err('select public.fam_entry_save($1)', [{ debt_id: debt, kind: 'repay', amount: 0, on_date: '2026-12-01' }]), /มากกว่า 0/);
  assert.match(await err('select public.fam_entry_save($1)', [{ debt_id: debt, kind: 'repay', amount: 5, on_date: '2099-01-01' }]), /วันที่ไม่ถูกต้อง/);
  const rep = await one('select public.fam_entry_save($1)', [{ debt_id: debt, kind: 'repay', amount: 5000, on_date: '2026-12-01', note: 'งวด ธ.ค.', slip }]);
  assert.match(await err('select public.fam_entry_ok($1, true)', [rep]), /ตัวเองจด/);
  await as('mom');
  assert.match(await err('select public.fam_entry_save($1)', [{ id: rep, kind: 'repay', amount: 1, on_date: '2026-12-01' }]), /เฉพาะคนที่จด/);
  await q('select public.fam_entry_ok($1, true)', [rep]);
  await as('gun');
  assert.match(await err('select public.fam_entry_save($1)', [{ id: rep, kind: 'repay', amount: 50000, on_date: '2026-12-01', slip }]), /ยืนยันแล้ว/);
  assert.match(await err('select public.fam_entry_delete($1)', [rep]), /ยืนยันแล้ว/);
  assert.match(await err('select public.fam_entry_ok($1, false)', [rep]), /ตัวเองจด/);
  await as('mom');
  await q('select public.fam_entry_ok($1, false)', [rep]);
  await as('gun');
  await q('select public.fam_entry_save($1)', [{ id: rep, kind: 'repay', amount: 4500, on_date: '2026-12-01', slip }]);
  assert.equal(Number((await q('select amount from public.debt_entries where id = $1', [rep]))[0].amount), 4500);

  // แม่จดว่าให้ยืมเพิ่มได้ด้วย
  await as('mom');
  await q('select public.fam_entry_save($1)', [{ debt_id: debt, kind: 'borrow', amount: 2000, on_date: '2026-12-05' }]);
  assert.equal((await q('select * from public.debt_entries')).length, 3);

  // ผู้ดูแลคนเดียว ลดสิทธิ์ตัวเองไม่ได้
  await as('gun');
  assert.match(await err('select public.fam_member_set($1, $2, $3, $4)', [gunId, 'กัน', 'member', true]), /ผู้ดูแล/);

  // ปิดบัญชีพี่น้อง → ไม่เห็นอะไรเลย
  const sisId = (await one('select public.fam_me()')).members.find(m => m.name === 'เบียร์').id;
  await q('select public.fam_member_set($1, $2, $3, $4)', [sisId, 'เบียร์', 'member', false]);
  await as('sis');
  assert.deepEqual((await one('select public.fam_me()')).members, []);
  assert.match(await err('select public.fam_debt_save($1)', [{ other: gunId, i_am: 'lender', first_amount: 100 }]), /ยังไม่ได้อยู่ในบ้าน/);

  // แม่ลบหนี้ที่เราสร้างไม่ได้ / เราลบได้ แล้วได้รายชื่อสลิปคืนมาให้ลบไฟล์
  await as('mom');
  assert.match(await err('select public.fam_debt_delete($1)', [debt]), /เฉพาะคนที่สร้าง/);
  await as('gun');
  assert.deepEqual(await one('select public.fam_debt_delete($1)', [debt]), [slip]);
  assert.equal((await q('select * from public.debt_entries')).length, 0);
});

test('ผู้ดูแลทำทุกอย่างของคนอื่นไม่ได้: หนี้ระหว่างแม่กับพี่น้อง ผู้ดูแลไม่เห็น', async () => {
  const { as, q, one } = await setup();
  await as('gun'); await q("select public.fam_claim_first('กัน')");
  await as('mom'); await q("select public.fam_request('แม่')");
  await as('sis'); await q("select public.fam_request('เบียร์')");
  await as('gun');
  await q('select public.fam_approve($1)', [U.mom]);
  await q('select public.fam_approve($1)', [U.sis]);
  await as('sis');
  const momId = (await one('select public.fam_me()')).members.find(m => m.name === 'แม่').id;
  await q('select public.fam_debt_save($1)', [{ other: momId, i_am: 'borrower', first_amount: 3000 }]);
  assert.equal((await q('select * from public.debts')).length, 1);
  await as('gun');
  assert.equal((await q('select * from public.debts')).length, 0);
  assert.equal((await q('select * from public.debt_entries')).length, 0);
  await as('out');
  const me = await one('select public.fam_me()');
  assert.equal(me.empty, false);
  assert.equal(me.me, null);
  assert.equal((await q('select * from public.debts')).length, 0);
});

test('รหัสเชิญ: แม่ไม่มีอีเมล ใส่รหัส 6 หลักแล้วเห็นหนี้ / ใช้ซ้ำไม่ได้ / สุ่มรหัสไม่ได้', async () => {
  const { as, q, one, err } = await setup();
  await as('gun'); await q("select public.fam_claim_first('กัน')");
  const momId = await one("select public.fam_add_person('แม่')");
  const debt = await one('select public.fam_debt_save($1)', [{ other: momId, i_am: 'borrower', first_amount: 10000 }]);

  // คนอื่นสร้างรหัสเชิญไม่ได้
  await as('out');
  assert.match(await err('select public.fam_invite($1)', [momId]), /เฉพาะผู้ดูแล/);
  await as('anon');
  assert.match(await err('select public.fam_invite($1)', [momId]), /permission denied/);
  assert.match(await err("select public.fam_redeem('123456')"), /permission denied/);

  await as('gun');
  const inv = await one('select public.fam_invite($1)', [momId]);
  assert.match(inv.code, /^\d{6}$/);
  assert.ok((await one('select public.fam_me()')).members.find(m => m.id === momId).invite_until);
  await as('owner');
  assert.equal((await q('select code_hash from public.invites'))[0].code_hash.length, 64); // เก็บแค่แฮช ไม่เก็บรหัส

  // ยังไม่เข้าระบบก็ดูได้ว่ารหัสเชิญใคร — รหัสผิดไม่บอกอะไร
  await as('anon');
  assert.deepEqual(await one('select public.fam_invite_peek($1)', [inv.code]), { ok: true, name: 'แม่' });
  const wrong = inv.code === '000000' ? '000001' : '000000';
  assert.equal((await one('select public.fam_invite_peek($1)', [wrong])).ok, false);

  // มือถือแม่ (ไม่มีอีเมล) ใช้รหัส → เห็นหนี้ / แต่ขอเข้าบ้านหรือเป็นผู้ดูแลคนแรกเองไม่ได้
  await as('phone');
  assert.match(await err("select public.fam_request('แม่')"), /รหัสเชิญ/);
  assert.match(await err("select public.fam_claim_first('แม่')"), /อีเมล/);
  assert.equal((await q('select * from public.debts')).length, 0);
  const r = await one('select public.fam_redeem($1)', [inv.code.slice(0, 3) + ' ' + inv.code.slice(3)]); // เว้นวรรคได้
  assert.deepEqual(r, { ok: true, name: 'แม่' });
  assert.equal((await q('select * from public.debts')).length, 1);
  const me = await one('select public.fam_me()');
  assert.equal(me.me.id, momId);
  assert.equal(me.me.email, '');
  await q('select public.fam_entry_ok($1, true)', [(await q('select id from public.debt_entries'))[0].id]);

  // รหัสใช้ซ้ำไม่ได้
  await as('phone2');
  assert.equal((await one('select public.fam_redeem($1)', [inv.code])).ok, false);
  assert.equal((await q('select * from public.debts')).length, 0);

  // แม่เปลี่ยนเครื่อง: ผู้ดูแลสร้างรหัสใหม่ → เครื่องใหม่ได้ข้อมูลเดิม เครื่องเก่าหลุด
  await as('gun');
  const inv2 = await one('select public.fam_invite($1)', [momId]);
  await as('phone2');
  assert.equal((await one('select public.fam_redeem($1)', [inv2.code])).ok, true);
  assert.equal((await q('select * from public.debts')).length, 1);
  assert.equal((await q('select * from public.debt_entries where ok_at is not null')).length, 1);
  await as('phone');
  assert.equal((await q('select * from public.debts')).length, 0);
  assert.equal((await one('select public.fam_me()')).me, null);

  // บัญชีที่เป็นคนอื่นในบ้านอยู่แล้ว ใช้รหัสของอีกชื่อไม่ได้
  await as('gun');
  const sisId = await one("select public.fam_add_person('น้อง')");
  const inv3 = await one('select public.fam_invite($1)', [sisId]);
  await as('phone2');
  assert.match((await one('select public.fam_redeem($1)', [inv3.code])).msg, /คนอื่นในบ้าน/);
  // ผู้ดูแลยกเลิกรหัสได้
  await as('gun');
  await q('select public.fam_invite_cancel($1)', [sisId]);
  await as('anon');
  assert.equal((await one('select public.fam_invite_peek($1)', [inv3.code])).ok, false);

  // หมดอายุ
  await as('gun');
  const inv4 = await one('select public.fam_invite($1)', [sisId]);
  await as('owner');
  await q("update public.invites set expires_at = now() - interval '1 minute'");
  await as('anon');
  assert.equal((await one('select public.fam_invite_peek($1)', [inv4.code])).ok, false);
});

test('รหัสเชิญ: ใส่ผิดเกิน 20 ครั้งใน 1 ชั่วโมง ปิดรับชั่วคราว แม้รหัสถูก', async () => {
  const { as, q, one } = await setup();
  await as('gun'); await q("select public.fam_claim_first('กัน')");
  const momId = await one("select public.fam_add_person('แม่')");
  const inv = await one('select public.fam_invite($1)', [momId]);
  await as('anon');
  let n = 0;
  for (let i = 0; n < 20; i++) {
    const c = String(i).padStart(6, '0');
    if (c === inv.code) continue;
    assert.equal((await one('select public.fam_invite_peek($1)', [c])).ok, false);
    n++;
  }
  assert.match((await one('select public.fam_invite_peek($1)', [inv.code])).msg, /รอ 1 ชั่วโมง/);
  await as('phone');
  assert.match((await one('select public.fam_redeem($1)', [inv.code])).msg, /รอ 1 ชั่วโมง/);
  await as('owner');
  await q("update public.invite_fails set at = now() - interval '2 hours'");
  await as('phone');
  assert.equal((await one('select public.fam_redeem($1)', [inv.code])).ok, true);
});

// ── แจ้งเตือน + ตำแหน่ง ────────────────────────────────────────────────────────
const SUB = (n) => ({ endpoint: 'https://push.example.com/send/' + n + 'x'.repeat(20), p256dh: 'B' + 'A'.repeat(86), auth: 'a'.repeat(22), label: 'มือถือ' });

async function family() {
  const t = await setup();
  const { as, q, one } = t;
  await as('gun'); await q("select public.fam_claim_first('กัน')");
  for (const [who, name] of [['mom', 'แม่'], ['sis', 'เบียร์']]) {
    await as(who); await q('select public.fam_request($1)', [name]);
    await as('gun'); await q('select public.fam_approve($1)', [U[who]]);
  }
  const ids = {};
  for (const m of (await one('select public.fam_me()')).members) ids[{ 'กัน': 'gun', 'แม่': 'mom', 'เบียร์': 'sis' }[m.name]] = m.id;
  const outbox = async () => { await as('owner'); return q('select member_id, kind, body, url from public.push_outbox order by id'); };
  return { ...t, ids, outbox };
}

test('แจ้งเตือน: เข้าคิวเฉพาะคนที่เปิดรับ / ไม่มียอดเงิน / ปิดได้ / อ่านคิวตรงไม่ได้', async () => {
  const { as, q, one, err, ids, outbox } = await family();
  assert.equal((await outbox()).length, 0); // ยังไม่มีใครเปิดรับ

  // คนนอก / ยังไม่ได้อยู่ในบ้าน เปิดรับไม่ได้ · ข้อมูลเครื่องแปลก ๆ ไม่รับ
  await as('anon');
  assert.match(await err('select public.fam_push_save($1)', [SUB(1)]), /permission denied/);
  await as('out');
  assert.match(await err('select public.fam_push_save($1)', [SUB(1)]), /ยังไม่ได้อยู่ในบ้าน/);
  await as('gun');
  assert.match(await err('select public.fam_push_save($1)', [{ ...SUB(1), endpoint: 'http://evil/x' }]), /ไม่ถูกต้อง/);
  assert.match(await err('select public.fam_push_save($1)', [{ ...SUB(1), p256dh: 'short' }]), /ไม่ถูกต้อง/);
  await q('select public.fam_push_save($1)', [SUB('gun')]);
  await q('select public.fam_push_save($1)', [SUB('gun')]); // สมัครซ้ำเครื่องเดิม = แถวเดิม
  assert.equal((await one('select public.fam_push_status()')).devices, 1);
  assert.equal(await one('select public.fam_push_key()'), null); // ตัวส่งยังไม่เคยทำงาน

  // อ่าน / เขียนตาราง / เรียกตัวเข้าคิวเองไม่ได้
  for (const t of ['public.push_subs', 'public.push_outbox', 'public.member_prefs', 'private.push_config'])
    assert.match(await err(`select * from ${t}`), /permission denied/);
  assert.match(await err("select private.notify($1, 'test', 'x')", [ids.mom]), /permission denied/);
  assert.match(await err("insert into public.push_outbox (member_id, kind, title, body) values ($1, 'test', 'x', 'y')", [ids.mom]), /permission denied/);

  // มีคนขอเข้าบ้าน → ผู้ดูแลได้แจ้งเตือน
  await as('out'); await q("select public.fam_request('ป้า')");
  let ob = await outbox();
  assert.equal(ob.length, 1);
  assert.equal(ob[0].member_id, ids.gun);
  assert.equal(ob[0].kind, 'family');

  // หนี้: กันยืมเบียร์ → เบียร์เปิดรับแล้วได้แจ้ง "รอยืนยัน" (ไม่มียอดเงินในข้อความ)
  await as('sis'); await q('select public.fam_push_save($1)', [SUB('sis')]);
  await as('gun');
  const debt = await one('select public.fam_debt_save($1)', [{ other: ids.sis, i_am: 'borrower', first_amount: 12345, plan_amount: 1000, plan_day: 1 }]);
  ob = await outbox();
  assert.equal(ob.length, 2);
  assert.equal(ob[1].member_id, ids.sis);
  assert.match(ob[1].body, /รอคุณยืนยัน/);
  assert.doesNotMatch(ob.map(o => o.body).join(' '), /\d{3}/);
  assert.equal(ob[1].url, './#debt/' + debt);

  await as('gun');
  const e2 = await one('select public.fam_entry_save($1)', [{ debt_id: debt, kind: 'repay', amount: 500, on_date: '2026-12-01' }]);
  ob = await outbox();
  assert.equal(ob.length, 3);
  assert.equal(ob[2].member_id, ids.sis);

  // เบียร์ยืนยัน → กันได้แจ้ง · ยกเลิกแล้วยืนยันซ้ำ ไม่แจ้งซ้ำตอนยกเลิก
  await as('sis'); await q('select public.fam_entry_ok($1, true)', [e2]);
  ob = await outbox();
  assert.equal(ob.length, 4);
  assert.equal(ob[3].member_id, ids.gun);
  assert.match(ob[3].body, /ยืนยันรายการแล้ว/);
  await as('sis'); await q('select public.fam_entry_ok($1, false)', [e2]);
  assert.equal((await outbox()).length, 4);

  // กันปิดแจ้งเตือนเรื่องหนี้ → ยืนยันอีกครั้งไม่เข้าคิว
  await as('gun'); await q('select public.fam_prefs_set($1)', [{ debt: false }]);
  assert.equal((await one('select public.fam_push_status()')).debt, false);
  assert.equal((await one('select public.fam_push_status()')).loc, true);
  await as('sis'); await q('select public.fam_entry_ok($1, true)', [e2]);
  assert.equal((await outbox()).length, 4);

  // ทดสอบแจ้งเตือนหาตัวเอง ได้ 3 ครั้งใน 10 นาที
  await as('gun');
  for (let i = 0; i < 3; i++) assert.equal(await one('select public.fam_push_test()'), true);
  assert.match(await err('select public.fam_push_test()'), /บ่อยไป/);
  await as('mom');
  assert.equal(await one('select public.fam_push_test()'), false); // แม่ยังไม่เปิดรับ

  // ถึงวันผ่อน (ทุกเช้า) → คนยืมได้แจ้ง · ผ่อนครบเดือนนี้แล้วไม่แจ้ง
  await as('gun'); await q('select public.fam_prefs_set($1)', [{ debt: true }]);
  await as('owner');
  await q("update public.debts set plan_day = extract(day from private.bkk_today()) where id = $1", [debt]);
  let before = (await outbox()).length;
  await as('owner');
  assert.equal(await one('select private.daily_reminders()'), 1);
  ob = await outbox();
  assert.equal(ob.length, before + 1);
  assert.equal(ob.at(-1).member_id, ids.gun);
  assert.match(ob.at(-1).body, /ถึงวันผ่อน/);
  await as('owner');
  await q("insert into public.debt_entries (debt_id, kind, amount, on_date, created_by) values ($1, 'repay', 1000, private.bkk_today(), $2)", [debt, ids.gun]);
  await q("update public.debt_entries set at = now() where debt_id = $1", [debt]);
  assert.equal(await one('select private.daily_reminders()'), 0);

  // รายการรอยืนยันค้าง 3 วัน → เตือนคนที่ต้องกดยืนยัน
  await q("update public.debt_entries set at = now() - interval '3 days 1 hour' where debt_id = $1 and ok_at is null and created_by = $2", [debt, ids.gun]);
  before = (await outbox()).length;
  await as('owner');
  assert.equal(await one('select private.daily_reminders()'), 1);
  ob = await outbox();
  assert.equal(ob.at(-1).member_id, ids.sis);
  assert.match(ob.at(-1).body, /รอคุณยืนยัน \d รายการ/);

  // ลบเครื่องตัวเองได้ · ลบเครื่องคนอื่นไม่ได้
  await as('mom'); await q('select public.fam_push_delete($1)', [SUB('sis').endpoint]);
  await as('sis'); assert.equal((await one('select public.fam_push_status()')).devices, 1);
  await q('select public.fam_push_delete($1)', [SUB('sis').endpoint]);
  assert.equal((await one('select public.fam_push_status()')).devices, 0);

  // ตัวปลุกตัวส่งไม่มี pg_net ก็ไม่พัง / งานทุก 10 นาทีลบของเก่า
  await as('owner');
  await q("update public.push_outbox set sent_at = now() - interval '8 days'");
  await q('select private.housekeeping()');
  assert.equal((await outbox()).length, 0);
});

test('ตำแหน่ง: เห็นเฉพาะคนที่เจ้าของเลือก / ผู้ดูแลก็ไม่เห็น / ปิด-หยุดแล้วลบทันที', async () => {
  const { as, q, one, err, ids, outbox } = await family();
  const BKK = { lat: 13.7563, lng: 100.5018 };

  await as('anon');
  assert.match(await err('select public.fam_loc_list()'), /permission denied/);
  await as('out');
  assert.match(await err('select public.fam_loc_list()'), /ยังไม่ได้อยู่ในบ้าน/);
  assert.equal(await one('select public.fam_loc_me()'), null);

  // เริ่มต้น: ไม่มีใครแชร์ · ส่งตำแหน่งก่อนเปิดแชร์ไม่ได้
  await as('mom');
  let list = await one('select public.fam_loc_list()');
  assert.deepEqual(list.people, []);
  assert.deepEqual(new Set(list.others), new Set([ids.gun, ids.sis]));
  await as('gun');
  assert.match(await err('select public.fam_loc_update($1)', [BKK]), /ยังไม่ได้เปิดแชร์/);
  assert.equal((await one('select public.fam_loc_me()')).sharing, false);

  // กันแชร์ให้แม่คนเดียว (ใส่คนนอก / ตัวเองมาด้วย = ไม่สน)
  await q('select public.fam_loc_share($1)', [{ sharing: true, viewers: [ids.mom, ids.gun, '44444444-4444-4444-8444-444444444444'] }]);
  let me = await one('select public.fam_loc_me()');
  assert.equal(me.sharing, true);
  assert.deepEqual(me.viewers.map(v => v.id), [ids.mom]);
  assert.equal((await one('select public.fam_loc_update($1)', [{ ...BKK, acc: 15 }])).saved, true);
  assert.equal((await one('select public.fam_loc_update($1)', [BKK])).saved, false); // ถี่เกิน 10 วินาที ไม่บันทึก

  await as('mom');
  list = await one('select public.fam_loc_list()');
  assert.equal(list.people.length, 1);
  assert.equal(list.people[0].id, ids.gun);
  assert.equal(list.people[0].lat, BKK.lat);
  assert.deepEqual(list.others, [ids.sis]);
  await as('sis');
  list = await one('select public.fam_loc_list()');
  assert.deepEqual(list.people, []);
  assert.ok(list.others.includes(ids.gun));

  // เจ้าของเห็นว่าใครเปิดดูล่าสุด
  await as('gun');
  assert.ok((await one('select public.fam_loc_me()')).viewers[0].seen_at);

  // แม่แชร์ให้เบียร์ — ผู้ดูแล (กัน) ไม่เห็นแม่
  await as('mom');
  await q('select public.fam_loc_share($1)', [{ sharing: true, viewers: [ids.sis] }]);
  await q('select public.fam_loc_update($1)', [{ lat: 13.8, lng: 100.6 }]);
  await as('gun');
  list = await one('select public.fam_loc_list()');
  assert.deepEqual(list.people, []);
  await as('sis');
  assert.equal((await one('select public.fam_loc_list()')).people[0].id, ids.mom);

  // อ่านตารางตรงไม่ได้ทุกตาราง
  for (const t of ['locations', 'loc_share', 'loc_viewers', 'places', 'loc_pings'])
    assert.match(await err(`select * from public.${t}`), /permission denied/);
  assert.match(await err("update public.loc_share set sharing = true"), /permission denied/);

  // ที่ประจำ: อยู่ในรัศมี = เห็นชื่อที่ · ออกไป 5 กม. = ไม่มีชื่อ
  await as('gun');
  assert.match(await err('select public.fam_place_save($1)', [{ name: '', ...BKK }]), /ตั้งชื่อ/);
  assert.match(await err('select public.fam_place_save($1)', [{ name: 'บ้าน', ...BKK, radius: 10 }]), /รัศมี/);
  const home = await one('select public.fam_place_save($1)', [{ name: 'บ้าน', lat: BKK.lat + 0.001, lng: BKK.lng, radius: 200 }]);
  await as('mom');
  assert.equal((await one('select public.fam_loc_list()')).people[0].place, 'บ้าน');
  await as('sis');
  assert.match(await err('select public.fam_place_delete($1)', [home]), /ไม่พบ/); // ลบของคนอื่นไม่ได้
  await as('owner'); await q("update public.locations set at = now() - interval '1 minute'");
  await as('gun');
  await q('select public.fam_loc_update($1)', [{ lat: BKK.lat + 0.05, lng: BKK.lng }]);
  await as('mom');
  assert.equal((await one('select public.fam_loc_list()')).people[0].place, null);

  // ออกเดินทาง → แม่ (เปิดรับ) ได้แจ้ง ไม่มีพิกัดในข้อความ · กดซ้ำใน 2 นาทีไม่แจ้งซ้ำ
  await as('mom'); await q('select public.fam_push_save($1)', [SUB('mom')]);
  await as('gun');
  assert.equal((await one('select public.fam_loc_update($1)', [{ ...BKK, status: 'leave' }])).told, 1);
  assert.equal((await one('select public.fam_loc_update($1)', [{ ...BKK, status: 'leave' }])).told, 0);
  let ob = await outbox();
  assert.equal(ob.length, 1);
  assert.equal(ob[0].member_id, ids.mom);
  assert.match(ob[0].body, /กัน ออกเดินทางแล้ว/);
  assert.doesNotMatch(ob[0].body, /\d/);
  await as('mom'); await q('select public.fam_prefs_set($1)', [{ loc: false }]);
  await as('gun');
  assert.equal((await one('select public.fam_loc_update($1)', [{ ...BKK, status: 'arrive' }])).told, 1); // นับคนที่ควรได้ แต่แม่ปิดไว้
  assert.equal((await outbox()).length, 1);
  await as('mom'); await q('select public.fam_prefs_set($1)', [{ loc: true }]);

  // ขอตำแหน่ง: เบียร์ขอกัน (ยังไม่ได้เป็นคนที่เห็น) → กันเห็นคำขอ → เพิ่มเบียร์ + ส่งกลับ
  await as('sis'); await q('select public.fam_push_save($1)', [SUB('sis2')]);
  await q('select public.fam_loc_ping($1)', [ids.gun]);
  assert.match(await err('select public.fam_loc_ping($1)', [ids.gun]), /5 นาที/);
  assert.match(await err('select public.fam_loc_ping($1)', [ids.sis]), /ไม่ได้/);
  await as('gun');
  me = await one('select public.fam_loc_me()');
  assert.equal(me.pings.length, 1);
  assert.equal(me.pings[0].from, ids.sis);
  assert.equal(me.pings[0].viewer, false);
  await q('select public.fam_loc_share($1)', [{ viewers: [ids.mom, ids.sis] }]);
  assert.equal((await one('select public.fam_loc_update($1)', [{ ...BKK, reply: true }])).told, 1);
  assert.equal((await one('select public.fam_loc_me()')).pings.length, 0);
  ob = await outbox();
  assert.match(ob.at(-1).body, /กัน ส่งตำแหน่งให้แล้ว/);
  assert.equal(ob.at(-1).member_id, ids.sis);
  await as('sis');
  assert.ok((await one('select public.fam_loc_list()')).people.some(p => p.id === ids.gun));

  // หยุดชั่วคราว 1 ชม. → ลบตำแหน่งทันที ไม่มีใครเห็น ส่งไม่ได้ · เลิกหยุด = กลับมาส่งได้
  await as('gun');
  await q('select public.fam_loc_share($1)', [{ pause_minutes: 60 }]);
  assert.ok((await one('select public.fam_loc_me()')).paused_until);
  assert.match(await err('select public.fam_loc_update($1)', [BKK]), /ยังไม่ได้เปิดแชร์/);
  await as('mom');
  assert.ok(!(await one('select public.fam_loc_list()')).people.some(p => p.id === ids.gun));
  await as('owner');
  assert.equal(await one('select count(*)::int from public.locations where member_id = $1', [ids.gun]), 0);
  await as('gun');
  await q('select public.fam_loc_share($1)', [{ pause_minutes: 0 }]);
  assert.equal((await one('select public.fam_loc_update($1)', [BKK])).saved, true);

  // เอาเบียร์ออกจากคนที่เห็น → เบียร์ไม่เห็นทันที
  await q('select public.fam_loc_share($1)', [{ viewers: [ids.mom] }]);
  await as('sis');
  assert.ok(!(await one('select public.fam_loc_list()')).people.some(p => p.id === ids.gun));

  // ปิดแชร์ → ลบทันที
  await as('gun');
  await q('select public.fam_loc_share($1)', [{ sharing: false }]);
  await as('owner');
  assert.equal(await one('select count(*)::int from public.locations where member_id = $1', [ids.gun]), 0);

  // ผู้ดูแลปิดใช้งานแม่ → ตำแหน่งแม่ไม่โผล่ให้ใครเห็น
  await as('gun');
  const momRow = (await one('select public.fam_me()')).members.find(m => m.id === ids.mom);
  await q('select public.fam_member_set($1, $2, $3, false)', [ids.mom, momRow.name, momRow.role]);
  await as('sis');
  assert.deepEqual((await one('select public.fam_loc_list()')).people, []);

  // เก่าเกิน 24 ชม. ลบเอง
  await as('owner');
  await q("update public.locations set at = now() - interval '25 hours'");
  await q('select private.housekeeping()');
  assert.equal(await one('select count(*)::int from public.locations'), 0);
});

test('พร้อมเพย์: เห็นเฉพาะเจ้าของ + คนที่ยังค้างเจ้าของ / ผู้ดูแลก็ไม่เห็น / ตรวจเลขก่อนเก็บ', async () => {
  const { as, q, one, err, ids } = await family();
  const id13 = (d12) => { let s = 0; for (let i = 0; i < 12; i++) s += +d12[i] * (13 - i); return d12 + ((11 - s % 11) % 10); };

  // กันยืมแม่ · แม่ยังไม่ได้ใส่พร้อมเพย์
  await as('gun');
  const debt = await one('select public.fam_debt_save($1)', [{ other: ids.mom, i_am: 'borrower', title: 'ค่ารถ', first_amount: 5000 }]);
  assert.deepEqual(await one('select public.fam_pay_list()'), { me: null, lenders: {} });

  // คนนอก / ยังไม่อยู่ในบ้าน
  await as('anon');
  assert.match(await err("select public.fam_pay_set('0812345678')"), /permission denied/);
  assert.match(await err('select public.fam_pay_list()'), /permission denied/);
  await as('out');
  assert.match(await err("select public.fam_pay_set('0812345678')"), /ยังไม่ได้อยู่ในบ้าน/);
  assert.equal(await one('select public.fam_pay_list()'), null);

  // แม่ใส่เลข — ตรวจก่อนเก็บ
  await as('mom');
  assert.match(await err("select public.fam_pay_set('02-123-45678')"), /06 08 หรือ 09/);
  assert.match(await err("select public.fam_pay_set('12345')"), /10 หลัก/);
  const good = id13('110170012345'), bad = good.slice(0, 12) + ((+good[12] + 1) % 10);
  assert.match(await err('select public.fam_pay_set($1)', [bad]), /ไม่ถูก/);
  assert.deepEqual(await one('select public.fam_pay_set($1)', [good]), { kind: 'id', value: good });
  assert.deepEqual(await one("select public.fam_pay_set('004999000288505')"), { kind: 'ewallet', value: '004999000288505' });
  assert.deepEqual(await one("select public.fam_pay_set(' 081-234-5678 ')"), { kind: 'phone', value: '0812345678' });
  assert.deepEqual(await one('select public.fam_pay_list()'), { me: { kind: 'phone', value: '0812345678' }, lenders: {} });
  assert.match(await err('select * from public.member_pay'), /permission denied/);

  // กัน (คนยืม) เห็นของแม่ · เบียร์ไม่มีหนี้กับแม่ ไม่เห็น
  await as('gun');
  assert.deepEqual((await one('select public.fam_pay_list()')).lenders, { [ids.mom]: { kind: 'phone', value: '0812345678' } });
  assert.match(await err('select * from public.member_pay'), /permission denied/);
  await q("select public.fam_pay_set('0891112222')");
  await as('sis');
  assert.deepEqual(await one('select public.fam_pay_list()'), { me: null, lenders: {} });

  // แม่ไม่ได้ยืมกัน → แม่ไม่เห็นพร้อมเพย์ของกัน (กันเป็นผู้ดูแลก็ไม่ได้ทำให้คนอื่นเห็น)
  await as('mom');
  assert.deepEqual((await one('select public.fam_pay_list()')).lenders, {});

  // ปิดหนี้แล้ว = ไม่เห็นอีก · เปิดใหม่ = เห็น · แม่ถูกปิดบัญชี = ไม่เห็น
  await as('gun');
  await q('select public.fam_debt_save($1)', [{ id: debt, title: 'ค่ารถ', closed: true }]);
  assert.deepEqual((await one('select public.fam_pay_list()')).lenders, {});
  await q('select public.fam_debt_save($1)', [{ id: debt, title: 'ค่ารถ', closed: false }]);
  assert.equal(Object.keys((await one('select public.fam_pay_list()')).lenders).length, 1);
  await q('select public.fam_member_set($1, $2, $3, $4)', [ids.mom, 'แม่', 'member', false]);
  assert.deepEqual((await one('select public.fam_pay_list()')).lenders, {});
  await q('select public.fam_member_set($1, $2, $3, $4)', [ids.mom, 'แม่', 'member', true]);

  // แม่ลบเลขออก (ส่งค่าว่าง) → กันไม่เห็นแล้ว
  await as('mom');
  assert.equal(await one("select public.fam_pay_set('')"), null);
  await as('gun');
  assert.deepEqual((await one('select public.fam_pay_list()')).lenders, {});
});

test('หน้าตาแอป + เบอร์โทร: ตั้งเองได้ / ผู้ดูแลตั้งหน้าตาให้ได้แต่เปลี่ยนเบอร์คนอื่นไม่ได้ / เบอร์เห็นเฉพาะคนในบ้าน', async () => {
  const { as, q, one, err, ids } = await family();
  const look = (p, m) => (m ? q('select public.fam_look_set($1, $2)', [p, m]) : q('select public.fam_look_set($1)', [p]));
  const row = async (id) => (await one('select public.fam_me()')).members.find(m => m.id === id);

  // คนนอก / ยังไม่อยู่ในบ้าน
  await as('anon');
  assert.match(await err('select public.fam_look_set($1)', [{ big: true }]), /permission denied/);
  await as('out');
  assert.match(await err('select public.fam_look_set($1)', [{ big: true }]), /ยังไม่ได้อยู่ในบ้าน/);
  await q("select public.fam_request('คนแปลกหน้า')");
  assert.deepEqual((await one('select public.fam_me()')).members, []);   // ยังไม่ได้รับเข้าบ้าน = ไม่เห็นเบอร์ใคร

  // แม่ตั้งของตัวเอง
  await as('mom');
  await look({ big: true, simple: true, phone: ' 081-234-5678 ' });
  let me = (await one('select public.fam_me()')).me;
  assert.equal(me.big_text, true); assert.equal(me.simple_home, true); assert.equal(me.phone, '0812345678');
  assert.match(await err('select public.fam_look_set($1)', [{ phone: '12345' }]), /9–10 หลัก/);
  assert.match(await err('select public.fam_look_set($1)', [{ phone: '1812345678' }]), /ขึ้นต้นด้วย 0/);
  assert.match(await err('select public.fam_look_set($1)', [[1, 2]]), /ไม่ถูกต้อง/);
  await look({ big: false });                                            // ส่งแค่บางค่า ค่าอื่นไม่เปลี่ยน
  me = (await one('select public.fam_me()')).me;
  assert.equal(me.big_text, false); assert.equal(me.simple_home, true); assert.equal(me.phone, '0812345678');
  assert.match(await err('select phone from public.members'), /permission denied/);

  // เบียร์ (คนในบ้าน) เห็นเบอร์แม่ แต่ไม่เห็นหน้าตาที่แม่ตั้ง และตั้งให้แม่ไม่ได้
  await as('sis');
  let r = await row(ids.mom);
  assert.equal(r.phone, '0812345678'); assert.equal(r.big, null); assert.equal(r.simple, null);
  assert.match(await err('select public.fam_look_set($1, $2)', [{ big: true }, ids.mom]), /เฉพาะผู้ดูแล/);

  // ผู้ดูแลตั้งหน้าตาให้แม่ได้ เปลี่ยนเบอร์แม่ไม่ได้
  await as('gun');
  r = await row(ids.mom);
  assert.equal(r.big, false); assert.equal(r.simple, true);
  await look({ big: true, simple: true }, ids.mom);
  assert.equal((await row(ids.mom)).big, true);
  assert.match(await err('select public.fam_look_set($1, $2)', [{ phone: '0899999999' }, ids.mom]), /เจ้าตัวใส่เอง/);
  assert.match(await err('select public.fam_look_set($1, $2)', [{ big: true }, '99999999-9999-4999-8999-999999999999']), /ไม่พบ/);
  await look({ phone: '02-123-4567' });                                  // เบอร์บ้าน 9 หลักได้
  assert.equal((await one('select public.fam_me()')).me.phone, '021234567');

  // แม่ถูกปิดบัญชี → เบอร์แม่ไม่โผล่ · แม่เองตั้งอะไรไม่ได้
  await q('select public.fam_member_set($1, $2, $3, false)', [ids.mom, 'แม่', 'member']);
  await as('sis');
  assert.equal((await row(ids.mom)).phone, null);
  await as('mom');
  assert.match(await err('select public.fam_look_set($1)', [{ big: true }]), /ยังไม่ได้อยู่ในบ้าน/);

  // ลบเบอร์ (ส่งค่าว่าง)
  await as('gun');
  await q('select public.fam_member_set($1, $2, $3, true)', [ids.mom, 'แม่', 'member']);
  await as('mom');
  await look({ phone: '' });
  assert.equal((await one('select public.fam_me()')).me.phone, null);
  await as('sis');
  assert.equal((await row(ids.mom)).phone, null);
});

test('สวัสดีตอนเช้า: เห็นเฉพาะคนที่เจ้าของเลือก / กดซ้ำ = แก้ / เตือนวันละครั้ง / แจ้งเตือนไม่บอกอาการ', async () => {
  const { as, q, one, err, ids, outbox } = await family();
  const M = () => one('select public.fam_morning()');
  const at = (hhmm) => `select private.morning_tick((private.bkk_day()::timestamp + time '${hhmm}') at time zone 'Asia/Bangkok')`;
  const resetDay = async (id) => { await as('owner'); await q('update public.morning_cfg set reminded_on = null, alerted_on = null where member_id = $1', [id]); };
  for (const w of ['gun', 'mom', 'sis']) { await as(w); await q('select public.fam_push_save($1)', [SUB(w)]); }

  // คนนอก / ยังไม่อยู่ในบ้าน
  await as('anon');
  for (const f of ["fam_morning()", "fam_morning_send('good')", "fam_morning_set('{}')"])
    assert.match(await err('select public.' + f), /permission denied/);
  await as('out');
  assert.equal(await M(), null);
  assert.match(await err("select public.fam_morning_send('good')"), /ยังไม่ได้อยู่ในบ้าน/);
  await as('mom');
  for (const t of ['public.checkins', 'public.checkin_seen', 'public.care_watchers', 'public.morning_cfg'])
    assert.match(await err('select * from ' + t), /permission denied/);
  assert.match(await err('select private.morning_tick()'), /permission denied/);

  // แม่ยังไม่ได้ตั้ง: ส่งได้ (ได้การ์ด) แต่ไม่มีใครเห็น ไม่มีใครได้แจ้งเตือน
  let m = await M();
  assert.equal(m.me.on, false); assert.equal(m.me.set, false); assert.equal(m.me.alert_at, '18:00');
  assert.match(await err("select public.fam_morning_send('happy')"), /เลือกความรู้สึก/);
  await q("select public.fam_morning_send('unwell')");
  assert.equal((await outbox()).length, 0);
  await as('gun');
  assert.deepEqual((await M()).watch, []);

  // แม่เลือกให้กันรู้คนเดียว (ใส่ตัวเอง / คนนอก = ไม่ได้)
  await as('mom');
  assert.match(await err('select public.fam_morning_set($1)', [{ watchers: [ids.mom] }]), /เฉพาะคนในบ้าน/);
  assert.match(await err('select public.fam_morning_set($1)', [{ watchers: ['99999999-9999-4999-8999-999999999999'] }]), /เฉพาะคนในบ้าน/);
  assert.match(await err('select public.fam_morning_set($1)', [{ remind_at: '04:00' }]), /05:00–20:00/);
  assert.match(await err('select public.fam_morning_set($1)', [{ remind_at: '10:00', alert_at: '09:00' }]), /หลังเวลาเตือน/);
  await q('select public.fam_morning_set($1)', [{ on: true, remind_at: '09:30', alert_at: '17:00', watchers: [ids.gun] }]);
  m = await M();
  assert.equal(m.me.on, true); assert.equal(m.me.remind_at, '09:30'); assert.equal(m.me.alert_at, '17:00');
  assert.deepEqual(m.me.watchers, [ids.gun]);
  assert.equal(m.me.today.mood, 'unwell');

  // กดซ้ำวันเดียวกัน = แก้ ไม่เพิ่มแถว · เปลี่ยนเป็น "ไม่ค่อยสบาย" → กันได้แจ้งเตือน ไม่บอกอาการ · กดซ้ำไม่แจ้งซ้ำ
  await q("select public.fam_morning_send('good')");
  await q("select public.fam_morning_send('unwell')");
  await q("select public.fam_morning_send('unwell')");
  let ob = (await outbox()).filter(r => r.url === './#morning');
  assert.equal(ob.length, 1);
  assert.equal(ob[0].member_id, ids.gun);
  assert.match(ob[0].body, /^แม่อยากให้โทรหา/);
  assert.doesNotMatch(ob[0].body, /สบาย|ป่วย|เหนื่อย/);
  await as('owner');
  assert.equal(await one('select count(*)::int from public.checkins'), 1);

  // กันเห็น · เบียร์ (ไม่ได้ถูกเลือก) ไม่เห็น ทำ ❤ ไม่ได้
  await as('gun');
  m = await M();
  assert.equal(m.watch.length, 1);
  assert.equal(m.watch[0].id, ids.mom); assert.equal(m.watch[0].today.mood, 'unwell'); assert.equal(m.watch[0].seen, false);
  await as('sis');
  assert.deepEqual((await M()).watch, []);
  assert.match(await err('select public.fam_morning_seen($1)', [ids.mom]), /ไม่พบ/);

  // กันกด ❤ → แม่ได้แจ้งเตือนครั้งเดียว · แม่เห็นว่าใครเห็นแล้ว
  await as('gun');
  await q('select public.fam_morning_seen($1)', [ids.mom]);
  await q('select public.fam_morning_seen($1)', [ids.mom]);
  assert.equal((await M()).watch[0].seen, true);
  ob = (await outbox()).filter(r => r.member_id === ids.mom);
  assert.equal(ob.length, 1);
  assert.match(ob[0].body, /^กันเห็นสวัสดีของคุณแล้ว/);
  await as('mom');
  assert.deepEqual((await M()).me.seen.map(s => s.id), [ids.gun]);

  // เตือนตามเวลา: เบียร์เปิดใช้ ให้แม่รู้ · ยังไม่ส่ง
  await as('sis');
  await q('select public.fam_morning_set($1)', [{ on: true, remind_at: '10:00', alert_at: '18:00', watchers: [ids.mom] }]);
  await resetDay(ids.sis);
  const count = async () => (await outbox()).filter(r => r.url === './#morning').length;
  const before = await count();
  await q(at('09:55'));                                   // ยังไม่ถึงเวลา
  assert.equal(await count(), before);
  await q(at('10:05'));                                   // เตือนเบียร์เอง
  await q(at('10:15'));                                   // ไม่เตือนซ้ำ
  ob = (await outbox()).filter(r => r.url === './#morning').slice(before);
  assert.equal(ob.length, 1);
  assert.equal(ob[0].member_id, ids.sis);
  await q(at('18:05'));                                   // ถึงเวลาบอก → แม่ได้แจ้งเตือน
  await q(at('18:15'));
  ob = (await outbox()).filter(r => r.url === './#morning').slice(before);
  assert.equal(ob.length, 2);
  assert.equal(ob[1].member_id, ids.mom);
  assert.match(ob[1].body, /^เบียร์ยังไม่ได้ส่งสวัสดีวันนี้/);

  // ส่งแล้ว = ไม่เตือน · ปิดใช้ = ไม่เตือน ไม่มีใครเห็น
  await as('gun');
  await q('select public.fam_morning_set($1)', [{ on: true, alert_at: '', watchers: [ids.mom] }]);
  await q("select public.fam_morning_send('good')");
  await resetDay(ids.gun);
  const b2 = await count();
  await q(at('23:50'));
  assert.equal(await count(), b2);
  await as('sis');
  await q('select public.fam_morning_set($1)', [{ on: false }]);
  await resetDay(ids.sis);
  await q(at('23:50'));
  assert.equal(await count(), b2);
  await as('mom');
  assert.deepEqual((await M()).watch.map(w => w.id), [ids.gun]);
  assert.equal((await M()).watch[0].today.mood, 'good');

  // เปิดใช้วันแรกหลังเวลาบอกแล้ว = ไม่แจ้งย้อน
  await as('owner');
  await q('delete from public.morning_cfg where member_id = $1', [ids.sis]);
  await as('sis');
  await q('select public.fam_morning_set($1)', [{ on: true, remind_at: '05:00', alert_at: '05:10', watchers: [ids.mom] }]);
  const b3 = await count();
  await q(at('23:55'));
  // เวลาจริงตอนรันทดสอบหลัง 05:10 → ไม่แจ้ง · ก่อน 05:00 → แจ้งตามปกติ (ทั้ง 2 อย่างถูก)
  const nowT = await one("select to_char(now() at time zone 'Asia/Bangkok', 'HH24:MI')");
  if (nowT >= '05:10') assert.equal(await count(), b3);

  // คนที่ถูกเลือกถูกปิดบัญชี → ไม่เห็น ไม่ได้แจ้งเตือน
  await as('gun');
  await q('select public.fam_member_set($1, $2, $3, false)', [ids.mom, 'แม่', 'member']);
  await as('sis');
  await q('select public.fam_morning_set($1)', [{ watchers: [ids.gun] }]);
  await as('gun');
  assert.deepEqual((await M()).watch.map(w => w.id), [ids.sis]);
});

test('ขอความช่วยเหลือ: ถึงคนที่เลือก (ไม่เลือก = ทุกคน) / กดซ้ำไม่สแปม / ตอบแล้วเจ้าของเห็น / ปิด-ลบพิกัดตามเวลา', async () => {
  const { as, q, one, err, ids, outbox } = await family();
  const H = () => one('select public.fam_help()');
  const help = async () => (await outbox()).filter(r => r.kind === 'help');
  for (const w of ['gun', 'mom', 'sis']) { await as(w); await q('select public.fam_push_save($1)', [SUB(w)]); }

  // คนนอก / ยังไม่อยู่ในบ้าน / แตะตารางตรง
  await as('anon');
  for (const f of ['fam_help()', 'fam_help_send()', "fam_care_set('[]')"]) assert.match(await err('select public.' + f), /permission denied/);
  await as('out');
  assert.equal(await H(), null);
  assert.match(await err('select public.fam_help_send()'), /ยังไม่ได้อยู่ในบ้าน/);
  await as('mom');
  for (const t of ['public.help_calls', 'public.help_replies']) assert.match(await err('select * from ' + t), /permission denied/);
  assert.match(await err('select private.care_people($1)', [ids.mom]), /permission denied/);

  // แม่ยังไม่ได้เลือกใคร = บอกทุกคนในบ้านที่มีบัญชี
  let h = await H();
  assert.equal(h.chosen, false);
  assert.deepEqual(new Set(h.to), new Set([ids.gun, ids.sis]));
  assert.equal(h.mine, null);
  let r = await one('select public.fam_help_send()');
  assert.equal(r.sent, true); assert.equal(r.again, false);
  let ob = await help();
  assert.equal(ob.length, 2);
  assert.deepEqual(new Set(ob.map(x => x.member_id)), new Set([ids.gun, ids.sis]));
  for (const x of ob) { assert.match(x.body, /^แม่ขอความช่วยเหลือ/); assert.doesNotMatch(x.body, /[0-9]{2}\.[0-9]/); assert.equal(x.url, './#help'); }

  // กดซ้ำภายใน 1 นาที = เรื่องเดิม ไม่แจ้งซ้ำ · เกิน 1 นาที = แจ้งซ้ำ "ยังรอ"
  r = await one('select public.fam_help_send()');
  assert.equal(r.sent, false); assert.equal(r.again, true);
  assert.equal((await help()).length, 2);
  await as('owner'); await q("update public.help_calls set pinged_at = now() - interval '2 minutes'");
  await as('mom');
  r = await one('select public.fam_help_send()');
  assert.equal(r.sent, true);
  ob = await help();
  assert.equal(ob.length, 4);
  assert.match(ob[3].body, /^แม่ยังรอความช่วยเหลือ/);
  await as('owner');
  assert.equal(await one('select count(*)::int from public.help_calls'), 1);

  // ตำแหน่งครั้งเดียว (ไม่ได้เปิดแชร์ตำแหน่งก็ส่งได้) · ข้อมูลแปลกไม่รับ
  await as('mom');
  assert.match(await err('select public.fam_help_loc($1)', [{ lat: 'x', lng: 100 }]), /ตำแหน่งไม่ถูกต้อง/);
  assert.match(await err('select public.fam_help_loc($1)', [{ lat: 95, lng: 100 }]), /ตำแหน่งไม่ถูกต้อง/);
  await q('select public.fam_help_loc($1)', [{ lat: 13.75, lng: 100.5, acc: 12 }]);
  h = await H();
  assert.equal(h.mine.loc, true); assert.equal(h.mine.lat, undefined);   // เจ้าของไม่ต้องได้พิกัดกลับ
  await as('gun');
  h = await H();
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].member, ids.mom); assert.equal(h.calls[0].lat, 13.75);
  assert.match(await err('select public.fam_help_loc($1)', [{ lat: 13, lng: 100 }]), /ไม่มีเรื่องที่เปิดอยู่/);

  // กันตอบ "กำลังไป" → แม่ + เบียร์ได้แจ้งเตือน · ตอบเหมือนเดิมซ้ำ = ไม่แจ้ง · เปลี่ยนเป็นโทรแล้ว = แจ้ง
  const callId = h.calls[0].id;
  assert.match(await err('select public.fam_help_reply($1, $2)', [callId, 'maybe']), /ไม่ถูกต้อง/);
  const b1 = (await help()).length;
  await as('gun');
  await q('select public.fam_help_reply($1, $2)', [callId, 'going']);
  await q('select public.fam_help_reply($1, $2)', [callId, 'going']);
  ob = (await help()).slice(b1);
  assert.equal(ob.length, 2);
  assert.equal(ob.find(x => x.member_id === ids.mom).body, 'กันรับเรื่องแล้ว กำลังไปหาคุณ');
  assert.equal(ob.find(x => x.member_id === ids.sis).body, 'กันกำลังไปหาแม่');
  await as('mom');
  h = await H();
  assert.deepEqual(h.mine.replies.map(x => [x.id, x.kind]), [[ids.gun, 'going']]);
  await as('sis');
  assert.equal((await H()).calls[0].replies[0].kind, 'going');

  // ปิด: คนที่ได้รับปิดแบบ "กดผิด" ไม่ได้ · แม่ยกเลิกกดผิด → ทุกคนได้แจ้งเตือน · ปิดแล้วตอบ/ปิดซ้ำไม่ได้
  assert.match(await err('select public.fam_help_close($1, $2)', [callId, 'mistake']), /ไม่ถูกต้อง/);
  await as('mom');
  const b2 = (await help()).length;
  await as('mom');
  await q('select public.fam_help_close($1, $2)', [callId, 'mistake']);
  ob = (await help()).slice(b2);
  assert.deepEqual(new Set(ob.map(x => x.member_id)), new Set([ids.gun, ids.sis]));
  assert.match(ob[0].body, /^แม่ยกเลิกแล้ว กดผิด/);
  assert.equal((await H()).mine, null);
  await as('owner');
  assert.equal(await one('select count(*)::int from public.help_calls where lat is not null'), 0);   // ปิดแล้วลบพิกัดทันที
  await as('gun');
  assert.deepEqual((await H()).calls, []);
  assert.match(await err('select public.fam_help_reply($1, $2)', [callId, 'called']), /ปิดไปแล้ว/);
  assert.match(await err('select public.fam_help_close($1, $2)', [callId, 'ok']), /ปิดไปแล้ว/);

  // แม่เลือกให้เบียร์คนเดียว → เรื่องใหม่ถึงเบียร์ · กันไม่เห็น ตอบไม่ได้
  await as('mom');
  assert.match(await err('select public.fam_care_set($1)', [[ids.mom]]), /เฉพาะคนในบ้าน/);
  assert.match(await err('select public.fam_care_set($1)', [{ a: 1 }]), /ไม่ถูกต้อง/);
  await q('select public.fam_care_set($1)', [[ids.sis]]);
  h = await H();
  assert.equal(h.chosen, true); assert.deepEqual(h.to, [ids.sis]);
  const b3 = (await help()).length;
  await as('mom');
  r = await one('select public.fam_help_send()');
  assert.deepEqual(r.to, [ids.sis]);
  ob = (await help()).slice(b3);
  assert.deepEqual(ob.map(x => x.member_id), [ids.sis]);
  await as('gun');
  assert.deepEqual((await H()).calls, []);
  assert.match(await err('select public.fam_help_reply($1, $2)', [r.id, 'going']), /ไม่พบ/);
  assert.match(await err('select public.fam_help_close($1, $2)', [r.id, 'ok']), /ไม่พบ/);

  // เบียร์ปิด "เรียบร้อย" → แม่ได้แจ้งเตือน
  await as('sis');
  const b4 = (await help()).length;
  await as('sis');
  await q('select public.fam_help_close($1, $2)', [r.id, 'ok']);
  ob = (await help()).slice(b4);
  assert.deepEqual(ob.map(x => [x.member_id, x.body]), [[ids.mom, 'เบียร์ปิดเรื่องแล้ว เรียบร้อยดี']]);

  // ใช้รายชื่อเดียวกับสวัสดีตอนเช้า
  await as('mom');
  assert.deepEqual((await one('select public.fam_morning()')).me.watchers, [ids.sis]);
  await q('select public.fam_morning_set($1)', [{ watchers: [ids.gun, ids.sis] }]);
  assert.deepEqual(new Set((await H()).to), new Set([ids.gun, ids.sis]));

  // เปิดค้างเกิน 24 ชม. = ปิดเอง + ลบพิกัด
  await q('select public.fam_help_send()');
  await q('select public.fam_help_loc($1)', [{ lat: 13.7, lng: 100.4 }]);
  await as('owner');
  await q("update public.help_calls set at = now() - interval '25 hours', loc_at = now() - interval '25 hours' where closed_at is null");
  await q('select private.housekeeping()');
  assert.equal(await one("select count(*)::int from public.help_calls where closed_at is null"), 0);
  assert.equal(await one("select count(*)::int from public.help_calls where lat is not null"), 0);
  assert.equal(await one("select closed_how from public.help_calls order by at limit 1"), 'auto');
});

test('ถามก่อนโอน: ถึงคนที่เลือก / แจ้งเตือนไม่บอกเรื่อง / คำตอบขึ้นจอเจ้าของ / รูปเห็นเฉพาะคนในเรื่อง / คำลับเห็นเฉพาะคนที่เลือก / ปิดแล้วลบ', async () => {
  const { as, q, one, err, ids, outbox } = await family();
  const A = () => one('select public.fam_ask()');
  const asks = async () => (await outbox()).filter(r => r.kind === 'ask');
  const PIC = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(400) + '==';
  for (const w of ['gun', 'mom', 'sis']) { await as(w); await q('select public.fam_push_save($1)', [SUB(w)]); }

  // คนนอก / ยังไม่อยู่ในบ้าน / แตะตารางตรง
  await as('anon');
  for (const f of ['fam_ask()', "fam_ask_send('{}')", 'fam_ask_word()', "fam_ask_cfg('{}')"]) assert.match(await err('select public.' + f), /permission denied/);
  await as('out');
  assert.equal(await A(), null);
  assert.equal(await one('select public.fam_ask_word()'), null);
  assert.match(await err('select public.fam_ask_send($1)', [{ kind: 'kin' }]), /ยังไม่ได้อยู่ในบ้าน/);
  await as('mom');
  for (const t of ['ask_calls', 'ask_photos', 'ask_replies', 'scam_cfg', 'scam_word_viewers']) assert.match(await err('select * from public.' + t), /permission denied/);
  assert.match(await err('select private.ask_tell($1, null, $2)', [ids.mom, 'x']), /permission denied/);

  // แม่เลือกให้เบียร์คนเดียว → ถามแล้วถึงเบียร์คนเดียว · ข้อความไม่บอกว่าเรื่องอะไร
  await q('select public.fam_care_set($1)', [[ids.sis]]);
  assert.match(await err('select public.fam_ask_send($1)', [{ kind: 'hack' }]), /เลือกก่อน/);
  assert.match(await err('select public.fam_ask_send($1)', [{}]), /เลือกก่อน/);
  let r = await one('select public.fam_ask_send($1)', [{ kind: 'official' }]);
  assert.equal(r.sent, true); assert.equal(r.again, false); assert.deepEqual(r.to, [ids.sis]);
  let ob = await asks();
  assert.deepEqual(ob.map(x => [x.member_id, x.body, x.url]), [[ids.sis, 'แม่อยากถามอะไรด่วน เปิดแอปดูหน่อย', './#ask']]);
  for (const x of ob) assert.doesNotMatch(x.body, /โอน|ตำรวจ|ธนาคาร|ลิงก์|เงิน/);
  const callId = r.id;

  // กดซ้ำภายใน 1 นาที = ไม่แจ้งซ้ำ · เกิน 1 นาที = "ยังรอคำตอบ" · เรื่องเปิดได้ทีละเรื่อง
  r = await one('select public.fam_ask_send($1)', [{ kind: 'kin' }]);
  assert.equal(r.sent, false); assert.equal(r.id, callId);
  await as('owner'); await q("update public.ask_calls set pinged_at = now() - interval '2 minutes'");
  await as('mom');
  r = await one('select public.fam_ask_send($1)', [null]);
  assert.equal(r.sent, true); assert.equal(r.again, true);
  assert.match((await asks()).at(-1).body, /^แม่ยังรอคำตอบ/);
  await as('owner');
  assert.equal(await one('select count(*)::int from public.ask_calls'), 1);
  assert.equal(await one('select kind from public.ask_calls'), 'official');

  // เล่าเพิ่ม + รูปหน้าจอ (เจ้าของเท่านั้น · รูปแปลกไม่รับ)
  await as('mom');
  await q('select public.fam_ask_more($1, $2)', [callId, { note: '  เขาบอกเป็นตำรวจ ' + 'ก'.repeat(300) }]);
  assert.match(await err('select public.fam_ask_more($1, $2)', [callId, { photo: 'data:image/png;base64,AAAA' }]), /รูปนี้ใช้ไม่ได้/);
  assert.match(await err('select public.fam_ask_more($1, $2)', [callId, { photo: 'data:image/jpeg;base64,<script>' }]), /รูปนี้ใช้ไม่ได้/);
  assert.match(await err('select public.fam_ask_more($1, $2)', [callId, { note: 5 }]), /ไม่ถูกต้อง/);
  await q('select public.fam_ask_more($1, $2)', [callId, { photo: PIC }]);
  let a = await A();
  assert.equal(a.mine.id, callId); assert.equal(a.mine.kind, 'official'); assert.equal(a.mine.photo, true);
  assert.equal(a.mine.note.length, 200); assert.match(a.mine.note, /^เขาบอกเป็นตำรวจ/);
  assert.equal(a.mine.data, undefined);                          // รูปไม่มาพร้อมรายการ ต้องขอแยก
  assert.equal(await one('select public.fam_ask_photo($1)', [callId]), PIC);
  await as('sis');
  assert.match(await err('select public.fam_ask_more($1, $2)', [callId, { note: 'แอบแก้' }]), /ไม่พบ/);

  // เบียร์เห็นเรื่อง + รูป · กัน (ผู้ดูแล แต่ไม่ได้ถูกเลือก) ไม่เห็น ดูรูปไม่ได้ ตอบไม่ได้
  a = await A();
  assert.equal(a.calls.length, 1);
  assert.equal(a.calls[0].member, ids.mom); assert.equal(a.calls[0].kind, 'official'); assert.equal(a.calls[0].photo, true);
  assert.equal(await one('select public.fam_ask_photo($1)', [callId]), PIC);
  await as('gun');
  assert.deepEqual((await A()).calls, []);
  assert.equal(await one('select public.fam_ask_photo($1)', [callId]), null);
  assert.match(await err('select public.fam_ask_reply($1, $2)', [callId, 'wait']), /ไม่พบ/);
  assert.match(await err('select public.fam_ask_close($1, $2)', [callId, 'ok']), /ไม่พบ/);

  // เบียร์ตอบ "อย่าเพิ่งโอน" → แม่ได้แจ้งเตือนพร้อมคำตอบ · ตอบซ้ำแบบเดิม = ไม่แจ้ง · คำตอบขึ้นจอแม่
  await as('sis');
  assert.match(await err('select public.fam_ask_reply($1, $2)', [callId, 'ok']), /ไม่ถูกต้อง/);
  const b1 = (await asks()).length;
  await as('sis');
  await q('select public.fam_ask_reply($1, $2)', [callId, 'wait']);
  await q('select public.fam_ask_reply($1, $2)', [callId, 'wait']);
  ob = (await asks()).slice(b1);
  assert.deepEqual(ob.map(x => [x.member_id, x.body]), [[ids.mom, 'เบียร์บอกว่า อย่าเพิ่งโอน รอก่อน']]);
  await as('mom');
  a = await A();
  assert.deepEqual(a.mine.replies.map(x => [x.id, x.kind]), [[ids.sis, 'wait']]);

  // ปิด: เบียร์ปิด "กดผิด" ไม่ได้ · แม่ปิด "เรียบร้อย" → ลบรูป + ข้อความ · เบียร์ได้แจ้งเตือน · ปิดแล้วทำอะไรต่อไม่ได้
  await as('sis');
  assert.match(await err('select public.fam_ask_close($1, $2)', [callId, 'mistake']), /ไม่ถูกต้อง/);
  const b2 = (await asks()).length;
  await as('mom');
  await q('select public.fam_ask_close($1, $2)', [callId, 'ok']);
  ob = (await asks()).slice(b2);
  assert.deepEqual(ob.map(x => [x.member_id, x.body]), [[ids.sis, 'แม่บอกว่าเรียบร้อยแล้ว ไม่ต้องห่วง']]);
  assert.equal((await A()).mine, null);
  await as('owner');
  assert.equal(await one('select count(*)::int from public.ask_photos'), 0);
  assert.equal(await one('select note from public.ask_calls'), '');
  await as('sis');
  assert.deepEqual((await A()).calls, []);
  assert.equal(await one('select public.fam_ask_photo($1)', [callId]), null);
  assert.match(await err('select public.fam_ask_reply($1, $2)', [callId, 'call']), /ปิดไปแล้ว/);

  // ไม่เลือกใคร = ทุกคนที่มีบัญชี · กันตอบ "เดี๋ยวโทรหา" → แม่ได้คำตอบ เบียร์ได้แค่ "รับเรื่องแล้ว" · แม่ยกเลิกกดผิด
  await as('mom');
  await q('select public.fam_care_set($1)', [[]]);
  r = await one('select public.fam_ask_send($1)', [{ kind: 'link' }]);
  assert.deepEqual(new Set(r.to), new Set([ids.gun, ids.sis]));
  await as('gun');
  const b3 = (await asks()).length;
  await as('gun');
  await q('select public.fam_ask_reply($1, $2)', [r.id, 'call']);
  ob = (await asks()).slice(b3);
  assert.equal(ob.find(x => x.member_id === ids.mom).body, 'กันจะโทรหาเดี๋ยวนี้ รอรับสายนะ');
  assert.equal(ob.find(x => x.member_id === ids.sis).body, 'กันรับเรื่องของแม่แล้ว');
  await as('mom');
  await q('select public.fam_ask_close($1, $2)', [r.id, 'mistake']);
  assert.match((await asks()).at(-1).body, /^แม่ยกเลิกแล้ว กดผิด/);

  // คำลับ: ผู้ดูแลตั้ง + เลือกแม่ → แม่เห็น เบียร์ไม่เห็น (รู้แค่ว่ามี) · คนอื่นตั้งไม่ได้ · ข้อมูลแปลกไม่รับ
  await as('sis');
  assert.match(await err('select public.fam_ask_cfg($1)', [{ word: 'แอบตั้ง' }]), /เฉพาะผู้ดูแล/);
  assert.deepEqual((await A()).word, { set: false, see: false });
  await as('gun');
  assert.match(await err('select public.fam_ask_cfg($1)', [{ word: 'ก' }]), /2–40/);
  assert.match(await err('select public.fam_ask_cfg($1)', [{ viewers: [U.out] }]), /เฉพาะคนในบ้าน/);
  assert.match(await err('select public.fam_ask_cfg($1)', [{ tips: [1, 2] }]), /ไม่ถูกต้อง/);
  assert.match(await err('select public.fam_ask_cfg($1)', [{ tips: Array(9).fill('ระวัง') }]), /ไม่เกิน 8/);
  await q('select public.fam_ask_cfg($1)', [{ word: '  ข้าวเหนียว   มะม่วง ', viewers: [ids.mom], tips: ['ตำรวจไม่โทรสั่งให้โอน', '  ', 'ไม่กดลิงก์'] }]);
  a = await A();
  assert.deepEqual(a.word, { set: true, see: true });
  assert.deepEqual(a.viewers, [ids.mom]);
  assert.equal(await one('select public.fam_ask_word()'), 'ข้าวเหนียว มะม่วง');
  await as('mom');
  a = await A();
  assert.deepEqual(a.word, { set: true, see: true });
  assert.equal(a.viewers, null);                                  // รายชื่อคนเห็นคำลับ เห็นเฉพาะผู้ดูแล
  assert.deepEqual(a.tips, ['ตำรวจไม่โทรสั่งให้โอน', 'ไม่กดลิงก์']);
  assert.equal(await one('select public.fam_ask_word()'), 'ข้าวเหนียว มะม่วง');
  await as('sis');
  a = await A();
  assert.deepEqual(a.word, { set: true, see: false });
  assert.deepEqual(a.tips, ['ตำรวจไม่โทรสั่งให้โอน', 'ไม่กดลิงก์']);   // มุกทุกคนเห็น
  assert.equal(await one('select public.fam_ask_word()'), null);
  await as('gun');
  await q('select public.fam_ask_cfg($1)', [{ tips: null, word: null }]);
  a = await A();
  assert.equal(a.tips, null); assert.deepEqual(a.word, { set: false, see: true });

  // ค้างเกิน 24 ชม. = ปิดเอง + ลบรูป/ข้อความ · เกิน 90 วันลบทิ้ง
  await as('mom');
  r = await one('select public.fam_ask_send($1)', [{ kind: 'app' }]);
  await q('select public.fam_ask_more($1, $2)', [r.id, { note: 'ให้ลงแอป', photo: PIC }]);
  await as('owner');
  await q("update public.ask_calls set at = now() - interval '25 hours' where closed_at is null");
  await q('select private.housekeeping()');
  assert.equal(await one('select count(*)::int from public.ask_calls where closed_at is null'), 0);
  assert.equal(await one('select count(*)::int from public.ask_photos'), 0);
  assert.equal(await one("select closed_how || '|' || note from public.ask_calls where id = $1", [r.id]), 'auto|');
  await q("update public.ask_calls set at = now() - interval '91 days'");
  await q('select private.housekeeping()');
  assert.equal(await one('select count(*)::int from public.ask_calls'), 0);
});
