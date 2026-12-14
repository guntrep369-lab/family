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
-- หน้าตาแอป (C6): ตั้งเองได้ ผู้ดูแลตั้งให้คนในบ้านได้ (เช่น แม่)
-- เบอร์โทร: เจ้าตัวใส่เองเท่านั้น คนในบ้านที่ใช้งานอยู่เห็น ไว้กดโทรจากหน้าแรกแบบง่าย
alter table public.members add column if not exists big_text    boolean not null default false;
alter table public.members add column if not exists simple_home boolean not null default false;
alter table public.members add column if not exists phone       text constraint members_phone_ok check (phone ~ '^0[0-9]{8,9}$');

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
          'phone', case when m.active then m.phone end,
          'email', case when (select role from me) = 'admin' then m.email end,
          'big', case when (select role from me) = 'admin' then m.big_text end,
          'simple', case when (select role from me) = 'admin' then m.simple_home end,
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
  perform private.notify(m.id, 'family', 'มีคนขอเข้าบ้าน รอคุณกดรับ', './#me', 'join')
     from public.members m where m.role = 'admin' and m.active;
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
    delete from public.push_subs where member_id = p_member and user_id <> r.user_id;  -- เครื่องเก่าเลิกรับแจ้งเตือน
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

-- ── หน้าตาแอป + เบอร์โทร ──────────────────────────────────────────────────────────
-- p: {big?: bool, simple?: bool, phone?: text}  (ไม่ส่งคีย์ไหน = ไม่เปลี่ยนค่านั้น · phone ว่าง = ลบเบอร์)
-- p_member ว่าง = ของตัวเอง · ใส่ = ผู้ดูแลตั้งหน้าตาให้คนในบ้าน (เปลี่ยนเบอร์โทรให้คนอื่นไม่ได้)
create or replace function public.fam_look_set(p jsonb, p_member uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_mid();
  v_id uuid := coalesce(p_member, private.my_mid());
  v_phone text;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
  if v_id <> v_me then
    if not private.is_admin() then raise exception 'เฉพาะผู้ดูแล' using errcode = 'P0001'; end if;
    if p ? 'phone' then raise exception 'เบอร์โทรต้องให้เจ้าตัวใส่เอง' using errcode = 'P0001'; end if;
  end if;
  if p ? 'phone' then
    v_phone := regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9]', '', 'g');
    if v_phone = '' then v_phone := null;
    elsif v_phone !~ '^0[0-9]{8,9}$' then
      raise exception 'เบอร์โทรต้องมี 9–10 หลัก ขึ้นต้นด้วย 0' using errcode = 'P0001';
    end if;
  end if;
  update public.members set
    big_text    = coalesce((p ->> 'big')::boolean, big_text),
    simple_home = coalesce((p ->> 'simple')::boolean, simple_home),
    phone       = case when p ? 'phone' then v_phone else phone end
  where id = v_id;
  if not found then raise exception 'ไม่พบชื่อนี้ในบ้าน' using errcode = 'P0001'; end if;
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
      perform private.notify(v_other, 'debt', private.mname(v_me) || ' จดหนี้ก้อนใหม่ รอคุณยืนยัน', './#debt/' || v_id, 'debt-' || v_id);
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
    perform private.notify(case when d.lender = v_me then d.borrower else d.lender end, 'debt',
      private.mname(v_me) || ' จดรายการใหม่ รอคุณยืนยัน', './#debt/' || v_debt, 'debt-' || v_debt)
      from public.debts d where d.id = v_debt;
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
    if e.ok_at is null then
      perform private.notify(e.created_by, 'debt', private.mname(v_me) || ' ยืนยันรายการแล้ว', './#debt/' || e.debt_id, 'ok-' || e.debt_id);
    end if;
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
  delete from public.push_subs where member_id = v_inv.member_id and user_id <> auth.uid();  -- เครื่องเก่าเลิกรับแจ้งเตือน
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
  public.fam_member_set(uuid, text, text, boolean), public.fam_set_my_name(text), public.fam_look_set(jsonb, uuid),
  public.fam_debt_save(jsonb), public.fam_debt_delete(uuid),
  public.fam_entry_save(jsonb), public.fam_entry_delete(uuid), public.fam_entry_ok(uuid, boolean)
  from public, anon;
grant execute on function
  public.fam_me(), public.fam_claim_first(text), public.fam_request(text),
  public.fam_approve(uuid, uuid, text), public.fam_reject(uuid), public.fam_add_person(text),
  public.fam_member_set(uuid, text, text, boolean), public.fam_set_my_name(text), public.fam_look_set(jsonb, uuid),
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

-- ════════════════════════════════════════════════════════════════════════════
--  แจ้งเตือนบนมือถือ (Web Push)
--   • แต่ละเครื่องสมัครรับเอง (push_subs) ข้อความเข้าคิว push_outbox → ตัวส่ง (Edge Function notify) ส่งออก
--   • ข้อความห้ามมียอดเงิน พิกัด หรือชื่อสถานที่ — หน้าจอล็อกคนอื่นเห็นได้
--   • กุญแจส่ง (VAPID) ตัวส่งสร้างเองครั้งแรก เก็บใน private.push_config ไม่อยู่ในไฟล์นี้
--   • ตั้งค่าฝั่งเซิร์ฟเวอร์ (pg_net, pg_cron, ที่อยู่ตัวส่ง) อยู่ใน supabase/server.sql
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.push_subs (
  id        uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  user_id   uuid not null,                                       -- บัญชีที่สมัครจากเครื่องนี้
  endpoint  text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh    text not null check (length(p256dh) between 40 and 200),
  auth      text not null check (length(auth) between 10 and 100),
  label     text not null default '' check (length(label) <= 60),
  fails     smallint not null default 0,
  at        timestamptz not null default now()
);
create index if not exists push_subs_member on public.push_subs (member_id);

create table if not exists public.member_prefs (
  member_id   uuid primary key references public.members (id) on delete cascade,
  notify_debt boolean not null default true,     -- สมุดหนี้: รายการรอยืนยัน / ถึงวันผ่อน
  notify_loc  boolean not null default true      -- ตำแหน่ง: มีคนขอตำแหน่ง / ออกเดินทาง / ถึงแล้ว
);

create table if not exists public.push_outbox (
  id        bigint generated always as identity primary key,
  member_id uuid not null references public.members (id) on delete cascade,
  kind      text not null check (kind in ('debt', 'loc', 'family', 'test', 'help', 'ask')),
  title     text not null,
  body      text not null,
  url       text not null default './',
  tag       text not null default '',
  at        timestamptz not null default now(),
  sent_at   timestamptz,
  tries     smallint not null default 0
);
create index if not exists push_outbox_unsent on public.push_outbox (id) where sent_at is null;
-- ฐานข้อมูลเดิม: เพิ่มชนิด help (ขอความช่วยเหลือ C28) + ask (ถามก่อนโอน C26) ให้กฎเดิม
alter table public.push_outbox drop constraint if exists push_outbox_kind_check;
alter table public.push_outbox add constraint push_outbox_kind_check check (kind in ('debt', 'loc', 'family', 'test', 'help', 'ask'));
create index if not exists push_outbox_member on public.push_outbox (member_id, at);

create table if not exists private.push_config (
  id          smallint primary key default 1 check (id = 1),
  url         text not null default '',             -- ที่อยู่ตัวส่ง
  secret      text not null default '',             -- รหัสที่ฐานข้อมูลใช้ปลุกตัวส่ง
  subject     text not null default 'https://guntrep369-lab.github.io/family/',
  public_key  text,                                 -- ตัวส่งสร้างเองครั้งแรก
  private_jwk jsonb,
  at          timestamptz not null default now()
);

alter table public.push_subs enable row level security;
alter table public.member_prefs enable row level security;
alter table public.push_outbox enable row level security;
alter table private.push_config enable row level security;
revoke all on public.push_subs, public.member_prefs, public.push_outbox from anon, authenticated;
revoke all on private.push_config from public, anon, authenticated;

create or replace function private.bkk_today() returns date
language sql stable set search_path = '' as $$
  select ((now() at time zone 'UTC') + interval '7 hours')::date
$$;

create or replace function private.mname(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select name from public.members where id = p_id
$$;

-- ปลุกตัวส่ง (มี pg_net เฉพาะบน Supabase — ตอนทดสอบไม่มีก็ข้ามไป)
create or replace function private.push_kick() returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  if not exists (select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'net' and p.proname = 'http_post') then
    return;
  end if;
  select url, secret into c from private.push_config where id = 1;
  if not found or c.url = '' or c.secret = '' then return; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 10000)'
    using c.url, '{}'::jsonb, jsonb_build_object('Content-Type', 'application/json', 'x-fam-secret', c.secret);
end $$;

create or replace function private.outbox_kick() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.push_kick();
  return null;
end $$;
drop trigger if exists push_outbox_kick on public.push_outbox;
create trigger push_outbox_kick after insert on public.push_outbox
  for each statement execute function private.outbox_kick();

