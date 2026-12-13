# ไอคอนแอป "บ้านเรา": คำว่า บ้านเรา บนป้ายไม้ ใต้หลังคาเรือนไทย บนพื้นเขียวหยก
# รัน: python tools/make-icons.py  (ต้องมี Pillow)
#
# ภาพต้นแบบอยู่ใน tools/icon-src/
#   roof.png        หลังคาเรือนไทย ตัดจากภาพ Higgsfield job 32ca7071-436c-4dcd-acf7-93a9ab390b0e
#                   (gpt_image_2_6, ลายเส้นตาม job ตั้งต้น e128cc0a-31f4-4760-8f46-02ba7ad8f7dc)
#   house-word.png  หลังคา + ป้าย "บ้านเรา" — ตัวหนังสือพิมพ์ด้วยฟอนต์ Chonburi (Google Fonts, OFL)
#                   ไม่ได้ให้ AI เขียน แล้วใส่เม็ดหมึกให้เหมือนงานพิมพ์บล็อกไม้
#
# ไอคอนเล็ก (แท็บเบราว์เซอร์ 32 px, แถบแจ้งเตือน) ใช้หลังคาอย่างเดียว เพราะตัวหนังสืออ่านไม่ออก
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'tools' / 'icon-src', ROOT / 'icons'
OUT.mkdir(exist_ok=True)
JADE = (11, 94, 79)
N = 1024  # วาดใหญ่แล้วย่อ ขอบจะเนียน

WORD = Image.open(SRC / 'house-word.png').convert('RGBA')
ROOF = Image.open(SRC / 'roof.png').convert('RGBA')


def solid_bbox(im, thr=40):
    return im.getchannel('A').point(lambda v: 255 if v > thr else 0).getbbox()


def scaled(im, k):
    return im.resize((max(1, round(im.size[0] * k)), max(1, round(im.size[1] * k))), Image.LANCZOS)


def reach(im):
    """ระยะไกลสุดจากกลางภาพถึงจุดทึบ — ใช้กันมุมโดนตัดตอน Android ตัดไอคอนเป็นวงกลม"""
    a = im.getchannel('A').point(lambda v: 255 if v > 40 else 0)
    w, h = im.size
    px, best = a.load(), 0.0
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            if px[x, y]:
                best = max(best, ((x - w / 2) ** 2 + (y - h / 2) ** 2) ** 0.5)
    return best


def plate(rounded):
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if rounded:
        d.rounded_rectangle([0, 0, N - 1, N - 1], radius=220, fill=JADE)
    else:
        d.rectangle([0, 0, N, N], fill=JADE)
    return im


def compose(art, rounded, box=None, radius=None):
    """วางภาพกลางแผ่น: box = สัดส่วนกรอบสี่เหลี่ยม, radius = สัดส่วนรัศมีวงกลมปลอดภัย"""
    art = art.crop(solid_bbox(art))
    k = radius * N / reach(art) if radius else min(box * N / art.size[0], box * N / art.size[1])
    art = scaled(art, k)
    im = plate(rounded)
    im.alpha_composite(art, ((N - art.size[0]) // 2, (N - art.size[1]) // 2))
    return im


def white_lines(roof):
    """เส้นแดงของหลังคา → ขาวล้วน, เนื้อครีม → โปร่งใส (ไอคอนแถบแจ้งเตือน Android ระบบลงสีเอง)"""
    src = roof.load()
    m = Image.new('L', roof.size, 0)
    mp = m.load()
    for y in range(roof.size[1]):
        for x in range(roof.size[0]):
            r, g, b, a = src[x, y]
            if a:
                mp[x, y] = a * max(0, min(255, int((r - g) * 2.2))) // 255
    out = Image.new('RGBA', roof.size, (255, 255, 255, 0))
    out.putalpha(m)
    return out


# maskable: Android ตัดเป็นวงกลม/ทรงอื่นได้ — ทุกจุดต้องอยู่ในวงกลม 80% ตรงกลาง (ชิดขอบที่ 80% พอดี)
maskable = compose(WORD, False, radius=0.40)
# iPhone (apple-touch-icon): iOS มนมุมเอง ใช้พื้นเต็ม ภาพใหญ่ได้
apple = compose(WORD, False, box=0.80)
# any: ใช้ตอนไม่มีการตัดขอบ (เดสก์ท็อป) — มุมมนในตัว
anyicon = compose(WORD, True, box=0.80)
# แท็บเบราว์เซอร์ 32 px: หลังคาอย่างเดียว
fav = compose(ROOF, True, box=0.86)

for size, src, name in [(512, maskable, 'icon-512.png'), (192, maskable, 'icon-192.png'),
                        (180, apple, 'icon-180.png'), (512, anyicon, 'icon-512-any.png'),
                        (32, fav, 'icon-32.png')]:
    src.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)

# แถบแจ้งเตือน Android: หลังคาเส้นขาวบนพื้นใส
roof_w = white_lines(ROOF)
roof_w = roof_w.crop(solid_bbox(roof_w))
roof_w = scaled(roof_w, 0.86 * N / max(roof_w.size))
b = Image.new('RGBA', (N, N), (0, 0, 0, 0))
b.alpha_composite(roof_w, ((N - roof_w.size[0]) // 2, (N - roof_w.size[1]) // 2))
b.resize((96, 96), Image.LANCZOS).save(OUT / 'badge-96.png', optimize=True)
print('ok', sorted(p.name for p in OUT.iterdir()))
