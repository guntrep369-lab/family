# วาดไอคอนแอป "บ้านเรา": สมุดสีครีมบนพื้นเขียวหยก มีตรายางแดงที่มุม
# รัน: python tools/make-icons.py  (ต้องมี Pillow)
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / 'icons'
OUT.mkdir(exist_ok=True)
JADE, CREAM, LINE, STAMP = (11, 94, 79), (243, 235, 211), (188, 176, 140), (194, 53, 43)
N = 1024  # วาดใหญ่แล้วย่อ ขอบจะเนียน


def draw(full_bleed=True):
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if full_bleed:
        d.rectangle([0, 0, N, N], fill=JADE)
    else:
        d.rounded_rectangle([0, 0, N - 1, N - 1], radius=220, fill=JADE)
    # สมุด (อยู่ในวงกลางปลอดภัยของไอคอนแบบ maskable)
    x0, y0, x1, y1 = 300, 250, 724, 774
    d.rounded_rectangle([x0 + 18, y0 + 18, x1 + 18, y1 + 18], radius=34, fill=(6, 66, 55))
    d.rounded_rectangle([x0, y0, x1, y1], radius=34, fill=CREAM)
    d.rectangle([x0, y0, x0 + 46, y1], fill=(222, 210, 176))
    d.rounded_rectangle([x0, y0, x0 + 60, y1], radius=34, outline=None)
    for i, y in enumerate(range(y0 + 120, y1 - 60, 78)):
        d.line([x0 + 100, y, x1 - 60 - (90 if i % 2 else 0), y], fill=LINE, width=14)
    # ตรายาง
    cx, cy, r = 650, 690, 118
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=STAMP, width=22)
    d.ellipse([cx - r + 34, cy - r + 34, cx + r - 34, cy + r - 34], outline=STAMP, width=10)
    d.line([cx - 40, cy + 2, cx - 8, cy + 34, cx + 46, cy - 30], fill=STAMP, width=22, joint='curve')
    return im


full, round_ = draw(True), draw(False)
for size, src, name in [(512, full, 'icon-512.png'), (192, full, 'icon-192.png'),
                        (180, full, 'icon-180.png'), (32, round_, 'icon-32.png'),
                        (512, round_, 'icon-512-any.png')]:
    src.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)
# ไอคอนเล็กบนแถบแจ้งเตือน Android (ขาวล้วนบนพื้นใส ระบบลงสีเอง): สมุด + ติ๊ก
b = Image.new('RGBA', (N, N), (0, 0, 0, 0))
d = ImageDraw.Draw(b)
W = (255, 255, 255, 255)
d.rounded_rectangle([250, 170, 774, 854], radius=70, fill=W)
d.rectangle([250, 170, 330, 854], fill=(0, 0, 0, 0))
d.line([400, 520, 490, 610, 650, 420], fill=(0, 0, 0, 0), width=70, joint='curve')
b.resize((96, 96), Image.LANCZOS).save(OUT / 'badge-96.png', optimize=True)
print('ok', sorted(p.name for p in OUT.iterdir()))