-- เข้าคิวแจ้งเตือน 1 คน — ข้ามถ้าไม่มีเครื่องที่รับ / ปิดเรื่องนี้ไว้ / ไม่ได้ใช้งาน
create or replace function private.notify(p_member uuid, p_kind text, p_body text, p_url text default './', p_tag text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_member is null then return; end if;
  if not exists (select 1 from public.members m join public.push_subs s on s.member_id = m.id and s.user_id = m.user_id
                  where m.id = p_member and m.active) then
    return;
  end if;
  if p_kind = 'debt' and exists (select 1 from public.member_prefs where member_id = p_member and not notify_debt) then return; end if;
  if p_kind = 'loc' and exists (select 1 from public.member_prefs where member_id = p_member and not notify_loc) then return; end if;
  insert into public.push_outbox (member_id, kind, title, body, url, tag)
  values (p_member, p_kind, 'บ้านเรา', left(coalesce(p_body, ''), 120), left(coalesce(p_url, './'), 200), left(coalesce(p_tag, ''), 60));
end $$;

-- กุญแจสาธารณะไว้ให้เครื่องสมัครรับ (null = ตัวส่งยังไม่เคยทำงาน)
create or replace function public.fam_push_key() returns text
language sql stable security definer set search_path = '' as $$
  select case when private.my_mid() is not null then (select public_key from private.push_config where id = 1) end
$$;

-- p: {endpoint, p256dh, auth, label}
create or replace function public.fam_push_save(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid();
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'endpoint', '') !~ '^https://[^[:space:]]+$' or length(p ->> 'endpoint') not between 16 and 1000
     or coalesce(p ->> 'p256dh', '') !~ '^[A-Za-z0-9_=-]{80,100}$'
     or coalesce(p ->> 'auth', '') !~ '^[A-Za-z0-9_=-]{16,30}$' then
    raise exception 'ข้อมูลเครื่องไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  insert into public.push_subs (member_id, user_id, endpoint, p256dh, auth, label)
  values (v_me, auth.uid(), p ->> 'endpoint', p ->> 'p256dh', p ->> 'auth', left(trim(coalesce(p ->> 'label', '')), 60))
  on conflict (endpoint) do update set member_id = excluded.member_id, user_id = excluded.user_id,
    p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label, fails = 0, at = now();
  delete from public.push_subs where member_id = v_me
    and id not in (select id from public.push_subs where member_id = v_me order by at desc limit 10);
end $$;

create or replace function public.fam_push_delete(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subs where endpoint = p_endpoint and (user_id = auth.uid() or member_id = private.my_mid())
$$;

create or replace function public.fam_push_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.my_mid() is null then null else jsonb_build_object(
    'ready',   exists (select 1 from private.push_config where id = 1 and public_key is not null),
    'devices', (select count(*) from public.push_subs s join public.members m on m.id = s.member_id and m.user_id = s.user_id
                 where s.member_id = private.my_mid()),
    'debt',    coalesce((select notify_debt from public.member_prefs where member_id = private.my_mid()), true),
    'loc',     coalesce((select notify_loc from public.member_prefs where member_id = private.my_mid()), true)) end
$$;

-- p: {debt?: bool, loc?: bool}
create or replace function public.fam_prefs_set(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid();
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  insert into public.member_prefs as mp (member_id, notify_debt, notify_loc)
  values (v_me, coalesce((p ->> 'debt')::boolean, true), coalesce((p ->> 'loc')::boolean, true))
  on conflict (member_id) do update set
    notify_debt = coalesce((p ->> 'debt')::boolean, mp.notify_debt),
    notify_loc  = coalesce((p ->> 'loc')::boolean, mp.notify_loc);
end $$;

-- ส่งแจ้งเตือนทดสอบหาตัวเอง — คืน false ถ้ายังไม่มีเครื่องที่รับ
create or replace function public.fam_push_test() returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid();
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if (select count(*) from public.push_outbox where member_id = v_me and kind = 'test' and at > now() - interval '10 minutes') >= 3 then
    raise exception 'ทดสอบบ่อยไป รอสัก 10 นาที' using errcode = 'P0001';
  end if;
  perform private.notify(v_me, 'test', 'ทดสอบแจ้งเตือน — เครื่องนี้รับได้แล้ว', './#me', 'test');
  return exists (select 1 from public.push_outbox where member_id = v_me and kind = 'test' and at = now());
end $$;

-- ทุกเช้า 9 โมง (supabase/server.sql): ถึงวันผ่อน / มีรายการรอยืนยันค้างตั้งแต่ 3 วัน (เตือนซ้ำทุก 3 วัน)
create or replace function private.daily_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := private.bkk_today();
  v_month date := date_trunc('month', v_today)::date;
  v_last int := extract(day from (date_trunc('month', v_today) + interval '1 month - 1 day'))::int;
  n int := 0;
  r record;
begin
  for r in
    select d.id, d.borrower, d.plan_amount,
      coalesce(sum(e.amount) filter (where e.kind = 'borrow'), 0) - coalesce(sum(e.amount) filter (where e.kind = 'repay'), 0) as bal,
      coalesce(sum(e.amount) filter (where e.kind = 'repay' and e.on_date >= v_month), 0) as paid
    from public.debts d left join public.debt_entries e on e.debt_id = d.id
    where not d.closed and d.plan_amount is not null and d.plan_day is not null
      and least(d.plan_day::int, v_last) = extract(day from v_today)::int
    group by d.id
  loop
    if least(r.plan_amount - r.paid, r.bal) > 0 then
      perform private.notify(r.borrower, 'debt', 'ถึงวันผ่อนตามแผนแล้ว', './#debt/' || r.id, 'plan-' || r.id);
      n := n + 1;
    end if;
  end loop;
  for r in
    select x.who, count(*) as c, min(x.d) as first_d from (
      select case when e.created_by = d.lender then d.borrower else d.lender end as who,
             ((e.at at time zone 'UTC') + interval '7 hours')::date as d
      from public.debt_entries e join public.debts d on d.id = e.debt_id
      where e.ok_at is null) x
    where x.d <= v_today - 3
    group by x.who
  loop
    if (v_today - r.first_d) % 3 = 0 then
      perform private.notify(r.who, 'debt', 'มีรายการรอคุณยืนยัน ' || r.c || ' รายการ', './#home', 'pending');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
--  ตำแหน่ง
--   • แชร์หรือไม่ + ให้ใครเห็น เจ้าของเลือกเองทีละคน (ผู้ดูแลก็ไม่เห็นโดยอัตโนมัติ)
--   • เก็บแค่ตำแหน่งล่าสุดคนละ 1 แถว ไม่เก็บเส้นทาง ปิดแชร์ / หยุดชั่วคราว = ลบทันที เก่าเกิน 24 ชม. ลบเอง
--   • อ่าน / เขียนผ่าน fam_loc_* fam_place_* เท่านั้น
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.loc_share (
  member_id    uuid primary key references public.members (id) on delete cascade,
  sharing      boolean not null default false,
  paused_until timestamptz,
  at           timestamptz not null default now()
);

create table if not exists public.loc_viewers (
  member_id uuid not null references public.members (id) on delete cascade,   -- เจ้าของตำแหน่ง
  viewer_id uuid not null references public.members (id) on delete cascade,   -- คนที่เห็นได้
  seen_at   timestamptz,                                                        -- เปิดดูล่าสุด (เจ้าของเห็น)
  primary key (member_id, viewer_id),
  check (member_id <> viewer_id)
);
create index if not exists loc_viewers_viewer on public.loc_viewers (viewer_id);

create table if not exists public.locations (
  member_id uuid primary key references public.members (id) on delete cascade,
  lat       double precision not null check (lat between -90 and 90),
  lng       double precision not null check (lng between -180 and 180),
  acc       real check (acc is null or acc between 0 and 100000),
  status    text check (status in ('leave', 'arrive')),
  status_at timestamptz,
  at        timestamptz not null default now()
);

create table if not exists public.places (
  id       uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.members (id) on delete cascade,
  name     text not null check (length(name) between 1 and 30),
  lat      double precision not null check (lat between -90 and 90),
  lng      double precision not null check (lng between -180 and 180),
  radius   integer not null default 200 check (radius between 50 and 2000),
  at       timestamptz not null default now()
);
create index if not exists places_owner on public.places (owner_id);

create table if not exists public.loc_pings (
  id          bigint generated always as identity primary key,
  from_id     uuid not null references public.members (id) on delete cascade,
  to_id       uuid not null references public.members (id) on delete cascade,
  at          timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists loc_pings_to on public.loc_pings (to_id, at);
create index if not exists loc_pings_from on public.loc_pings (from_id, to_id, at);

alter table public.loc_share enable row level security;
alter table public.loc_viewers enable row level security;
alter table public.locations enable row level security;
alter table public.places enable row level security;
alter table public.loc_pings enable row level security;
revoke all on public.loc_share, public.loc_viewers, public.locations, public.places, public.loc_pings from anon, authenticated;

-- ทุก 10 นาที (supabase/server.sql): ลบของเก่า + ปลุกตัวส่งถ้ายังมีค้าง
create or replace function private.housekeeping() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.locations where at < now() - interval '24 hours';
  delete from public.loc_pings where at < now() - interval '7 days';
  delete from public.push_outbox where (sent_at is not null and sent_at < now() - interval '7 days') or at < now() - interval '2 days';
  delete from public.push_subs where fails >= 5;
  delete from public.invite_fails where at < now() - interval '1 day';
  delete from public.checkins where day < private.bkk_day() - 90;          -- สวัสดีตอนเช้า (C7) เก็บ 90 วัน
  delete from public.checkin_seen where day < private.bkk_day() - 90;
  perform private.morning_tick();                                          -- เตือนคนที่ยังไม่ส่งสวัสดี
  -- ขอความช่วยเหลือ (C28): เปิดค้างเกิน 24 ชม. = ปิดเอง · ตำแหน่งลบหลัง 24 ชม. (กฎเดียวกับ C24) · ประวัติเก็บ 90 วัน
  update public.help_calls set closed_at = now(), closed_how = 'auto', lat = null, lng = null, acc = null where closed_at is null and at < now() - interval '24 hours';
  update public.help_calls set lat = null, lng = null, acc = null where lat is not null and coalesce(loc_at, at) < now() - interval '24 hours';
  delete from public.help_calls where at < now() - interval '90 days';
  -- ถามก่อนโอน (C26): ค้างเกิน 24 ชม. = ปิดเอง ลบรูป + ข้อความ · เก็บแค่แบบไหน/เวลา 90 วัน
  update public.ask_calls set closed_at = now(), closed_how = 'auto', note = '' where closed_at is null and at < now() - interval '24 hours';
  delete from public.ask_photos ph using public.ask_calls c where c.id = ph.call_id and c.closed_at is not null;
  delete from public.ask_calls where at < now() - interval '90 days';
  if exists (select 1 from public.push_outbox where sent_at is null and tries < 3 and at > now() - interval '1 day') then
    perform private.push_kick();
  end if;
end $$;

create or replace function private.loc_on(p_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.loc_share s join public.members m on m.id = s.member_id
                  where s.member_id = p_member and s.sharing and m.active and m.user_id is not null
                    and (s.paused_until is null or s.paused_until <= now()))
$$;

create or replace function private.can_see_loc(p_owner uuid, p_viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.loc_on(p_owner) and exists (
    select 1 from public.loc_viewers v join public.members m on m.id = v.viewer_id
     where v.member_id = p_owner and v.viewer_id = p_viewer and m.active)
$$;

-- ระยะทางเป็นเมตร (สูตร haversine)
create or replace function private.dist_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8
language sql immutable set search_path = '' as $$
  select 12742000 * asin(least(1, sqrt(power(sin(radians(lat2 - lat1) / 2), 2) +
         cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))
$$;

-- ชื่อที่ประจำของเจ้าของ ถ้าตำแหน่งอยู่ในรัศมี
create or replace function private.place_of(p_owner uuid, p_lat float8, p_lng float8) returns text
language sql stable security definer set search_path = '' as $$
  select name from public.places
   where owner_id = p_owner and p_lat is not null and private.dist_m(lat, lng, p_lat, p_lng) <= radius
   order by private.dist_m(lat, lng, p_lat, p_lng) limit 1
$$;

-- ของฉัน: แชร์อยู่ไหม ให้ใครเห็น ตำแหน่งล่าสุด ที่ประจำ คนที่ขอตำแหน่ง
create or replace function public.fam_loc_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.my_mid();
begin
  if v_me is null then return null; end if;
  return jsonb_build_object(
    'sharing', coalesce((select sharing from public.loc_share where member_id = v_me), false),
    'paused_until', (select paused_until from public.loc_share where member_id = v_me and paused_until > now()),
    'viewers', coalesce((select jsonb_agg(jsonb_build_object('id', v.viewer_id, 'seen_at', v.seen_at) order by m.at)
                 from public.loc_viewers v join public.members m on m.id = v.viewer_id
                where v.member_id = v_me and m.active), '[]'::jsonb),
    'loc', (select jsonb_build_object('lat', l.lat, 'lng', l.lng, 'acc', l.acc, 'at', l.at, 'status', l.status,
                     'status_at', l.status_at, 'place', private.place_of(v_me, l.lat, l.lng))
              from public.locations l where l.member_id = v_me),
    'places', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'lat', lat, 'lng', lng, 'radius', radius) order by at)
                from public.places where owner_id = v_me), '[]'::jsonb),
    'pings', coalesce((select jsonb_agg(jsonb_build_object('from', x.from_id, 'at', x.at,
                 'viewer', exists (select 1 from public.loc_viewers v where v.member_id = v_me and v.viewer_id = x.from_id)) order by x.at desc)
                from (select from_id, max(at) as at from public.loc_pings
                       where to_id = v_me and answered_at is null and at > now() - interval '2 hours'
                       group by from_id) x
                join public.members m on m.id = x.from_id and m.active), '[]'::jsonb));
end $$;

-- คนอื่น: ตำแหน่งของคนที่แชร์ให้ฉัน (people) + คนที่ยังไม่ได้แชร์ให้ฉัน (others — ขอตำแหน่งได้)
create or replace function public.fam_loc_list() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_me uuid := private.my_mid(); v jsonb;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  update public.loc_viewers set seen_at = now()
   where viewer_id = v_me and (seen_at is null or seen_at < now() - interval '1 minute') and private.loc_on(member_id);
  select jsonb_build_object(
    'people', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'lat', l.lat, 'lng', l.lng, 'acc', l.acc, 'at', l.at, 'status', l.status, 'status_at', l.status_at,
        'place', private.place_of(m.id, l.lat, l.lng)) order by m.at)
      from public.members m left join public.locations l on l.member_id = m.id
      where m.id <> v_me and private.can_see_loc(m.id, v_me)), '[]'::jsonb),
    'others', coalesce((select jsonb_agg(m.id order by m.at) from public.members m
      where m.id <> v_me and m.active and m.user_id is not null and not private.can_see_loc(m.id, v_me)), '[]'::jsonb))
  into v;
  return v;
