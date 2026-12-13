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
