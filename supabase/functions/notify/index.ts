// ตัวส่งแจ้งเตือน (Supabase Edge Function "notify")
//   • ฐานข้อมูลปลุกด้วย pg_net ทุกครั้งที่มีข้อความเข้าคิว push_outbox + ทุก 10 นาทีถ้ายังค้าง (supabase/server.sql)
//   • ต้องมีรหัส x-fam-secret ตรงกับ private.push_config.secret — คนนอกเรียกแล้วไม่ได้อะไร
//   • ครั้งแรกสร้างกุญแจผู้ส่ง (VAPID) เอง เก็บในฐานข้อมูล — กุญแจลับไม่เคยอยู่ในไฟล์หรือแชต
//   • ไม่ต้องตั้ง secret เพิ่ม: SUPABASE_DB_URL มีให้ทุกฟังก์ชันอยู่แล้ว
import postgres from 'npm:postgres@3.4.5';
import { makeVapidKeys, sendPush } from './webpush.js';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 });

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

type Job = { id: number; member_id: string; kind: string; title: string; body: string; url: string; tag: string };
type Sub = { id: string; member_id: string; endpoint: string; p256dh: string; auth: string };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const [cfg] = await sql`select secret, subject, public_key, private_jwk from private.push_config where id = 1`;
  if (!cfg || !cfg.secret || !same(req.headers.get('x-fam-secret') ?? '', cfg.secret)) {
    return new Response('forbidden', { status: 403 });
  }

  let vapid = { publicKey: cfg.public_key as string, privateJwk: cfg.private_jwk, subject: cfg.subject as string };
  if (!vapid.publicKey) {
    const k = await makeVapidKeys();
    await sql`update private.push_config set public_key = ${k.publicKey}, private_jwk = ${sql.json(k.privateJwk)}, at = now()
               where id = 1 and public_key is null`;
    const [c] = await sql`select public_key, private_jwk from private.push_config where id = 1`;
    vapid = { publicKey: c.public_key, privateJwk: c.private_jwk, subject: cfg.subject };
  }

  const out = { sent: 0, gone: 0, failed: 0, retry: 0 };
  for (let round = 0; round < 5; round++) {
    // จองงาน (sent_at = now) — ตัวส่งหลายตัวพร้อมกันไม่ส่งซ้ำ
    const jobs = await sql<Job[]>`
      update public.push_outbox set sent_at = now(), tries = tries + 1
       where id in (select id from public.push_outbox
                     where sent_at is null and tries < 3 and at > now() - interval '1 day'
                     order by id limit 50 for update skip locked)
      returning id, member_id, kind, title, body, url, tag`;
    if (!jobs.length) break;
    const members = [...new Set(jobs.map((j) => j.member_id))];
    const subs = await sql<Sub[]>`
      select s.id, s.member_id, s.endpoint, s.p256dh, s.auth from public.push_subs s
        join public.members m on m.id = s.member_id and m.user_id = s.user_id and m.active
       where s.member_id in ${sql(members)}`;

    const ok = new Set<string>(), gone = new Set<string>(), bad = new Set<string>();
    const retry: number[] = [];
    await Promise.all(jobs.map(async (j) => {
      const mine = subs.filter((s) => s.member_id === j.member_id);
      let delivered = false, again = false;
      await Promise.all(mine.map(async (s) => {
        try {
          const r = await sendPush(s, { title: j.title, body: j.body, url: j.url, tag: j.tag, kind: j.kind }, vapid,
            { ttl: j.kind === 'loc' ? 3600 : 86400, urgency: j.kind === 'loc' || j.kind === 'help' || j.kind === 'ask' ? 'high' : 'normal' });
          await r.body?.cancel();
          if (r.ok) { delivered = true; ok.add(s.id); out.sent++; }
          else if (r.status === 404 || r.status === 410) { gone.add(s.id); out.gone++; }
          else if (r.status === 429 || r.status >= 500) { again = true; out.retry++; }
          else { bad.add(s.id); out.failed++; }
        } catch (_e) {
          again = true; out.retry++;
        }
      }));
      if (!delivered && again) retry.push(j.id);
    }));

    if (gone.size) await sql`delete from public.push_subs where id in ${sql([...gone])}`;
    if (bad.size) await sql`update public.push_subs set fails = fails + 1 where id in ${sql([...bad])}`;
    if (ok.size) await sql`update public.push_subs set fails = 0 where id in ${sql([...ok])} and fails > 0`;
    if (retry.length) await sql`update public.push_outbox set sent_at = null where id in ${sql(retry)}`;
  }
  return Response.json({ ok: true, ...out });
});