end $$;

-- p: {sharing?: bool, pause_minutes?: int (0 = เลิกหยุด), viewers?: [member id]}
create or replace function public.fam_loc_share(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid(); v_min int; v_ids uuid[];
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  insert into public.loc_share (member_id) values (v_me) on conflict (member_id) do nothing;
  if p ? 'viewers' then
    if jsonb_typeof(p -> 'viewers') <> 'array' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
    select coalesce(array_agg((x #>> '{}')::uuid), '{}') into v_ids from jsonb_array_elements(p -> 'viewers') x;
    delete from public.loc_viewers where member_id = v_me and viewer_id <> all (v_ids);
    insert into public.loc_viewers (member_id, viewer_id)
    select v_me, m.id from public.members m
     where m.id = any (v_ids) and m.id <> v_me and m.active and m.user_id is not null
    on conflict do nothing;
  end if;
  if p ? 'sharing' then
    update public.loc_share set sharing = coalesce((p ->> 'sharing')::boolean, false), paused_until = null, at = now()
     where member_id = v_me;
    if not coalesce((p ->> 'sharing')::boolean, false) then delete from public.locations where member_id = v_me; end if;
  end if;
  if p ? 'pause_minutes' then
    v_min := least(greatest(coalesce((p ->> 'pause_minutes')::int, 0), 0), 24 * 60);
    update public.loc_share set paused_until = case when v_min = 0 then null else now() + make_interval(mins => v_min) end, at = now()
     where member_id = v_me;
    if v_min > 0 then delete from public.locations where member_id = v_me; end if;
  end if;
end $$;

-- p: {lat, lng, acc?, status?: 'leave'|'arrive', reply?: bool}
--   status = แจ้งทุกคนที่เห็น · reply = ตอบคนที่ขอตำแหน่ง · ส่งอัตโนมัติถี่กว่า 10 วินาทีไม่บันทึก
create or replace function public.fam_loc_update(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_mid();
  v_lat float8 := nullif(p ->> 'lat', '')::float8;
  v_lng float8 := nullif(p ->> 'lng', '')::float8;
  v_acc real := least(greatest(nullif(p ->> 'acc', '')::real, 0), 100000);
  v_status text := nullif(p ->> 'status', '');
  v_reply boolean := coalesce((p ->> 'reply')::boolean, false);
  v_prev public.locations;
  v_had boolean;
  v_name text;
  r record;
  n int := 0;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if not private.loc_on(v_me) then raise exception 'ยังไม่ได้เปิดแชร์ตำแหน่ง' using errcode = 'P0001'; end if;
  if v_lat is null or v_lng is null or v_lat not between -90 and 90 or v_lng not between -180 and 180 then
    raise exception 'ตำแหน่งไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if v_status is not null and v_status not in ('leave', 'arrive') then raise exception 'สถานะไม่ถูกต้อง' using errcode = 'P0001'; end if;
  select * into v_prev from public.locations where member_id = v_me;
  v_had := found;
  if v_had and v_status is null and not v_reply and v_prev.at > now() - interval '10 seconds' then
    return jsonb_build_object('saved', false, 'told', 0);
  end if;
  insert into public.locations as l (member_id, lat, lng, acc, status, status_at, at)
  values (v_me, v_lat, v_lng, v_acc, v_status, case when v_status is not null then now() end, now())
  on conflict (member_id) do update set lat = excluded.lat, lng = excluded.lng, acc = excluded.acc, at = now(),
    status = coalesce(excluded.status, l.status), status_at = coalesce(excluded.status_at, l.status_at);
  v_name := private.mname(v_me);
  if v_status is not null and not (v_had and v_prev.status is not distinct from v_status and v_prev.status_at > now() - interval '2 minutes') then
    for r in select v.viewer_id from public.loc_viewers v join public.members m on m.id = v.viewer_id and m.active
              where v.member_id = v_me loop
      perform private.notify(r.viewer_id, 'loc', v_name || case v_status when 'leave' then ' ออกเดินทางแล้ว' else ' ถึงแล้ว' end,
        './#loc', 'st-' || v_me);
      n := n + 1;
    end loop;
  end if;
  if v_reply then
    for r in select distinct from_id from public.loc_pings
              where to_id = v_me and answered_at is null and at > now() - interval '2 hours' loop
      if private.can_see_loc(v_me, r.from_id) then
        perform private.notify(r.from_id, 'loc', v_name || ' ส่งตำแหน่งให้แล้ว', './#loc', 'reply-' || v_me);
        n := n + 1;
      end if;
    end loop;
    update public.loc_pings set answered_at = now() where to_id = v_me and answered_at is null;
  end if;
  return jsonb_build_object('saved', true, 'told', n);
end $$;

-- ขอตำแหน่ง: อีกฝ่ายได้แจ้งเตือน แตะครั้งเดียวส่งตำแหน่งกลับ (ขอคนเดิมได้ทุก 5 นาที)
create or replace function public.fam_loc_ping(p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid();
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if p_to is null or p_to = v_me or not exists (select 1 from public.members where id = p_to and active and user_id is not null) then
    raise exception 'ขอตำแหน่งคนนี้ไม่ได้' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.loc_pings where from_id = v_me and to_id = p_to and at > now() - interval '5 minutes') then
    raise exception 'เพิ่งขอไป รอสัก 5 นาทีค่อยขออีกครั้ง' using errcode = 'P0001';
  end if;
  insert into public.loc_pings (from_id, to_id) values (v_me, p_to);
  perform private.notify(p_to, 'loc', private.mname(v_me) || ' ขอดูตำแหน่งของคุณ', './#loc', 'ping-' || v_me);
end $$;

-- ที่ประจำ (บ้าน ที่ทำงาน) ของฉัน — p: {id?, name, lat?, lng?, radius?}
create or replace function public.fam_place_save(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_mid();
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_name text := left(trim(coalesce(p ->> 'name', '')), 30);
  v_lat float8 := nullif(p ->> 'lat', '')::float8;
  v_lng float8 := nullif(p ->> 'lng', '')::float8;
  v_r int := coalesce(nullif(p ->> 'radius', '')::int, 200);
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if v_name = '' then raise exception 'ตั้งชื่อที่ก่อน เช่น บ้าน' using errcode = 'P0001'; end if;
  if v_r not between 50 and 2000 then raise exception 'รัศมีต้องอยู่ระหว่าง 50–2,000 เมตร' using errcode = 'P0001'; end if;
  if (v_lat is null) <> (v_lng is null) or v_lat not between -90 and 90 or v_lng not between -180 and 180 then
    raise exception 'ตำแหน่งไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if v_id is null then
    if v_lat is null then raise exception 'ยังไม่มีตำแหน่ง' using errcode = 'P0001'; end if;
    if (select count(*) from public.places where owner_id = v_me) >= 20 then
      raise exception 'มีที่ประจำครบ 20 ที่แล้ว' using errcode = 'P0001';
    end if;
    insert into public.places (owner_id, name, lat, lng, radius) values (v_me, v_name, v_lat, v_lng, v_r) returning id into v_id;
  else
    update public.places set name = v_name, radius = v_r, lat = coalesce(v_lat, lat), lng = coalesce(v_lng, lng)
     where id = v_id and owner_id = v_me;
    if not found then raise exception 'ไม่พบที่นี้' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.fam_place_delete(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.places where id = p_id and owner_id = private.my_mid();
  if not found then raise exception 'ไม่พบที่นี้' using errcode = 'P0001'; end if;
end $$;

-- ── สิทธิ์เรียกฟังก์ชัน (แจ้งเตือน + ตำแหน่ง) ─────────────────────────────────────
revoke all on function private.bkk_today(), private.mname(uuid), private.push_kick(), private.outbox_kick(),
  private.notify(uuid, text, text, text, text), private.daily_reminders(), private.housekeeping(),
  private.loc_on(uuid), private.can_see_loc(uuid, uuid), private.dist_m(float8, float8, float8, float8),
  private.place_of(uuid, float8, float8)
  from public, anon, authenticated;
revoke execute on function
  public.fam_push_key(), public.fam_push_save(jsonb), public.fam_push_delete(text), public.fam_push_status(),
  public.fam_prefs_set(jsonb), public.fam_push_test(),
  public.fam_loc_me(), public.fam_loc_list(), public.fam_loc_share(jsonb), public.fam_loc_update(jsonb),
  public.fam_loc_ping(uuid), public.fam_place_save(jsonb), public.fam_place_delete(uuid)
  from public, anon;
grant execute on function
  public.fam_push_key(), public.fam_push_save(jsonb), public.fam_push_delete(text), public.fam_push_status(),
  public.fam_prefs_set(jsonb), public.fam_push_test(),
  public.fam_loc_me(), public.fam_loc_list(), public.fam_loc_share(jsonb), public.fam_loc_update(jsonb),
  public.fam_loc_ping(uuid), public.fam_place_save(jsonb), public.fam_place_delete(uuid)
  to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
--  พร้อมเพย์ (คืนเงินด้วย QR) — คนให้ยืมใส่เลขของตัวเอง คนที่ยังค้างเขาอยู่เห็นเพื่อสแกนจ่าย
--  • QR สร้างในเครื่อง (pay.js) เลขไม่ถูกส่งไปที่ไหน
--  • เห็นได้เฉพาะเจ้าของ + คนที่มีหนี้ค้างเจ้าของ (หนี้ยังไม่ปิด) ผู้ดูแลก็ไม่เห็นของคนอื่น
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.member_pay (
  member_id uuid primary key references public.members (id) on delete cascade,
  kind      text not null check (kind in ('phone', 'id', 'ewallet')),
  value     text not null check (value ~ '^[0-9]{10,15}$'),
  at        timestamptz not null default now()
);
alter table public.member_pay enable row level security;
revoke all on public.member_pay from anon, authenticated;

-- เลขบัตรประชาชน 13 หลัก: หลักสุดท้ายคือเลขตรวจ (กันพิมพ์ผิดแล้วโอนไม่ถึง)
create or replace function private.thai_id_ok(p text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare s int := 0;
begin
  if p is null or p !~ '^[0-9]{13}$' then return false; end if;
  for i in 1..12 loop s := s + substr(p, i, 1)::int * (14 - i); end loop;
  return (11 - s % 11) % 10 = substr(p, 13, 1)::int;
end $$;

-- ใส่ / แก้ / ลบ (ส่งค่าว่าง) พร้อมเพย์ของตัวเอง
create or replace function public.fam_pay_set(p_value text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_mid();
  d text := regexp_replace(coalesce(p_value, ''), '[^0-9]', '', 'g');
  k text;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if d = '' then
    delete from public.member_pay where member_id = v_me;
    return null;
  end if;
  if d ~ '^0[689][0-9]{8}$' then k := 'phone';
  elsif length(d) = 13 then
    if not private.thai_id_ok(d) then raise exception 'เลขบัตร 13 หลักไม่ถูก ลองเช็กอีกครั้ง' using errcode = 'P0001'; end if;
    k := 'id';
  elsif length(d) = 15 then k := 'ewallet';
  elsif length(d) = 10 then raise exception 'เบอร์มือถือต้องขึ้นต้นด้วย 06 08 หรือ 09' using errcode = 'P0001';
  else raise exception 'ใส่เบอร์มือถือ 10 หลัก เลขบัตรประชาชน 13 หลัก หรือเลข e-Wallet 15 หลัก' using errcode = 'P0001';
  end if;
  insert into public.member_pay (member_id, kind, value) values (v_me, k, d)
  on conflict (member_id) do update set kind = excluded.kind, value = excluded.value, at = now();
  return jsonb_build_object('kind', k, 'value', d);
end $$;

-- ของตัวเอง + ของคนที่เรายังมีหนี้ (ยังไม่ปิด) อยู่ด้วย
create or replace function public.fam_pay_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.my_mid() is null then null else jsonb_build_object(
    'me', (select jsonb_build_object('kind', kind, 'value', value) from public.member_pay where member_id = private.my_mid()),
    'lenders', coalesce((
      select jsonb_object_agg(p.member_id, jsonb_build_object('kind', p.kind, 'value', p.value))
        from public.member_pay p join public.members m on m.id = p.member_id and m.active
       where exists (select 1 from public.debts d
                      where d.lender = p.member_id and d.borrower = private.my_mid() and not d.closed)), '{}'::jsonb)) end
$$;

revoke all on function private.thai_id_ok(text) from public, anon, authenticated;
revoke execute on function public.fam_pay_set(text), public.fam_pay_list() from public, anon;
grant execute on function public.fam_pay_set(text), public.fam_pay_list() to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
--  สวัสดีตอนเช้า (C7) — แม่ส่งการ์ดสวัสดีทุกเช้า = สัญญาณว่าสบายดี
--  • วันละ 1 แถวต่อคน (วันตามเวลาไทย) กดซ้ำ = แก้ความรู้สึก
--  • เห็นได้เฉพาะเจ้าของ + คนที่เจ้าของเลือก (care_watchers — ใช้ต่อกับปุ่มขอความช่วยเหลือ C28)
--    ผู้ดูแลก็ไม่เห็นถ้าไม่ได้ถูกเลือก · เจ้าของตั้งเองเท่านั้น
--  • เตือนตามเวลา: private.morning_tick() ถูกเรียกจาก housekeeping ทุก 10 นาที
--  • ข้อความแจ้งเตือนไม่บอกอาการ ("แม่อยากให้โทรหา") · เก็บย้อนหลัง 90 วัน
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.checkins (
  member_id uuid not null references public.members (id) on delete cascade,
  day       date not null,
  mood      text not null check (mood in ('good', 'tired', 'unwell')),
  at        timestamptz not null default now(),
  primary key (member_id, day)
);

create table if not exists public.checkin_seen (
  member_id uuid not null references public.members (id) on delete cascade,
  day       date not null,
  viewer_id uuid not null references public.members (id) on delete cascade,
  at        timestamptz not null default now(),
  primary key (member_id, day, viewer_id)
);

create table if not exists public.care_watchers (
  member_id  uuid not null references public.members (id) on delete cascade,
  watcher_id uuid not null references public.members (id) on delete cascade,
  primary key (member_id, watcher_id),
  check (member_id <> watcher_id)
);
create index if not exists care_watchers_watcher on public.care_watchers (watcher_id);

create table if not exists public.morning_cfg (
  member_id   uuid primary key references public.members (id) on delete cascade,
  enabled     boolean not null default true,
  remind_at   time not null default '10:00',
  alert_at    time default '18:00',                 -- ว่าง = ไม่บอกคนที่เลือกเมื่อเงียบ
  reminded_on date,                                 -- วันที่เตือนเจ้าของไปแล้ว (เตือนวันละครั้ง)
  alerted_on  date,                                 -- วันที่บอกคนที่เลือกไปแล้ว
  check (alert_at is null or alert_at > remind_at)
);

alter table public.checkins enable row level security;
alter table public.checkin_seen enable row level security;
alter table public.care_watchers enable row level security;
alter table public.morning_cfg enable row level security;
revoke all on public.checkins, public.checkin_seen, public.care_watchers, public.morning_cfg from anon, authenticated;

create or replace function private.bkk_day(p_at timestamptz default now()) returns date
language sql stable set search_path = '' as $$ select (p_at at time zone 'Asia/Bangkok')::date $$;

-- คนนี้ (p_viewer) ถูกเจ้าของ (p_member) เลือกให้รู้ + ทั้งคู่ยังใช้งานอยู่
create or replace function private.is_watcher(p_member uuid, p_viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.care_watchers w
                   join public.members o on o.id = w.member_id and o.active
                   join public.members v on v.id = w.watcher_id and v.active
                  where w.member_id = p_member and w.watcher_id = p_viewer)
$$;

-- ส่งสวัสดีวันนี้ (กดซ้ำ = แก้ความรู้สึก) · "ไม่ค่อยสบาย" → บอกคนที่เลือกทันที (ครั้งเดียวต่อวัน)
create or replace function public.fam_morning_send(p_mood text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_mid();
  v_day date := private.bkk_day();
  v_old text;
  v_name text;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if coalesce(p_mood, '') not in ('good', 'tired', 'unwell') then raise exception 'เลือกความรู้สึกก่อน' using errcode = 'P0001'; end if;
  select mood into v_old from public.checkins where member_id = v_me and day = v_day;
  insert into public.checkins (member_id, day, mood) values (v_me, v_day, p_mood)
  on conflict (member_id, day) do update set mood = excluded.mood, at = now();
  if p_mood = 'unwell' and v_old is distinct from 'unwell'
     and exists (select 1 from public.morning_cfg where member_id = v_me and enabled) then
    select name into v_name from public.members where id = v_me;
    perform private.notify(w.watcher_id, 'family', v_name || 'อยากให้โทรหา เปิดดูในแอป', './#morning', 'morning-' || v_me)
       from public.care_watchers w where w.member_id = v_me and private.is_watcher(v_me, w.watcher_id);
  end if;
  return jsonb_build_object('day', v_day, 'mood', p_mood, 'at', now());
end $$;

-- คนที่ถูกเลือกกด ❤ "เห็นแล้ว" ของวันนี้ → เจ้าของได้แจ้งเตือน (ครั้งเดียวต่อคนต่อวัน)
create or replace function public.fam_morning_seen(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid(); v_day date := private.bkk_day(); v_name text;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if not private.is_watcher(p_member, v_me)
     or not exists (select 1 from public.morning_cfg where member_id = p_member and enabled) then
    raise exception 'ไม่พบ' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.checkins where member_id = p_member and day = v_day) then
    raise exception 'วันนี้ยังไม่ได้ส่งสวัสดี' using errcode = 'P0001';
  end if;
  insert into public.checkin_seen (member_id, day, viewer_id) values (p_member, v_day, v_me) on conflict do nothing;
  if found then
    select name into v_name from public.members where id = v_me;
    perform private.notify(p_member, 'family', v_name || 'เห็นสวัสดีของคุณแล้ว ❤', './#morning', 'morning-seen');
  end if;
end $$;

-- บันทึกรายชื่อคนที่เลือก (ใช้ร่วมกัน: สวัสดีตอนเช้า C7 + ขอความช่วยเหลือ C28)
create or replace function private.care_save(p_me uuid, p_ids jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[];
begin
  if p_ids is null or jsonb_typeof(p_ids) <> 'array' or jsonb_array_length(p_ids) > 20 then
    raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(distinct x::uuid), '{}') into v_ids from jsonb_array_elements_text(p_ids) x;
  if exists (select 1 from unnest(v_ids) i where i = p_me
                or not exists (select 1 from public.members m where m.id = i and m.active and m.user_id is not null)) then
    raise exception 'เลือกได้เฉพาะคนในบ้านที่มีบัญชี' using errcode = 'P0001';
  end if;
  delete from public.care_watchers where member_id = p_me and watcher_id <> all (v_ids);
  insert into public.care_watchers (member_id, watcher_id) select p_me, i from unnest(v_ids) i on conflict do nothing;
end $$;

-- ตั้งค่าของตัวเอง p: {on?, remind_at?: 'HH:MM', alert_at?: 'HH:MM' | null, watchers?: [member id]}
create or replace function public.fam_morning_set(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_mid();
  v_rem time;
  v_alert time;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
  insert into public.morning_cfg (member_id) values (v_me) on conflict (member_id) do nothing;
  select remind_at, alert_at into v_rem, v_alert from public.morning_cfg where member_id = v_me;
  if p ? 'remind_at' then v_rem := (p ->> 'remind_at')::time; end if;
  if p ? 'alert_at' then v_alert := nullif(p ->> 'alert_at', '')::time; end if;
  if v_rem is null or v_rem < '05:00' or v_rem > '20:00' then raise exception 'เวลาเตือนต้องอยู่ระหว่าง 05:00–20:00' using errcode = 'P0001'; end if;
  if v_alert is not null and v_alert <= v_rem then raise exception 'เวลาบอกคนที่เลือก ต้องหลังเวลาเตือน' using errcode = 'P0001'; end if;
  -- เลยเวลาไปแล้ววันนี้ = ไม่เตือนย้อน (กันวันแรกที่เปิด ลูกได้แจ้งเตือนทันที)
  update public.morning_cfg set
    enabled = coalesce((p ->> 'on')::boolean, enabled), remind_at = v_rem, alert_at = v_alert,
    reminded_on = case when (now() at time zone 'Asia/Bangkok')::time >= v_rem then private.bkk_day() else reminded_on end,
    alerted_on = case when v_alert is not null and (now() at time zone 'Asia/Bangkok')::time >= v_alert then private.bkk_day() else alerted_on end
  where member_id = v_me;
  if p ? 'watchers' then perform private.care_save(v_me, p -> 'watchers'); end if;
end $$;

-- ของฉัน + คนที่เลือกให้ฉันรู้ (14 วันล่าสุด)
create or replace function public.fam_morning() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select private.my_mid() as id), d as (select private.bkk_day() as day)
  select case when (select id from me) is null then null else jsonb_build_object(
    'day', (select day from d),
    'me', (select jsonb_build_object(
        'on', coalesce(c.enabled, false), 'set', c.member_id is not null,
        'remind_at', to_char(coalesce(c.remind_at, '10:00'), 'HH24:MI'),
        'alert_at', case when c.member_id is null then '18:00' else to_char(c.alert_at, 'HH24:MI') end,
        'watchers', coalesce((select jsonb_agg(w.watcher_id) from public.care_watchers w where w.member_id = me.id), '[]'::jsonb),
        'today', (select jsonb_build_object('mood', k.mood, 'at', k.at) from public.checkins k, d where k.member_id = me.id and k.day = d.day),
        'seen', coalesce((select jsonb_agg(jsonb_build_object('id', s.viewer_id, 'at', s.at) order by s.at)
                            from public.checkin_seen s, d where s.member_id = me.id and s.day = d.day
                             and private.is_watcher(me.id, s.viewer_id)), '[]'::jsonb),
        'days', coalesce((select jsonb_agg(jsonb_build_object('day', k.day, 'mood', k.mood) order by k.day)
                            from public.checkins k, d where k.member_id = me.id and k.day > d.day - 14), '[]'::jsonb))
      from me left join public.morning_cfg c on c.member_id = me.id),
    'watch', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.member_id,
        'remind_at', to_char(c.remind_at, 'HH24:MI'),
        'today', (select jsonb_build_object('mood', k.mood, 'at', k.at) from public.checkins k, d where k.member_id = c.member_id and k.day = d.day),
        'seen', exists (select 1 from public.checkin_seen s, d, me where s.member_id = c.member_id and s.day = d.day and s.viewer_id = me.id),
        'days', coalesce((select jsonb_agg(jsonb_build_object('day', k.day, 'mood', k.mood) order by k.day)
                            from public.checkins k, d where k.member_id = c.member_id and k.day > d.day - 14), '[]'::jsonb)))
      from public.morning_cfg c, me where c.enabled and private.is_watcher(c.member_id, me.id)), '[]'::jsonb)) end
$$;

-- ทุก 10 นาที (เรียกจาก housekeeping): ยังไม่ส่งถึงเวลาเตือน → เตือนเจ้าของ · ถึงเวลาบอก → บอกคนที่เลือก
create or replace function private.morning_tick(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_day date := private.bkk_day(p_now);
  v_t time := (p_now at time zone 'Asia/Bangkok')::time;
  r record;
begin
  for r in select c.*, m.name from public.morning_cfg c join public.members m on m.id = c.member_id and m.active
            where c.enabled and not exists (select 1 from public.checkins k where k.member_id = c.member_id and k.day = v_day) loop
    if v_t >= r.remind_at and r.reminded_on is distinct from v_day then
      update public.morning_cfg set reminded_on = v_day where member_id = r.member_id;
      perform private.notify(r.member_id, 'family', 'ส่งสวัสดีตอนเช้าให้ลูก ๆ หรือยัง', './#morning', 'morning');
    end if;
    if r.alert_at is not null and v_t >= r.alert_at and r.alerted_on is distinct from v_day then
      update public.morning_cfg set alerted_on = v_day where member_id = r.member_id;
      perform private.notify(w.watcher_id, 'family', r.name || 'ยังไม่ได้ส่งสวัสดีวันนี้ ลองโทรหาดูไหม', './#morning', 'morning-' || r.member_id)
         from public.care_watchers w where w.member_id = r.member_id and private.is_watcher(r.member_id, w.watcher_id);
    end if;
  end loop;
end $$;

revoke all on function private.bkk_day(timestamptz), private.is_watcher(uuid, uuid), private.morning_tick(timestamptz) from public, anon, authenticated;
revoke execute on function public.fam_morning_send(text), public.fam_morning_seen(uuid), public.fam_morning_set(jsonb), public.fam_morning() from public, anon;
grant execute on function public.fam_morning_send(text), public.fam_morning_seen(uuid), public.fam_morning_set(jsonb), public.fam_morning() to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
--  ขอความช่วยเหลือ (C28) — ปุ่มแดง กดค้าง 2 วินาที / กดแล้วยืนยัน
--  • บอกคนที่เลือกไว้ (care_watchers ชุดเดียวกับ C7) ทันที · ยังไม่ได้เลือกใคร = ทุกคนในบ้านที่มีบัญชี
--    (เรื่องด่วน ต้องถึงใครสักคน) · รายชื่อผู้รับจดไว้ตอนกด (to_ids) เปลี่ยนรายชื่อทีหลังไม่ทำให้คนอื่นเห็นย้อนหลัง
--  • ส่งตำแหน่งครั้งเดียวกับเรื่องนี้ แม้ไม่ได้เปิดแชร์ตำแหน่งไว้ · ปิดเรื่องแล้วลบพิกัดทันที (ค้างไม่เกิน 24 ชม.)
--  • แจ้งเตือน: "แม่ขอความช่วยเหลือ เปิดแอปดูด่วน" ไม่มีพิกัด (เปิดแอปถึงเห็น) · ส่งแบบด่วน (kind help)
--  • ไม่ใช่ระบบฉุกเฉิน ไม่ตรวจจับการล้ม · หน้าแอปมีปุ่มโทร 1669
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.help_calls (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.members (id) on delete cascade,
  to_ids     uuid[] not null default '{}',
  at         timestamptz not null default now(),
  pinged_at  timestamptz not null default now(),
  lat        double precision check (lat between -90 and 90),
  lng        double precision check (lng between -180 and 180),
  acc        real check (acc is null or acc between 0 and 100000),
  loc_at     timestamptz,
  closed_at  timestamptz,
  closed_by  uuid references public.members (id) on delete set null,
  closed_how text check (closed_how in ('ok', 'mistake', 'auto'))
);
create unique index if not exists help_calls_one_open on public.help_calls (member_id) where closed_at is null;
create index if not exists help_calls_member on public.help_calls (member_id);
create index if not exists help_calls_closed_by on public.help_calls (closed_by);

create table if not exists public.help_replies (
  call_id   uuid not null references public.help_calls (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  kind      text not null check (kind in ('going', 'called')),
  at        timestamptz not null default now(),
  primary key (call_id, member_id)
);
create index if not exists help_replies_member on public.help_replies (member_id);

alter table public.help_calls enable row level security;
alter table public.help_replies enable row level security;
revoke all on public.help_calls, public.help_replies from anon, authenticated;

-- คนที่จะได้รับเรื่อง: คนที่เลือกไว้ที่ยังใช้งาน · ไม่มี = ทุกคนในบ้านที่มีบัญชี
create or replace function private.care_people(p_member uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select array_agg(w.watcher_id order by w.watcher_id) from public.care_watchers w
       join public.members m on m.id = w.watcher_id and m.active and m.user_id is not null
      where w.member_id = p_member),
    (select array_agg(m.id order by m.id) from public.members m
      where m.id <> p_member and m.active and m.user_id is not null),
    '{}'::uuid[])
$$;

-- แจ้งทุกคนในเรื่อง ยกเว้น p_skip
create or replace function private.help_tell(p_call uuid, p_skip uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.help_calls;
begin
  select * into c from public.help_calls where id = p_call;
  perform private.notify(x, 'help', p_body, './#help', 'help-' || c.id)
     from unnest(array_append(c.to_ids, c.member_id)) x where x is distinct from p_skip;
end $$;

-- กดขอความช่วยเหลือ: มีเรื่องเปิดอยู่แล้ว = เตือนซ้ำ (ห่างกันอย่างน้อย 1 นาที) ไม่สร้างใหม่
create or replace function public.fam_help_send() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_mid();
  c public.help_calls;
  v_name text;
  v_new boolean := false;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  insert into public.help_calls (member_id, to_ids) values (v_me, private.care_people(v_me))
  on conflict (member_id) where closed_at is null do nothing
  returning * into c;
  v_new := c.id is not null;
  if not v_new then
    select * into c from public.help_calls where member_id = v_me and closed_at is null;
    if c.pinged_at > now() - interval '1 minute' then
      return jsonb_build_object('id', c.id, 'to', to_jsonb(c.to_ids), 'again', true, 'sent', false);
    end if;
    update public.help_calls set pinged_at = now(),
      to_ids = array(select distinct x from unnest(c.to_ids || private.care_people(v_me)) x order by x)
    where id = c.id returning * into c;
  end if;
  select name into v_name from public.members where id = v_me;
  perform private.notify(x, 'help', v_name || case when v_new then 'ขอความช่วยเหลือ เปิดแอปดูด่วน' else 'ยังรอความช่วยเหลือ เปิดแอปดูด่วน' end,
                         './#help', 'help-' || c.id)
     from unnest(c.to_ids) x;
  return jsonb_build_object('id', c.id, 'to', to_jsonb(c.to_ids), 'again', not v_new, 'sent', true);
end $$;

-- แนบตำแหน่งกับเรื่องที่เปิดอยู่ของตัวเอง p: {lat, lng, acc?}
create or replace function public.fam_help_loc(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid(); v_lat float8; v_lng float8; v_acc real;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(p -> 'lat') <> 'number' or jsonb_typeof(p -> 'lng') <> 'number' then
    raise exception 'ตำแหน่งไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  v_lat := (p ->> 'lat')::float8; v_lng := (p ->> 'lng')::float8;
  v_acc := case when jsonb_typeof(p -> 'acc') = 'number' then least((p ->> 'acc')::real, 100000) end;
  if v_lat not between -90 and 90 or v_lng not between -180 and 180 then raise exception 'ตำแหน่งไม่ถูกต้อง' using errcode = 'P0001'; end if;
  update public.help_calls set lat = v_lat, lng = v_lng, acc = v_acc, loc_at = now()
   where member_id = v_me and closed_at is null;
  if not found then raise exception 'ไม่มีเรื่องที่เปิดอยู่' using errcode = 'P0001'; end if;
end $$;

-- คนที่ได้รับเรื่องตอบ: going = กำลังไป · called = โทรหาแล้ว (ตอบซ้ำแบบเดิม = ไม่แจ้งซ้ำ)
create or replace function public.fam_help_reply(p_call uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid(); c public.help_calls; v_old text; v_me_name text; v_who text;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if coalesce(p_kind, '') not in ('going', 'called') then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
  select * into c from public.help_calls where id = p_call and closed_at is null and v_me = any (to_ids);
  if not found then raise exception 'ไม่พบ หรือเรื่องนี้ปิดไปแล้ว' using errcode = 'P0001'; end if;
  select kind into v_old from public.help_replies where call_id = c.id and member_id = v_me;
  insert into public.help_replies (call_id, member_id, kind) values (c.id, v_me, p_kind)
  on conflict (call_id, member_id) do update set kind = excluded.kind, at = now();
  if v_old is distinct from p_kind then
    select name into v_me_name from public.members where id = v_me;
    select name into v_who from public.members where id = c.member_id;
    perform private.notify(c.member_id, 'help', v_me_name || case when p_kind = 'going' then 'รับเรื่องแล้ว กำลังไปหาคุณ' else 'รับเรื่องแล้ว โทรหาคุณแล้ว' end,
                           './#help', 'help-' || c.id);
    perform private.notify(x, 'help', v_me_name || case when p_kind = 'going' then 'กำลังไปหา' || v_who else 'โทรหา' || v_who || 'แล้ว' end,
                           './#help', 'help-' || c.id)
       from unnest(c.to_ids) x where x <> v_me;
  end if;
end $$;

-- ปิดเรื่อง: เจ้าของ ok / mistake (กดผิด) · คนที่ได้รับเรื่อง ok เท่านั้น
create or replace function public.fam_help_close(p_call uuid, p_how text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid(); c public.help_calls; v_me_name text;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  select * into c from public.help_calls where id = p_call and closed_at is null and (member_id = v_me or v_me = any (to_ids));
  if not found then raise exception 'ไม่พบ หรือเรื่องนี้ปิดไปแล้ว' using errcode = 'P0001'; end if;
  if coalesce(p_how, '') not in ('ok', 'mistake') or (p_how = 'mistake' and c.member_id <> v_me) then
    raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  update public.help_calls set closed_at = now(), closed_by = v_me, closed_how = p_how, lat = null, lng = null, acc = null where id = c.id;   -- ปิดแล้วลบพิกัดทันที
  select name into v_me_name from public.members where id = v_me;
  perform private.help_tell(c.id, v_me, case
    when p_how = 'mistake' then v_me_name || 'ยกเลิกแล้ว กดผิด ไม่เป็นไร'
    when c.member_id = v_me then v_me_name || 'บอกว่าเรียบร้อยแล้ว ไม่ต้องห่วง'
    else v_me_name || 'ปิดเรื่องแล้ว เรียบร้อยดี' end);
end $$;

-- ตั้งรายชื่อคนที่เลือก (ใช้ร่วมกับสวัสดีตอนเช้า)
create or replace function public.fam_care_set(p_ids jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid();
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  perform private.care_save(v_me, p_ids);
end $$;

-- ของฉัน (เรื่องที่เปิดอยู่ + ใครตอบ) · เรื่องของคนอื่นที่ส่งถึงฉัน (พิกัด + ชื่อที่ประจำ) · รายชื่อผู้รับตอนนี้
create or replace function public.fam_help() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select private.my_mid() as id)
  select case when (select id from me) is null then null else jsonb_build_object(
    'to', to_jsonb(private.care_people((select id from me))),
    'chosen', exists (select 1 from public.care_watchers w, me where w.member_id = me.id),
    'mine', (select jsonb_build_object('id', c.id, 'at', c.at, 'to', to_jsonb(c.to_ids), 'loc', c.lat is not null, 'acc', c.acc, 'loc_at', c.loc_at,
        'replies', coalesce((select jsonb_agg(jsonb_build_object('id', r.member_id, 'kind', r.kind, 'at', r.at) order by r.at)
                              from public.help_replies r where r.call_id = c.id), '[]'::jsonb))
      from public.help_calls c, me where c.member_id = me.id and c.closed_at is null),
    'calls', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'member', c.member_id, 'at', c.at,
        'lat', c.lat, 'lng', c.lng, 'acc', c.acc, 'loc_at', c.loc_at, 'place', private.place_of(c.member_id, c.lat, c.lng),
        'replies', coalesce((select jsonb_agg(jsonb_build_object('id', r.member_id, 'kind', r.kind, 'at', r.at) order by r.at)
                              from public.help_replies r where r.call_id = c.id), '[]'::jsonb)) order by c.at desc)
      from public.help_calls c join public.members o on o.id = c.member_id and o.active, me
     where c.closed_at is null and me.id = any (c.to_ids)), '[]'::jsonb)) end
$$;

revoke all on function private.care_save(uuid, jsonb), private.care_people(uuid), private.help_tell(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.fam_help_send(), public.fam_help_loc(jsonb), public.fam_help_reply(uuid, text), public.fam_help_close(uuid, text),
  public.fam_care_set(jsonb), public.fam_help() from public, anon;
grant execute on function public.fam_help_send(), public.fam_help_loc(jsonb), public.fam_help_reply(uuid, text), public.fam_help_close(uuid, text),
  public.fam_care_set(jsonb), public.fam_help() to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
--  ถามก่อนโอน (C26) — กันมิจฉาชีพ
--  • มีคนขอให้โอนเงิน → เลือกว่าแบบไหน = ถามคนที่เลือกไว้ทันที (care_watchers ชุดเดียวกับ C7 / C28
--    ยังไม่เลือกใคร = ทุกคนในบ้านที่มีบัญชี) · รายชื่อผู้รับจดไว้ตอนกด (to_ids)
--  • แจ้งเตือนเขียนแค่ "แม่อยากถามอะไรด่วน" · แบบไหน / เล่าเพิ่ม / รูปหน้าจอ เปิดแอปถึงเห็น
--    เห็นเฉพาะเจ้าของเรื่อง + คนที่ได้รับ (ผู้ดูแลก็ไม่เห็นถ้าไม่ได้ถูกเลือก)
--  • คนที่ได้รับตอบ "เดี๋ยวโทรหา" / "อย่าเพิ่งโอน รอก่อน" → ขึ้นจอเจ้าของตัวใหญ่ + แจ้งเตือนเจ้าของ
--  • ปิดเรื่อง = ลบรูปกับข้อความเล่าเพิ่มทันที · ค้างเกิน 24 ชม. ปิดเอง · เก็บแค่ "แบบไหน + เวลา" 90 วัน
--  • คำลับครอบครัว: ผู้ดูแลตั้ง + เลือกว่าใครเห็น (ผู้ดูแลเห็นเสมอ) · มุกที่เจอบ่อย: ทุกคนในบ้านเห็น ผู้ดูแลแก้ได้
--  • แอปไม่ฟังสาย ไม่อ่านแชต ไม่ตรวจเลขบัญชี
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.ask_calls (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.members (id) on delete cascade,
  kind       text not null check (kind in ('official', 'kin', 'link', 'app', 'other')),
  note       text not null default '' check (length(note) <= 200),
  to_ids     uuid[] not null default '{}',
  at         timestamptz not null default now(),
  pinged_at  timestamptz not null default now(),
  closed_at  timestamptz,
  closed_by  uuid references public.members (id) on delete set null,
  closed_how text check (closed_how in ('ok', 'mistake', 'auto'))
);
create unique index if not exists ask_calls_one_open on public.ask_calls (member_id) where closed_at is null;
create index if not exists ask_calls_member on public.ask_calls (member_id);
create index if not exists ask_calls_closed_by on public.ask_calls (closed_by);

-- รูปหน้าจอ 1 รูปต่อเรื่อง เก็บในฐานข้อมูล (ปิดเรื่องแล้วลบได้ทันที ไม่มีไฟล์ค้างในที่เก็บไฟล์)
create table if not exists public.ask_photos (
  call_id uuid primary key references public.ask_calls (id) on delete cascade,
  data    text not null check (length(data) <= 1400000 and data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'),
  at      timestamptz not null default now()
);

create table if not exists public.ask_replies (
  call_id   uuid not null references public.ask_calls (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  kind      text not null check (kind in ('call', 'wait')),
  at        timestamptz not null default now(),
  primary key (call_id, member_id)
);
create index if not exists ask_replies_member on public.ask_replies (member_id);

-- คำลับครอบครัว + มุกที่เจอบ่อย (แถวเดียวทั้งบ้าน · tips ว่าง = ใช้ข้อความตั้งต้นในแอป)
create table if not exists public.scam_cfg (
  id      smallint primary key default 1 check (id = 1),
  word    text check (word is null or length(word) between 2 and 40),
  word_at timestamptz,
  tips    jsonb check (tips is null or (jsonb_typeof(tips) = 'array' and jsonb_array_length(tips) between 1 and 8)),
  at      timestamptz not null default now()
);
create table if not exists public.scam_word_viewers (
  member_id uuid primary key references public.members (id) on delete cascade
);

alter table public.ask_calls enable row level security;
alter table public.ask_photos enable row level security;
alter table public.ask_replies enable row level security;
alter table public.scam_cfg enable row level security;
alter table public.scam_word_viewers enable row level security;
revoke all on public.ask_calls, public.ask_photos, public.ask_replies, public.scam_cfg, public.scam_word_viewers from anon, authenticated;

-- แจ้งทุกคนในเรื่อง ยกเว้น p_skip
create or replace function private.ask_tell(p_call uuid, p_skip uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.ask_calls;
begin
  select * into c from public.ask_calls where id = p_call;
  perform private.notify(x, 'ask', p_body, './#ask', 'ask-' || c.id)
     from unnest(array_append(c.to_ids, c.member_id)) x where x is distinct from p_skip;
end $$;

-- ถาม p: {kind} · มีเรื่องที่ถามค้างอยู่ = เตือนซ้ำ (ห่างกันอย่างน้อย 1 นาที) ไม่สร้างใหม่
create or replace function public.fam_ask_send(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_mid();
  c public.ask_calls;
  v_new boolean := false;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  select * into c from public.ask_calls where member_id = v_me and closed_at is null;
  if not found then
    if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(p -> 'kind') is distinct from 'string'
       or (p ->> 'kind') not in ('official', 'kin', 'link', 'app', 'other') then
      raise exception 'เลือกก่อนว่าเป็นแบบไหน' using errcode = 'P0001';
    end if;
    insert into public.ask_calls (member_id, kind, to_ids) values (v_me, p ->> 'kind', private.care_people(v_me))
    on conflict (member_id) where closed_at is null do nothing
    returning * into c;
    v_new := c.id is not null;
    if not v_new then select * into c from public.ask_calls where member_id = v_me and closed_at is null; end if;
  end if;
  if not v_new then
    if c.pinged_at > now() - interval '1 minute' then
      return jsonb_build_object('id', c.id, 'to', to_jsonb(c.to_ids), 'again', true, 'sent', false);
    end if;
    update public.ask_calls set pinged_at = now(),
      to_ids = array(select distinct x from unnest(c.to_ids || private.care_people(v_me)) x order by x)
    where id = c.id returning * into c;
  end if;
  perform private.notify(x, 'ask', private.mname(v_me) || case when v_new then 'อยากถามอะไรด่วน เปิดแอปดูหน่อย' else 'ยังรอคำตอบ เปิดแอปดูหน่อย' end,
                         './#ask', 'ask-' || c.id)
     from unnest(c.to_ids) x;
  return jsonb_build_object('id', c.id, 'to', to_jsonb(c.to_ids), 'again', not v_new, 'sent', true);
end $$;

-- เจ้าของเรื่องเพิ่มรายละเอียด p: {note?: ข้อความ, photo?: 'data:image/jpeg;base64,…' | null (เอารูปออก)}
create or replace function public.fam_ask_more(p_call uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid(); c public.ask_calls; v_t text;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
  select * into c from public.ask_calls where id = p_call and member_id = v_me and closed_at is null;
  if not found then raise exception 'ไม่พบ หรือเรื่องนี้ปิดไปแล้ว' using errcode = 'P0001'; end if;
  if p ? 'note' then
    if jsonb_typeof(p -> 'note') <> 'string' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
    update public.ask_calls set note = left(btrim(p ->> 'note'), 200) where id = c.id;
  end if;
  if p ? 'photo' then
    v_t := jsonb_typeof(p -> 'photo');
    if v_t = 'null' then
      delete from public.ask_photos where call_id = c.id;
    elsif v_t = 'string' and length(p ->> 'photo') <= 1400000 and (p ->> 'photo') ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$' then
      insert into public.ask_photos (call_id, data) values (c.id, p ->> 'photo')
      on conflict (call_id) do update set data = excluded.data, at = now();
    else
      raise exception 'รูปนี้ใช้ไม่ได้ หรือใหญ่เกินไป' using errcode = 'P0001';
    end if;
  end if;
end $$;

-- รูปหน้าจอของเรื่องที่เปิดอยู่ — เจ้าของ + คนที่ได้รับเท่านั้น
create or replace function public.fam_ask_photo(p_call uuid) returns text
language sql stable security definer set search_path = '' as $$
  with me as (select private.my_mid() as id)
  select ph.data from public.ask_photos ph join public.ask_calls c on c.id = ph.call_id, me
   where c.id = p_call and c.closed_at is null and me.id is not null and (c.member_id = me.id or me.id = any (c.to_ids))
$$;

-- คนที่ได้รับตอบ: call = เดี๋ยวโทรหา · wait = อย่าเพิ่งโอน รอก่อน (ตอบซ้ำแบบเดิม = ไม่แจ้งซ้ำ)
-- แจ้งเจ้าของพร้อมคำตอบ (ให้เห็นบนจอล็อกทันที) · แจ้งคนอื่นในเรื่องแค่ว่ามีคนรับเรื่องแล้ว
create or replace function public.fam_ask_reply(p_call uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid(); c public.ask_calls; v_old text; v_me_name text; v_who text;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  if coalesce(p_kind, '') not in ('call', 'wait') then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
  select * into c from public.ask_calls where id = p_call and closed_at is null and v_me = any (to_ids);
  if not found then raise exception 'ไม่พบ หรือเรื่องนี้ปิดไปแล้ว' using errcode = 'P0001'; end if;
  select kind into v_old from public.ask_replies where call_id = c.id and member_id = v_me;
  insert into public.ask_replies (call_id, member_id, kind) values (c.id, v_me, p_kind)
  on conflict (call_id, member_id) do update set kind = excluded.kind, at = now();
  if v_old is distinct from p_kind then
    v_me_name := private.mname(v_me); v_who := private.mname(c.member_id);
    perform private.notify(c.member_id, 'ask', v_me_name || case when p_kind = 'wait' then 'บอกว่า อย่าเพิ่งโอน รอก่อน' else 'จะโทรหาเดี๋ยวนี้ รอรับสายนะ' end,
                           './#ask', 'ask-' || c.id);
    perform private.notify(x, 'ask', v_me_name || 'รับเรื่องของ' || v_who || 'แล้ว', './#ask', 'ask-' || c.id)
       from unnest(c.to_ids) x where x <> v_me;
  end if;
end $$;

-- ปิดเรื่อง: เจ้าของ ok / mistake (กดผิด) · คนที่ได้รับ ok เท่านั้น · ปิดแล้วลบรูป + ข้อความทันที
create or replace function public.fam_ask_close(p_call uuid, p_how text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_mid(); c public.ask_calls; v_me_name text;
begin
  if v_me is null then raise exception 'ยังไม่ได้อยู่ในบ้าน' using errcode = 'P0001'; end if;
  select * into c from public.ask_calls where id = p_call and closed_at is null and (member_id = v_me or v_me = any (to_ids));
  if not found then raise exception 'ไม่พบ หรือเรื่องนี้ปิดไปแล้ว' using errcode = 'P0001'; end if;
  if coalesce(p_how, '') not in ('ok', 'mistake') or (p_how = 'mistake' and c.member_id <> v_me) then
    raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  update public.ask_calls set closed_at = now(), closed_by = v_me, closed_how = p_how, note = '' where id = c.id;
  delete from public.ask_photos where call_id = c.id;
  v_me_name := private.mname(v_me);
  perform private.ask_tell(c.id, v_me, case
    when p_how = 'mistake' then v_me_name || 'ยกเลิกแล้ว กดผิด ไม่เป็นไร'
    when c.member_id = v_me then v_me_name || 'บอกว่าเรียบร้อยแล้ว ไม่ต้องห่วง'
    else v_me_name || 'ปิดเรื่องแล้ว เรียบร้อยดี' end);
end $$;

-- คำลับครอบครัว: ผู้ดูแล + คนที่ผู้ดูแลเลือกเท่านั้น (ไม่ได้รับสิทธิ์ = ได้ null)
create or replace function public.fam_ask_word() returns text
language sql stable security definer set search_path = '' as $$
  select case when private.my_mid() is not null and (private.is_admin()
      or exists (select 1 from public.scam_word_viewers v where v.member_id = private.my_mid()))
    then (select word from public.scam_cfg where id = 1) end
$$;

-- ผู้ดูแลตั้งค่า p: {word?: ข้อความ | null (ลบ), viewers?: [member id], tips?: [ข้อความ] | null (กลับเป็นแบบตั้งต้น)}
create or replace function public.fam_ask_cfg(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_w text; v_ids uuid[]; v_tips jsonb;
begin
  if not private.is_admin() then raise exception 'เฉพาะผู้ดูแล' using errcode = 'P0001'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
  insert into public.scam_cfg (id) values (1) on conflict (id) do nothing;
  if p ? 'word' then
    if jsonb_typeof(p -> 'word') = 'null' then
      update public.scam_cfg set word = null, word_at = now(), at = now() where id = 1;
    elsif jsonb_typeof(p -> 'word') = 'string' then
      v_w := btrim(regexp_replace(p ->> 'word', '\s+', ' ', 'g'));
      if length(v_w) < 2 or length(v_w) > 40 then raise exception 'คำลับต้องยาว 2–40 ตัวอักษร' using errcode = 'P0001'; end if;
      update public.scam_cfg set word = v_w, word_at = now(), at = now() where id = 1;
    else
      raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001';
    end if;
  end if;
  if p ? 'viewers' then
    if jsonb_typeof(p -> 'viewers') <> 'array' or jsonb_array_length(p -> 'viewers') > 20 then
      raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001';
    end if;
    select coalesce(array_agg(distinct a.v::uuid), '{}') into v_ids from jsonb_array_elements_text(p -> 'viewers') as a(v);
    if exists (select 1 from unnest(v_ids) i
                where not exists (select 1 from public.members m where m.id = i and m.active and m.user_id is not null)) then
      raise exception 'เลือกได้เฉพาะคนในบ้านที่มีบัญชี' using errcode = 'P0001';
    end if;
    delete from public.scam_word_viewers where member_id <> all (v_ids);
    insert into public.scam_word_viewers (member_id) select i from unnest(v_ids) i on conflict do nothing;
  end if;
  if p ? 'tips' then
    if jsonb_typeof(p -> 'tips') = 'null' then
      v_tips := null;
    elsif jsonb_typeof(p -> 'tips') = 'array'
          and not exists (select 1 from jsonb_array_elements(p -> 'tips') as a(v) where jsonb_typeof(a.v) <> 'string') then
      select jsonb_agg(left(btrim(a.t), 140) order by a.n) into v_tips
        from jsonb_array_elements_text(p -> 'tips') with ordinality as a(t, n) where btrim(a.t) <> '';
      if v_tips is not null and jsonb_array_length(v_tips) > 8 then raise exception 'มุกใส่ได้ไม่เกิน 8 ข้อ' using errcode = 'P0001'; end if;
    else
      raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001';
    end if;
    update public.scam_cfg set tips = v_tips, at = now() where id = 1;
  end if;
end $$;

-- ของฉัน (เรื่องที่ถามค้าง + ใครตอบ) · เรื่องของคนอื่นที่ถามฉัน · คำลับ (มีไหม / ฉันดูได้ไหม — ไม่ส่งตัวคำ) · มุก
create or replace function public.fam_ask() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select private.my_mid() as id)
  select case when (select id from me) is null then null else jsonb_build_object(
    'to', to_jsonb(private.care_people((select id from me))),
    'chosen', exists (select 1 from public.care_watchers w, me where w.member_id = me.id),
    'mine', (select jsonb_build_object('id', c.id, 'at', c.at, 'kind', c.kind, 'note', c.note, 'to', to_jsonb(c.to_ids),
        'photo', exists (select 1 from public.ask_photos ph where ph.call_id = c.id),
        'replies', coalesce((select jsonb_agg(jsonb_build_object('id', r.member_id, 'kind', r.kind, 'at', r.at) order by r.at)
                              from public.ask_replies r where r.call_id = c.id), '[]'::jsonb))
      from public.ask_calls c, me where c.member_id = me.id and c.closed_at is null),
    'calls', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'member', c.member_id, 'at', c.at, 'kind', c.kind, 'note', c.note,
        'photo', exists (select 1 from public.ask_photos ph where ph.call_id = c.id),
        'replies', coalesce((select jsonb_agg(jsonb_build_object('id', r.member_id, 'kind', r.kind, 'at', r.at) order by r.at)
                              from public.ask_replies r where r.call_id = c.id), '[]'::jsonb)) order by c.at desc)
      from public.ask_calls c join public.members o on o.id = c.member_id and o.active, me
     where c.closed_at is null and me.id = any (c.to_ids)), '[]'::jsonb),
    'word', jsonb_build_object('set', exists (select 1 from public.scam_cfg where id = 1 and word is not null),
                               'see', private.is_admin() or exists (select 1 from public.scam_word_viewers v, me where v.member_id = me.id)),
    'tips', (select tips from public.scam_cfg where id = 1),
    'viewers', case when private.is_admin()
                 then coalesce((select jsonb_agg(v.member_id order by v.member_id) from public.scam_word_viewers v), '[]'::jsonb) end
  ) end
$$;

revoke all on function private.ask_tell(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.fam_ask(), public.fam_ask_send(jsonb), public.fam_ask_more(uuid, jsonb), public.fam_ask_photo(uuid),
  public.fam_ask_reply(uuid, text), public.fam_ask_close(uuid, text), public.fam_ask_word(), public.fam_ask_cfg(jsonb) from public, anon;
grant execute on function public.fam_ask(), public.fam_ask_send(jsonb), public.fam_ask_more(uuid, jsonb), public.fam_ask_photo(uuid),
  public.fam_ask_reply(uuid, text), public.fam_ask_close(uuid, text), public.fam_ask_word(), public.fam_ask_cfg(jsonb) to authenticated;
