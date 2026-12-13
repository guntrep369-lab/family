/* พร้อมเพย์ — สร้างข้อความใน QR ตามมาตรฐาน EMVCo ที่ธนาคารไทยใช้ (Thai QR Payment)
 * ทำในเครื่องทั้งหมด เลขพร้อมเพย์ไม่ถูกส่งไปที่ไหน
 * ตรวจกับไลบรารี promptpay-qr (dtinth) ทุกแบบ + อ่าน QR กลับด้วย jsQR: test/pay.test.mjs */
(function (G) {
  'use strict';

  function digits(s) { return String(s == null ? '' : s).replace(/[^0-9]/g, ''); }

  // เลขบัตรประชาชน / เลขผู้เสียภาษี 13 หลัก — หลักสุดท้ายคือเลขตรวจ (กันพิมพ์ผิด)
  function idOk(d) {
    if (!/^[0-9]{13}$/.test(d)) return false;
    var s = 0;
    for (var i = 0; i < 12; i++) s += +d[i] * (13 - i);
    return (11 - s % 11) % 10 === +d[12];
  }

  // แยกชนิดจากจำนวนหลัก: มือถือ 10 หลัก (06/08/09) · บัตร 13 หลัก · e-Wallet 15 หลัก
  function parse(s) {
    var d = digits(s);
    if (/^0[689][0-9]{8}$/.test(d)) return { kind: 'phone', value: d };
    if (d.length === 13) return idOk(d) ? { kind: 'id', value: d } : { error: 'เลขบัตร 13 หลักไม่ถูก ลองเช็กอีกครั้ง' };
    if (d.length === 15) return { kind: 'ewallet', value: d };
    if (d.length === 10) return { error: 'เบอร์มือถือต้องขึ้นต้นด้วย 06 08 หรือ 09' };
    return { error: 'ใส่เบอร์มือถือ 10 หลัก เลขบัตรประชาชน 13 หลัก หรือเลข e-Wallet 15 หลัก' };
  }

  function f(id, v) { return id + ('0' + v.length).slice(-2) + v; }

  // CRC-16/CCITT-FALSE (poly 0x1021, เริ่ม 0xFFFF) ตามที่ EMVCo กำหนด
  function crc16(s) {
    var c = 0xffff;
    for (var i = 0; i < s.length; i++) {
      c ^= s.charCodeAt(i) << 8;
      for (var j = 0; j < 8; j++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
    }
    return ('000' + c.toString(16).toUpperCase()).slice(-4);
  }

  function amountText(a) {
    var n = Math.round(Number(a) * 100) / 100;
    return n > 0 ? n.toFixed(2) : '';
  }

  // target: เลขพร้อมเพย์ · amount: ยอด (ไม่ใส่ = คนจ่ายพิมพ์ยอดเองในแอปธนาคาร)
  function payload(target, amount) {
    var d = digits(target), type, val;
    if (d.length >= 15) { type = '03'; val = d; }
    else if (d.length >= 13) { type = '02'; val = d; }
    else { type = '01'; val = ('0000000000000' + d.replace(/^0/, '66')).slice(-13); }
    var a = amountText(amount);
    var s = f('00', '01') + f('01', a ? '12' : '11') +
      f('29', f('00', 'A000000677010111') + f(type, val)) +
      f('58', 'TH') + f('53', '764') + (a ? f('54', a) : '') + '6304';
    return s + crc16(s);
  }

  // แสดงเต็ม (เจ้าของดูของตัวเอง)
  function pretty(p) {
    if (!p) return '';
    var v = p.value;
    if (p.kind === 'phone') return v.slice(0, 3) + '-' + v.slice(3, 6) + '-' + v.slice(6);
    if (p.kind === 'id') return v[0] + '-' + v.slice(1, 5) + '-' + v.slice(5, 10) + '-' + v.slice(10, 12) + '-' + v[12];
    return v.replace(/(\d{3})(\d{4})(\d{4})(\d{4})/, '$1 $2 $3 $4');
  }

  // ปิดบางหลัก (คนที่สแกนจ่ายเห็น — แอปธนาคารจะขึ้นชื่อบัญชีให้เช็กอีกที)
  function mask(p) {
    if (!p) return '';
    var v = p.value;
    if (p.kind === 'phone') return v.slice(0, 3) + '-xxx-' + v.slice(6);
    if (p.kind === 'id') return 'x-xxxx-xxxxx-' + v.slice(10, 12) + '-' + v[12];
    return 'xxx xxxx xxxx ' + v.slice(11);
  }

  function kindName(k) { return k === 'phone' ? 'เบอร์มือถือ' : k === 'id' ? 'เลขบัตรประชาชน' : 'e-Wallet'; }

  G.FamPay = { digits: digits, idOk: idOk, parse: parse, crc16: crc16, amountText: amountText, payload: payload,
    pretty: pretty, mask: mask, kindName: kindName };
})(typeof window !== 'undefined' ? window : globalThis);
