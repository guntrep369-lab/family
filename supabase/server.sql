-- ตั้งค่าฝั่งเซิร์ฟเวอร์ของแจ้งเตือน — รันบน Supabase จริงเท่านั้น (ทดสอบในเครื่องไม่ใช้ไฟล์นี้)
-- ลำดับ: family.sql → ส่งตัวส่ง supabase/functions/notify ขึ้น (ปิด Verify JWT) → ไฟล์นี้ → select private.push_kick()
-- รันซ้ำได้: รหัสปลุกตัวส่งเดิมไม่เปลี่ยน (ถ้าอยากเปลี่ยน: update private.push_config set secret = ... แล้วจบ)
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

insert into private.push_config (id, url, secret)
values (1, 'https://stwshrfmvnugqibrqjcg.supabase.co/functions/v1/notify',
        replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (id) do update set url = excluded.url;

-- ทุกเช้า 9 โมง (เวลาไทย = 02:00 UTC): ถึงวันผ่อน / รายการรอยืนยันค้าง
select cron.schedule('fam-daily-reminders', '0 2 * * *', 'select private.daily_reminders()');
-- ทุก 10 นาที: ลบตำแหน่งเก่าเกิน 24 ชม. / ของเก่า + ส่งแจ้งเตือนที่ค้างซ้ำ
select cron.schedule('fam-housekeeping', '*/10 * * * *', 'select private.housekeeping()');
