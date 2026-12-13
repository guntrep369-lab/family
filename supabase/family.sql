-- ════════════════════════════════════════════════════════════════════════════
--  บ้านเรา — แอปครอบครัว (Supabase)
--
--  วางซ้ำได้ทุกเมื่อ ไม่ลบข้อมูลที่มีอยู่
--
--  หลัก
--   • คนแรกที่สมัครเป็น "ผู้ดูแล" คนต่อไปต้องขอเข้าบ้าน แล้วผู้ดูแลกดรับ
--   • คนในบ้าน (members) มีหรือไม่มีบัญชีก็ได้ — เช่นใส่ "แม่" ไว้ก่อน แม่สมัครทีหลังแล้วผู้ดูแลผูกบัญชีให้
--     ลืมรหัสก็สมัครใหม่แล้วผูกกับชื่อเดิม ข้อมูลเดิมไม่หาย
--   • หนี้แต่ละก้อนเห็นได้แค่ 2 คน: คนยืม กับ คนให้ยืม (ผู้ดูแลก็ไม่เห็นหนี้ของคนอื่น)
--   • เขียนตารางตรง ๆ ไม่ได้ ต้องผ่านฟังก์ชัน fam_* ที่ตรวจสิทธิ์ทุกครั้ง
--   • รายการที่อีกฝ่ายกดยืนยันแล้ว แก้ / ลบไม่ได้ จนกว่าคนที่ยืนยันจะกดยกเลิก
-- ════════════════════════════════════════════════════════════════════════════

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ── ตาราง ───────────────────────────────────────────────────────────────────
create table if not exists public.members (
  id      uuid primary key default gen_random_uuid(),
  user_id uuid unique,                                   -- บัญชีที่ผูกไว้ (ว่าง = ยังไม่มีบัญชี)
  email   text not null default '',
  name    text not null check (length(name) between 1 and 40),
  role    text not null default 'member' check (role in ('admin', 'member')),
  active  boolean not null default true,
  at      timestamptz not null default now()
);

create table if not exists public.join_requests (
  user_id uuid primary key,
  email   text not null default '',
  name    text not null check (length(name) between 1 and 40),
  at      timestamptz not null default now()
);

create table if not exists public.debts (
  id          uuid primary key default gen_random_uuid(),
  lender      uuid not null references public.members (id),   -- คนให้ยืม
  borrower    uuid not null references public.members (id),   -- คนยืม
  title       text not null default '' check (length(title) <= 60),
  plan_amount numeric(12, 2) check (plan_amount is null or plan_amount > 0),  -- ผ่อนเดือนละ
  plan_day    smallint check (plan_day between 1 and 31),                       -- คืนทุกวันที่
  note        text not null default '' check (length(note) <= 300),
  closed      boolean not null default false,
  created_by  uuid not null references public.members (id),
  at          timestamptz not null default now(),
  check (lender <> borrower)
);
create index if not exists debts_lender on public.debts (lender);
create index if not exists debts_borrower on public.debts (borrower);
create index if not exists debts_created_by on public.debts (created_by);

create table if not exists public.debt_entries (
  id         uuid primary key default gen_random_uuid(),
  debt_id    uuid not null references public.debts (id) on delete cascade,
  kind       text not null check (kind in ('borrow', 'repay')),
  amount     numeric(12, 2) not null check (amount > 0 and amount < 10000000000),
  on_date    date not null,
  note       text not null default '' check (length(note) <= 200),
  slip       text check (slip is null or length(slip) <= 200),   -- ที่อยู่รูปสลิปใน storage
  created_by uuid not null references public.members (id),
  at         timestamptz not null default now(),
  ok_by      uuid references public.members (id),                 -- อีกฝ่ายกดยืนยัน
  ok_at      timestamptz
);
create index if not exists debt_entries_debt on public.debt_entries (debt_id, on_date);
create index if not exists debt_entries_created_by on public.debt_entries (created_by);
create index if not exists debt_entries_ok_by on public.debt_entries (ok_by);

-- รหัสเชิญ 6 หลัก สำหรับคนที่ไม่มีอีเมล — 1 ชื่อมีได้ 1 รหัส ใช้ครั้งเดียว เก็บแค่ค่าแฮช
create table if not exists public.invites (
  member_id  uuid primary key references public.members (id) on delete cascade,
  code_hash  text not null unique,
  expires_at timestamptz not null,
  created_by uuid references public.members (id) on delete set null,
  at         timestamptz not null default now()
);
create index if not exists invites_created_by on public.invites (created_by);

