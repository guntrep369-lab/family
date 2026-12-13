// ทดสอบ QR พร้อมเพย์ (pay.js) — รัน: npm test
//   • ข้อความใน QR ต้องตรงกับไลบรารี promptpay-qr ของ dtinth (ใช้กันแพร่หลาย) ทุกแบบ
//   • วาดเป็น QR ด้วยไลบรารีที่แอปใช้จริง (vendor/qrcode.js) แล้วอ่านกลับด้วย jsQR ต้องได้ข้อความเดิม
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import reference from 'promptpay-qr';
import jsQRmod from 'jsqr';
import '../pay.js';

const P = globalThis.FamPay;
const require = createRequire(import.meta.url);
const qrcode = require('qrcode-generator');
const jsQR = jsQRmod.default || jsQRmod;

// เลขบัตร 13 หลักที่หลักสุดท้ายถูก (สร้างจาก 12 หลักแรก)
function withCheck(d12) {
  let s = 0;
  for (let i = 0; i < 12; i++) s += +d12[i] * (13 - i);
  return d12 + ((11 - s % 11) % 10);
}

test('ข้อความตรงกับ promptpay-qr ทุกแบบ: มือถือ / บัตร / e-Wallet / มียอด-ไม่มียอด', () => {
  const targets = ['0812345678', '091-234-5678', '0601234567', withCheck('110170012345'), withCheck('310990000001'), '004999000288505'];
  const amounts = [undefined, 1, 1.5, 0.01, 25.75, 100.1, 3000, 1234567.89, 9999999.99];
  for (const t of targets) for (const a of amounts) {
    assert.equal(P.payload(t, a), reference(t, a ? { amount: a } : {}), t + ' ' + a);
  }
  // สุ่มยอดมีสตางค์อีก 300 ครั้ง
  for (let i = 0; i < 300; i++) {
    const a = Math.round(Math.random() * 5000000) / 100 || 0.01;
    assert.equal(P.payload('0899999999', a), reference('0899999999', { amount: a }), String(a));
  }
  // ยอด 0 / ว่าง = QR ไม่มียอด (คนจ่ายพิมพ์เอง)
  assert.equal(P.payload('0812345678', 0), reference('0812345678', {}));
  assert.equal(P.payload('0812345678', ''), reference('0812345678', {}));
  // ค่าตรวจมาตรฐานของ CRC-16/CCITT-FALSE
  assert.equal(P.crc16('123456789'), '29B1');
});

test('วาดเป็น QR แล้วอ่านกลับได้ข้อความเดิม (ไลบรารีเดียวกับในแอป)', () => {
  assert.equal(readFileSync(new URL('../vendor/qrcode.js', import.meta.url), 'utf8'),
    readFileSync(require.resolve('qrcode-generator'), 'utf8'), 'vendor/qrcode.js ต้องเป็นไฟล์เดียวกับไลบรารี');
  for (const [t, a] of [['0812345678', 3000], [withCheck('110170012345'), 1.5], ['004999000288505', undefined]]) {
    const text = P.payload(t, a);
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount(), k = 4, quiet = 4, w = (n + quiet * 2) * k;
    const px = new Uint8ClampedArray(w * w * 4).fill(255);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (!q.isDark(r, c)) continue;
      for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) {
        const i = (((r + quiet) * k + y) * w + (c + quiet) * k + x) * 4;
        px[i] = px[i + 1] = px[i + 2] = 0;
      }
    }
    const got = jsQR(px, w, w);
    assert.ok(got, 'อ่าน QR ไม่ได้');
    assert.equal(got.data, text);
  }
});

test('ตรวจเลขก่อนบันทึก: มือถือ 06/08/09 · บัตรต้องหลักตรวจถูก · e-Wallet 15 หลัก', () => {
  assert.deepEqual(P.parse('081-234-5678'), { kind: 'phone', value: '0812345678' });
  assert.deepEqual(P.parse(' 06 1234 5678 '), { kind: 'phone', value: '0612345678' });
  assert.ok(P.parse('0212345678').error, 'เบอร์บ้านใช้ไม่ได้');
  const id = withCheck('110170012345');
  assert.deepEqual(P.parse(id), { kind: 'id', value: id });
  const bad = id.slice(0, 12) + ((+id[12] + 1) % 10);
  assert.match(P.parse(bad).error, /ไม่ถูก/);
  assert.deepEqual(P.parse('004999000288505'), { kind: 'ewallet', value: '004999000288505' });
  assert.ok(P.parse('12345').error);
  assert.ok(P.parse('').error);
  assert.equal(P.pretty({ kind: 'phone', value: '0812345678' }), '081-234-5678');
  assert.equal(P.mask({ kind: 'phone', value: '0812345678' }), '081-xxx-5678');
  assert.equal(P.pretty({ kind: 'id', value: id }), id[0] + '-' + id.slice(1, 5) + '-' + id.slice(5, 10) + '-' + id.slice(10, 12) + '-' + id[12]);
  assert.ok(!P.mask({ kind: 'id', value: id }).includes(id.slice(1, 10)), 'ปิดหลักกลางของเลขบัตร');
});
