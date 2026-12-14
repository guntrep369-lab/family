/* sw.js — รับแจ้งเตือนของ "บ้านเรา"
 * ไม่เก็บไฟล์แอปไว้ในเครื่อง (เปิดแอปได้เมื่อมีเน็ต) — มีไว้รับแจ้งเตือนอย่างเดียว
 * ข้อความแจ้งเตือนเข้ารหัสมาจากตัวส่ง (supabase/functions/notify) มีแค่หัวข้อสั้น ๆ ไม่มียอดเงิน / พิกัด
 */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  var url = new URL(d.url || './', self.registration.scope).href;
  e.waitUntil(self.registration.showNotification(d.title || 'บ้านเรา', {
    body: d.body || 'มีเรื่องใหม่ในบ้าน',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    lang: 'th',
    // ขอความช่วยเหลือ (C28) / ถามก่อนโอน (C26): ค้างบนจอจนกว่าจะแตะ + สั่น
    requireInteraction: d.kind === 'help' || d.kind === 'ask',
    vibrate: d.kind === 'help' ? [400, 150, 400, 150, 400] : d.kind === 'ask' ? [300, 120, 300] : undefined,
    data: { url: url },
  }));
});

// แตะแจ้งเตือน → เปิดแอปที่หน้านั้น (แอปเปิดอยู่แล้ว = สลับหน้าในแอปเดิม ไม่ต้องใส่รหัสใหม่)
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(self.registration.scope) === 0 && 'focus' in c) {
        c.postMessage({ open: url });
        return c.focus();
      }
    }
    return self.clients.openWindow(url);
  }));
});