-- ใส่รหัสเชิญผิด — เกิน 20 ครั้งใน 1 ชั่วโมง ปิดรับรหัสเชิญทั้งบ้านชั่วคราว (กันสุ่มรหัส)
create table if not exists public.invite_fails (
  id bigint generated always as identity primary key,
  at timestamptz not null default now()
);
create index if not exists invite_fails_at on public.invite_fails (at);

alter table public.members enable row level security;
alter table public.join_requests enable row level security;
alter table public.debts enable row level security;
alter table public.debt_entries enable row level security;
alter table public.invites enable row level security;
alter table public.invite_fails enable row level security;

revoke all on public.invites, public.invite_fails from anon, authenticated;
revoke all on public.members, public.join_requests from anon, authenticated;
revoke all on public.debts, public.debt_entries from anon;
revoke insert, update, delete, truncate on public.debts, public.debt_entries from authenticated;
grant select on public.debts, public.debt_entries to authenticated;

-- ── ตัวช่วย (อยู่ใน private — เรียกผ่าน API ไม่ได้) ────────────────────────────
create or replace function private.my_mid() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.members where user_id = (select auth.uid()) and active
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = (select auth.uid()) and active and role = 'admin')
$$;

create or replace function private.is_party(p_debt uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.debts d where d.id = p_debt and private.my_mid() in (d.lender, d.borrower))
$$;

-- รูปสลิปเก็บที่ slips/<debt id>/<ชื่อไฟล์> — เปิดได้เฉพาะ 2 คนของหนี้ก้อนนั้น
create or replace function private.slip_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{6,60}\.(jpg|jpeg|png|webp)$'
      then private.is_party(substr(p_name, 1, 36)::uuid)
    else false end
$$;

revoke all on function private.my_mid(), private.is_admin(), private.is_party(uuid), private.slip_ok(text) from public, anon;
grant execute on function private.my_mid(), private.is_admin(), private.is_party(uuid), private.slip_ok(text) to authenticated;

-- ── ใครอ่านอะไรได้ ───────────────────────────────────────────────────────────
drop policy if exists debts_read on public.debts;
create policy debts_read on public.debts for select to authenticated
  using ((select private.my_mid()) in (lender, borrower));

drop policy if exists debt_entries_read on public.debt_entries;
create policy debt_entries_read on public.debt_entries for select to authenticated
  using (debt_id in (select d.id from public.debts d));   -- ตาราง debts กรองด้วยกฎข้างบนอยู่แล้ว

-- ── ต้องมีผู้ดูแลที่มีบัญชีและใช้งานอยู่อย่างน้อย 1 คนเสมอ ───────────────────────
create or replace function private.keep_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.members) and
     not exists (select 1 from public.members where role = 'admin' and active and user_id is not null) then
    raise exception 'ต้องเหลือผู้ดูแลที่ใช้งานอยู่อย่างน้อย 1 คน' using errcode = 'P0001';
  end if;
  return null;
end $$;
drop trigger if exists members_keep_admin on public.members;
create trigger members_keep_admin after update or delete on public.members
  for each statement execute function private.keep_admin();

-- ── เช็กว่าเซิร์ฟเวอร์ยังตื่น (ใช้กับงานปลุกทุกวัน) ───────────────────────────────
create or replace function public.fam_ping() returns text
language sql stable set search_path = '' as $$ select 'ok'::text $$;

-- ── ฉันเป็นใคร ───────────────────────────────────────────────────────────────
create or replace function public.fam_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select * from public.members where user_id = (select auth.uid()))
  select jsonb_build_object(
    'empty',   not exists (select 1 from public.members),
    'me',      (select to_jsonb(me) from me),
    'request', (select to_jsonb(r) from public.join_requests r where r.user_id = (select auth.uid())),
    'members', case when exists (select 1 from me where active) then (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id, 'name', m.name, 'role', m.role, 'active', m.active, 'linked', m.user_id is not null,
          'email', case when (select role from me) = 'admin' then m.email end,
          'invite_until', case when (select role from me) = 'admin' then
            (select i.expires_at from public.invites i where i.member_id = m.id and i.expires_at > now()) end) order by m.at), '[]'::jsonb)
        from public.members m)
      else '[]'::jsonb end,
    'requests', case when exists (select 1 from me where active and role = 'admin') then (
        select coalesce(jsonb_agg(to_jsonb(r) order by r.at), '[]'::jsonb) from public.join_requests r)
      else '[]'::jsonb end)
