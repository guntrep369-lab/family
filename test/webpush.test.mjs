// ตัวส่งแจ้งเตือน: เข้ารหัสตรงตามตัวอย่างใน RFC 8291 + เครื่องปลายทางถอดได้ + ลายเซ็น VAPID ถูก
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createPublicKey, verify, randomBytes } from 'node:crypto';
import ece from 'http_ece';
import { encrypt, makeVapidKeys, vapidAuth, b64u, unb64u } from '../supabase/functions/notify/webpush.js';

const P256 = { name: 'ECDH', namedCurve: 'P-256' };

test('เข้ารหัสได้ตรงตัวอย่างใน RFC 8291 ทุกไบต์', async () => {
  const asPub = unb64u('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const jwk = { kty: 'EC', crv: 'P-256', d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
    x: b64u(asPub.slice(1, 33)), y: b64u(asPub.slice(33)) };
  const asKeys = {
    publicKey: await crypto.subtle.importKey('raw', asPub, P256, true, []),
    privateKey: await crypto.subtle.importKey('jwk', jwk, P256, false, ['deriveBits']),
  };
  const body = await encrypt('When I grow up, I want to be a watermelon',
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    'BTBZMqHH6r4Tts7J_aSIgg', { asKeys, salt: unb64u('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(b64u(body),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
    'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
    'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('ข้อความภาษาไทยที่สุ่มกุญแจ — เครื่องปลายทาง (http_ece) ถอดได้ครบ', async () => {
  const ua = createECDH('prime256v1');
  ua.generateKeys();
  const auth = randomBytes(16);
  const payload = JSON.stringify({ title: 'บ้านเรา', body: 'แม่ ขอดูตำแหน่งของคุณ', url: './#loc', tag: 'ping-x' });
  const body = await encrypt(payload, b64u(ua.getPublicKey()), b64u(auth));
  const plain = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ua, authSecret: auth });
  assert.equal(plain.toString('utf8'), payload);
  // สุ่มใหม่ทุกครั้ง — ข้อความเดิมเข้ารหัสสองครั้งไม่เหมือนกัน
  assert.notEqual(b64u(body), b64u(await encrypt(payload, b64u(ua.getPublicKey()), b64u(auth))));
  await assert.rejects(encrypt(payload, 'AAAA', b64u(auth)), /p256dh/);
});

test('ลายเซ็น VAPID ตรวจผ่านด้วยกุญแจสาธารณะ / aud = ต้นทางของผู้ให้บริการ', async () => {
  const v = { ...(await makeVapidKeys()), subject: 'https://guntrep369-lab.github.io/family/' };
  const raw = unb64u(v.publicKey);
  assert.equal(raw.length, 65);
  const now = Date.UTC(2026, 11, 13, 3, 0, 0);
  const h = await vapidAuth('https://fcm.googleapis.com/fcm/send/abc:def', v, now);
  const m = h.match(/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/);
  assert.ok(m);
  assert.equal(m[4], v.publicKey);
  const claims = JSON.parse(Buffer.from(unb64u(m[2])).toString());
  assert.deepEqual(claims, { aud: 'https://fcm.googleapis.com', exp: now / 1000 + 12 * 3600, sub: v.subject });
  const pub = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(raw.slice(1, 33)), y: b64u(raw.slice(33)) }, format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from(m[1] + '.' + m[2]), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(unb64u(m[3]))));
});