$$;

-- ── คนแรก: เป็นผู้ดูแล (ได้ครั้งเดียวตอนบ้านยังว่าง) ──────────────────────────────
create or replace function public.fam_claim_first(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text := left(trim(coalesce(p_name, '')), 40);
begin
  if auth.uid() is null then raise exception 'ยังไม่ได้เข้าสู่ระบบ' using errcode = 'P0001'; end if;
  if v_name = '' then raise exception 'ใส่ชื่อก่อน' using errcode = 'P0001'; end if;
  if coalesce(auth.jwt() ->> 'email', '') = '' then
    raise exception 'ผู้ดูแลคนแรกต้องเข้าด้วยอีเมล (ไว้กู้บัญชีตอนเปลี่ยนเครื่อง)' using errcode = 'P0001';
  end if;
  lock table public.members in exclusive mode;
  if exists (select 1 from public.members) then
    raise exception 'บ้านนี้มีผู้ดูแลแล้ว — กดขอเข้าบ้านแทน' using errcode = 'P0001';
  end if;
  insert into public.members (user_id, email, name, role)
  values (auth.uid(), coalesce(auth.jwt() ->> 'email', ''), v_name, 'admin');
  delete from public.join_requests where user_id = auth.uid();
end $$;

-- ── คนใหม่: ขอเข้าบ้าน ──────────────────────────────────────────────────────────
create or replace function public.fam_request(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text := left(trim(coalesce(p_name, '')), 40);
begin
  if auth.uid() is null then raise exception 'ยังไม่ได้เข้าสู่ระบบ' using errcode = 'P0001'; end if;
  if v_name = '' then raise exception 'ใส่ชื่อก่อน' using errcode = 'P0001'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'บัญชีนี้อยู่ในบ้านแล้ว' using errcode = 'P0001';
  end if;
  if coalesce(auth.jwt() ->> 'email', '') = '' then
    raise exception 'ขอรหัสเชิญจากผู้ดูแลในบ้านแทน' using errcode = 'P0001';
  end if;
  insert into public.join_requests (user_id, email, name)
  values (auth.uid(), coalesce(auth.jwt() ->> 'email', ''), v_name)
  on conflict (user_id) do update set name = excluded.name, at = now();
end $$;

-- ── ผู้ดูแล: รับคนเข้าบ้าน (p_member ว่าง = คนใหม่ / ใส่ = ผูกกับชื่อที่มีอยู่แล้ว) ──
create or replace function public.fam_approve(p_user uuid, p_member uuid default null, p_role text default 'member') returns void
language plpgsql security definer set search_path = '' as $$
declare r public.join_requests;
begin
  if not private.is_admin() then raise exception 'เฉพาะผู้ดูแล' using errcode = 'P0001'; end if;
  if coalesce(p_role, '') not in ('admin', 'member') then raise exception 'สิทธิ์ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  select * into r from public.join_requests where user_id = p_user for update;
  if not found then raise exception 'ไม่พบคำขอนี้ (อาจรับไปแล้ว)' using errcode = 'P0001'; end if;
  if exists (select 1 from public.members where user_id = p_user) then
    raise exception 'บัญชีนี้อยู่ในบ้านแล้ว' using errcode = 'P0001';
  end if;
  if p_member = private.my_mid() then raise exception 'ผูกกับชื่อของตัวเองไม่ได้' using errcode = 'P0001'; end if;
  if p_member is null then
    insert into public.members (user_id, email, name, role) values (r.user_id, r.email, r.name, p_role);
  else
    update public.members set user_id = r.user_id, email = r.email, active = true, role = p_role
     where id = p_member;
    if not found then raise exception 'ไม่พบชื่อนี้ในบ้าน' using errcode = 'P0001'; end if;
  end if;
  delete from public.join_requests where user_id = p_user;
end $$;

create or replace function public.fam_reject(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'เฉพาะผู้ดูแล' using errcode = 'P0001'; end if;
  delete from public.join_requests where user_id = p_user;
end $$;

-- ── ผู้ดูแล: เพิ่มชื่อคนในบ้านที่ยังไม่มีบัญชี (เช่น แม่) ───────────────────────────
create or replace function public.fam_add_person(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_name text := left(trim(coalesce(p_name, '')), 40);
begin
  if not private.is_admin() then raise exception 'เฉพาะผู้ดูแล' using errcode = 'P0001'; end if;
  if v_name = '' then raise exception 'ใส่ชื่อก่อน' using errcode = 'P0001'; end if;
  insert into public.members (name) values (v_name) returning id into v_id;
  return v_id;
end $$;

-- ── ผู้ดูแล: แก้ชื่อ / สิทธิ์ / ปิดใช้งาน ────────────────────────────────────────────
create or replace function public.fam_member_set(p_id uuid, p_name text, p_role text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text := left(trim(coalesce(p_name, '')), 40);
begin
  if not private.is_admin() then raise exception 'เฉพาะผู้ดูแล' using errcode = 'P0001'; end if;
  if v_name = '' then raise exception 'ใส่ชื่อก่อน' using errcode = 'P0001'; end if;
  if coalesce(p_role, '') not in ('admin', 'member') then raise exception 'สิทธิ์ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  update public.members set name = v_name, role = p_role, active = coalesce(p_active, true) where id = p_id;
  if not found then raise exception 'ไม่พบชื่อนี้ในบ้าน' using errcode = 'P0001'; end if;
end $$;

-- ── ทุกคน: เปลี่ยนชื่อตัวเอง ─────────────────────────────────────────────────────
create or replace function public.fam_set_my_name(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text := left(trim(coalesce(p_name, '')), 40);
begin
  if private.my_mid() is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if v_name = '' then raise exception 'ใส่ชื่อก่อน' using errcode = 'P0001'; end if;
  update public.members set name = v_name where id = private.my_mid();
end $$;

-- ── หนี้: สร้าง / แก้ ────────────────────────────────────────────────────────────
-- p: {id?, other, i_am: 'borrower'|'lender', title, plan_amount, plan_day, note, closed,
--     first_amount?, first_date?, first_note?}   (first_* ใช้ตอนสร้างใหม่ = ยอดยืมก้อนแรก)
create or replace function public.fam_debt_save(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_mid();
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_other uuid := nullif(p ->> 'other', '')::uuid;
  v_plan numeric := nullif(p ->> 'plan_amount', '')::numeric;
  v_day smallint := nullif(p ->> 'plan_day', '')::smallint;
  v_first numeric := nullif(p ->> 'first_amount', '')::numeric;
  v_date date := coalesce(nullif(p ->> 'first_date', '')::date, current_date);
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if v_plan is not null and v_plan <= 0 then v_plan := null; end if;
  if v_id is null then
    if v_other is null or v_other = v_me or not exists (select 1 from public.members where id = v_other and active) then
      raise exception 'เลือกคนที่ยืมด้วยก่อน' using errcode = 'P0001';
    end if;
    if coalesce(p ->> 'i_am', '') not in ('borrower', 'lender') then
      raise exception 'เลือกก่อนว่าเราเป็นคนยืมหรือคนให้ยืม' using errcode = 'P0001';
    end if;
    insert into public.debts (lender, borrower, title, plan_amount, plan_day, note, created_by)
    values (case when p ->> 'i_am' = 'borrower' then v_other else v_me end,
            case when p ->> 'i_am' = 'borrower' then v_me else v_other end,
            left(trim(coalesce(p ->> 'title', '')), 60), v_plan, v_day,
            left(trim(coalesce(p ->> 'note', '')), 300), v_me)
    returning id into v_id;
    if v_first is not null and v_first > 0 then
      if v_date > current_date + 1 then raise exception 'วันที่อยู่ในอนาคต' using errcode = 'P0001'; end if;
      insert into public.debt_entries (debt_id, kind, amount, on_date, note, created_by)
      values (v_id, 'borrow', round(v_first, 2), v_date, left(trim(coalesce(p ->> 'first_note', '')), 200), v_me);
    end if;
  else
    update public.debts set
      title = left(trim(coalesce(p ->> 'title', '')), 60),
      plan_amount = v_plan, plan_day = v_day,
      note = left(trim(coalesce(p ->> 'note', '')), 300),
      closed = coalesce((p ->> 'closed')::boolean, false)
    where id = v_id and v_me in (lender, borrower);
    if not found then raise exception 'ไม่พบหนี้ก้อนนี้' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end $$;

-- ลบได้เฉพาะคนที่สร้าง — คืนรายชื่อรูปสลิปให้หน้าแอปลบไฟล์ต่อ
create or replace function public.fam_debt_delete(p_id uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare v_slips text[];
begin
  if not exists (select 1 from public.debts where id = p_id and created_by = private.my_mid()) then
    raise exception 'ลบได้เฉพาะคนที่สร้างหนี้ก้อนนี้' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(slip), '{}') into v_slips from public.debt_entries where debt_id = p_id and slip is not null;
  delete from public.debts where id = p_id;
  return v_slips;
end $$;

-- ── รายการ ยืม / คืน ──────────────────────────────────────────────────────────────
-- p: {id?, debt_id, kind: 'borrow'|'repay', amount, on_date, note, slip}
create or replace function public.fam_entry_save(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_mid();
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_debt uuid := nullif(p ->> 'debt_id', '')::uuid;
  v_amt numeric := round(nullif(p ->> 'amount', '')::numeric, 2);
  v_date date := nullif(p ->> 'on_date', '')::date;
  v_slip text := nullif(p ->> 'slip', '');
  e public.debt_entries;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'kind', '') not in ('borrow', 'repay') then raise exception 'เลือกว่ายืมหรือคืน' using errcode = 'P0001'; end if;
  if v_amt is null or v_amt <= 0 then raise exception 'ใส่จำนวนเงินมากกว่า 0' using errcode = 'P0001'; end if;
  if v_date is null then raise exception 'ใส่วันที่' using errcode = 'P0001'; end if;
  if v_date > current_date + 1 or v_date < date '2000-01-01' then raise exception 'วันที่ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  if v_id is not null then
    select * into e from public.debt_entries where id = v_id for update;
    if not found then raise exception 'ไม่พบรายการนี้' using errcode = 'P0001'; end if;
    v_debt := e.debt_id;
  end if;
  if v_debt is null or not private.is_party(v_debt) then raise exception 'ไม่พบหนี้ก้อนนี้' using errcode = 'P0001'; end if;
  if v_slip is not null and not (v_slip like v_debt::text || '/%' and private.slip_ok(v_slip)) then
    raise exception 'รูปสลิปไม่ถูกที่' using errcode = 'P0001';
  end if;
  if v_id is null then
    insert into public.debt_entries (debt_id, kind, amount, on_date, note, slip, created_by)
    values (v_debt, p ->> 'kind', v_amt, v_date, left(trim(coalesce(p ->> 'note', '')), 200), v_slip, v_me)
    returning id into v_id;
  else
    if e.created_by <> v_me then raise exception 'แก้ได้เฉพาะคนที่จดรายการนี้' using errcode = 'P0001'; end if;
    if e.ok_at is not null then raise exception 'อีกฝ่ายยืนยันแล้ว — ให้เขากดยกเลิกยืนยันก่อนจึงแก้ได้' using errcode = 'P0001'; end if;
    update public.debt_entries set kind = p ->> 'kind', amount = v_amt, on_date = v_date,
      note = left(trim(coalesce(p ->> 'note', '')), 200), slip = v_slip
    where id = v_id;
  end if;
  return v_id;
end $$;

-- ลบรายการ — คืนที่อยู่รูปสลิป (ถ้ามี) ให้หน้าแอปลบไฟล์ต่อ
create or replace function public.fam_entry_delete(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare e public.debt_entries;
begin
  select * into e from public.debt_entries where id = p_id for update;
  if not found or not private.is_party(e.debt_id) then raise exception 'ไม่พบรายการนี้' using errcode = 'P0001'; end if;
  if e.created_by <> private.my_mid() then raise exception 'ลบได้เฉพาะคนที่จดรายการนี้' using errcode = 'P0001'; end if;
  if e.ok_at is not null then raise exception 'อีกฝ่ายยืนยันแล้ว — ให้เขากดยกเลิกยืนยันก่อนจึงลบได้' using errcode = 'P0001'; end if;
  delete from public.debt_entries where id = p_id;
  return e.slip;
end $$;

-- อีกฝ่ายกดยืนยัน (p_on = true) หรือยกเลิกยืนยัน (false — ได้เฉพาะคนที่เคยกด)
create or replace function public.fam_entry_ok(p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.debt_entries; v_me uuid := private.my_mid();
begin
  select * into e from public.debt_entries where id = p_id for update;
  if not found or not private.is_party(e.debt_id) then raise exception 'ไม่พบรายการนี้' using errcode = 'P0001'; end if;
  if e.created_by = v_me then raise exception 'ยืนยันรายการที่ตัวเองจดไม่ได้ — ให้อีกฝ่ายกด' using errcode = 'P0001'; end if;
  if p_on then
    update public.debt_entries set ok_by = v_me, ok_at = now() where id = p_id;
  else
    if e.ok_by is distinct from v_me then raise exception 'ยกเลิกได้เฉพาะคนที่กดยืนยัน' using errcode = 'P0001'; end if;
    update public.debt_entries set ok_by = null, ok_at = null where id = p_id;
  end if;
end $$;

-- ── รหัสเชิญ (คนที่ไม่มีอีเมล) ─────────────────────────────────────────────────────
-- ผู้ดูแลสร้างรหัส 6 หลักให้ชื่อหนึ่ง → คนนั้นใส่รหัสในมือถือ → มือถือเครื่องนั้นผูกกับชื่อนั้น
-- (บัญชีแบบไม่ใช้อีเมลของ Supabase) ลืมรหัส / เปลี่ยนเครื่อง = ผู้ดูแลสร้างรหัสใหม่ ข้อมูลเดิมอยู่ครบ
create or replace function private.code_hash(p_code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(regexp_replace(coalesce(p_code, ''), '\D', '', 'g'), 'UTF8')), 'hex')
$$;

create or replace function private.invite_blocked() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) >= 20 from public.invite_fails where at > now() - interval '1 hour'
$$;

create or replace function private.invite_fail() returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.invite_fails where at < now() - interval '1 day';
  insert into public.invite_fails default values;
$$;

create or replace function public.fam_invite(p_member uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_code text; v_exp timestamptz := now() + interval '3 days'; n int := 0;
begin
  if not private.is_admin() then raise exception 'เฉพาะผู้ดูแล' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.members where id = p_member) then
    raise exception 'ไม่พบชื่อนี้ในบ้าน' using errcode = 'P0001';
  end if;
  delete from public.invites where expires_at < now();
  loop
    v_code := lpad(((('x' || substr(md5(gen_random_uuid()::text), 1, 12))::bit(48)::bigint) % 1000000)::text, 6, '0');
    exit when not exists (select 1 from public.invites where code_hash = private.code_hash(v_code) and member_id <> p_member);
    n := n + 1;
    if n > 30 then raise exception 'สร้างรหัสไม่ได้ ลองใหม่' using errcode = 'P0001'; end if;
  end loop;
  insert into public.invites (member_id, code_hash, expires_at, created_by)
  values (p_member, private.code_hash(v_code), v_exp, private.my_mid())
  on conflict (member_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at,
    created_by = excluded.created_by, at = now();
  return jsonb_build_object('code', v_code, 'expires_at', v_exp);
end $$;

create or replace function public.fam_invite_cancel(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'เฉพาะผู้ดูแล' using errcode = 'P0001'; end if;
  delete from public.invites where member_id = p_member;
end $$;

-- ดูว่ารหัสนี้เชิญใคร (ก่อนให้ตั้งรหัส 6 หลักของตัวเอง) — เรียกได้แม้ยังไม่เข้าระบบ
create or replace function public.fam_invite_peek(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_name text;
begin
  if private.invite_blocked() then
    return jsonb_build_object('ok', false, 'msg', 'ใส่รหัสผิดหลายครั้งเกินไป รอ 1 ชั่วโมงแล้วลองใหม่');
  end if;
  select m.name into v_name from public.invites i join public.members m on m.id = i.member_id
   where i.code_hash = private.code_hash(p_code) and i.expires_at > now();
  if v_name is null then
    perform private.invite_fail();
    return jsonb_build_object('ok', false, 'msg', 'รหัสเชิญไม่ถูก หรือหมดอายุแล้ว');
  end if;
  return jsonb_build_object('ok', true, 'name', v_name);
end $$;

-- ใช้รหัสเชิญ: ผูกบัญชีที่เข้าอยู่ (ไม่มีอีเมลก็ได้) กับชื่อในบ้าน
create or replace function public.fam_redeem(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_inv public.invites; v_name text;
begin
  if auth.uid() is null then raise exception 'ยังไม่ได้เข้าสู่ระบบ' using errcode = 'P0001'; end if;
  if private.invite_blocked() then
    return jsonb_build_object('ok', false, 'msg', 'ใส่รหัสผิดหลายครั้งเกินไป รอ 1 ชั่วโมงแล้วลองใหม่');
  end if;
  select * into v_inv from public.invites
   where code_hash = private.code_hash(p_code) and expires_at > now() for update;
  if not found then
    perform private.invite_fail();
    return jsonb_build_object('ok', false, 'msg', 'รหัสเชิญไม่ถูก หรือหมดอายุแล้ว');
  end if;
  if exists (select 1 from public.members where user_id = auth.uid() and id <> v_inv.member_id) then
    return jsonb_build_object('ok', false, 'msg', 'บัญชีนี้เป็นของคนอื่นในบ้านอยู่แล้ว — ออกจากระบบก่อน');
  end if;
  update public.members set user_id = auth.uid(), email = coalesce(auth.jwt() ->> 'email', ''), active = true
   where id = v_inv.member_id returning name into v_name;
  delete from public.invites where member_id = v_inv.member_id;
  delete from public.join_requests where user_id = auth.uid();
  return jsonb_build_object('ok', true, 'name', v_name);
end $$;

-- ── สิทธิ์เรียกฟังก์ชัน ─────────────────────────────────────────────────────────
revoke all on function private.code_hash(text), private.invite_blocked(), private.invite_fail()
  from public, anon, authenticated;
revoke execute on function public.fam_invite(uuid), public.fam_invite_cancel(uuid), public.fam_redeem(text) from public, anon;
grant execute on function public.fam_invite(uuid), public.fam_invite_cancel(uuid), public.fam_redeem(text) to authenticated;
revoke execute on function public.fam_invite_peek(text) from public;
grant execute on function public.fam_invite_peek(text) to anon, authenticated;
revoke execute on function
  public.fam_me(), public.fam_claim_first(text), public.fam_request(text),
  public.fam_approve(uuid, uuid, text), public.fam_reject(uuid), public.fam_add_person(text),
  public.fam_member_set(uuid, text, text, boolean), public.fam_set_my_name(text),
  public.fam_debt_save(jsonb), public.fam_debt_delete(uuid),
  public.fam_entry_save(jsonb), public.fam_entry_delete(uuid), public.fam_entry_ok(uuid, boolean)
  from public, anon;
grant execute on function
  public.fam_me(), public.fam_claim_first(text), public.fam_request(text),
  public.fam_approve(uuid, uuid, text), public.fam_reject(uuid), public.fam_add_person(text),
  public.fam_member_set(uuid, text, text, boolean), public.fam_set_my_name(text),
  public.fam_debt_save(jsonb), public.fam_debt_delete(uuid),
  public.fam_entry_save(jsonb), public.fam_entry_delete(uuid), public.fam_entry_ok(uuid, boolean)
  to authenticated;
revoke execute on function private.keep_admin() from public, anon, authenticated;
grant execute on function public.fam_ping() to anon, authenticated;

-- ── ที่เก็บรูปสลิป (ปิด ไม่สาธารณะ · ไม่เกิน 5 MB · รูปเท่านั้น) ─────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('slips', 'slips', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists fam_slips_read on storage.objects;
create policy fam_slips_read on storage.objects for select to authenticated
  using (bucket_id = 'slips' and private.slip_ok(name));
drop policy if exists fam_slips_add on storage.objects;
create policy fam_slips_add on storage.objects for insert to authenticated
  with check (bucket_id = 'slips' and private.slip_ok(name));
drop policy if exists fam_slips_del on storage.objects;
create policy fam_slips_del on storage.objects for delete to authenticated
  using (bucket_id = 'slips' and private.slip_ok(name));
