import os, sys
from PIL import Image, ImageDraw, ImageEnhance
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render_demo import (
    W, H, M, BLACK, GOLD, IVORY, SAND, CRIMSON, PAPER, WINE, INK, MUTED, STONE,
    SERIF, SERIF_B, ITALIC, SANS, SANS_B, CAT, NIGHT, TEX_CRIMSON, TEX_PAPER,
    font, texture, cover, header, footer, headline, paragraph, tracked,
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'output', '2026-12-14-ai-system', 'composition-library')
os.makedirs(OUT, exist_ok=True)


def save(image, name):
    image.save(os.path.join(OUT, name), 'PNG', optimize=True)
    print('saved', name)


# A. Крупный визуальный объект — Dark
base = cover(CAT)
base = ImageEnhance.Brightness(base).enhance(0.55)
d = ImageDraw.Draw(base)
d.rectangle([0, 0, W, 140], fill=(0, 0, 0))
d.text((M, 56), 'TAINA STUDIO', font=font(SANS_B, 18), fill=IVORY)
d.text((W - M - 40, 48), 'A', font=font(SERIF, 46), fill=GOLD)
d.rectangle([0, H - 300, W, H], fill=(0, 0, 0))
paragraph(d, 'Кот видит всё.\nСистема — нет.', M, H - 270, 800, 52, IVORY, bold=True, leading=1.1)
d.line([(M, H - 120), (M + 180, H - 120)], fill=GOLD, width=2)
footer(d, 1, SAND, STONE, handle=False)
save(base, '01-large-object-dark.png')

# B. Сравнение — Dark
base = Image.new('RGB', (W, H), BLACK)
d = ImageDraw.Draw(base)
header(d, 'B', IVORY, STONE)
tracked(d, 'СРАВНЕНИЕ', M, 180, 13, GOLD, 4)
headline(d, 'Инструмент\nили система', M, 230, 780, 76, IVORY)
d.line([(M, 520), (W - M, 520)], fill=STONE, width=1)
rows = [
    ('Где ответ', 'в голове', 'в источнике'),
    ('Кто отвечает', 'случайный', 'владелец'),
    ('Что с AI', 'ускоряет хаос', 'ускоряет работу'),
]
y = 560
d.text((M, 520), 'ИНСТРУМЕНТ', font=font(SANS, 17), fill=(120, 110, 100))
d.text((M + 400, 520), 'СИСТЕМА', font=font(SANS, 17), fill=GOLD)
for label, left, right in rows:
    d.text((M, y), label, font=font(SANS, 19), fill=SAND)
    d.text((M, y + 40), left, font=font(SERIF, 30), fill=(150, 140, 130))
    d.text((M + 400, y + 40), right, font=font(SERIF_B, 30), fill=IVORY)
    d.line([(M, y + 100), (W - M, y + 100)], fill=STONE, width=1)
    y += 150
paragraph(d, 'Разница не в модели.\nВ том, что вокруг неё.', M, 1020, 760, 30, GOLD, italic=True)
footer(d, 2, SAND, STONE, handle=False)
save(base, '02-comparison-dark.png')

# C. Крупный объект — Cream
base = cover(NIGHT)
base = ImageEnhance.Brightness(base).enhance(0.5)
d = ImageDraw.Draw(base)
d.rectangle([0, H - 380, W, H], fill=PAPER)
d.text((M, 58), 'TAINA STUDIO', font=font(SANS_B, 18), fill=IVORY)
d.text((W - M - 40, 48), 'C', font=font(SERIF, 46), fill=GOLD)
headline(d, 'Город\nне спит', M, 220, 700, 64, IVORY)
paragraph(d, 'И информация тоже.\nВопрос — кто ею управляет.', M, H - 330, 760, 27, INK)
footer(d, 3, MUTED, (200, 186, 160), handle=False)
save(base, '03-large-object-cream.png')

# D. Сравнение — Cream
base = texture(TEX_PAPER, PAPER, 0.14, 1.1)
d = ImageDraw.Draw(base)
header(d, 'D', WINE, (200, 186, 160))
tracked(d, 'СРАВНЕНИЕ', M, 180, 13, GOLD, 4)
headline(d, 'Ещё программа\nили система', M, 230, 780, 70, INK)
d.line([(M, 500), (W - M, 500)], fill=(200, 186, 160), width=1)
rows = [
    ('Где ответ', 'в голове', 'в источнике'),
    ('Кто отвечает', 'случайный', 'владелец'),
    ('Что с AI', 'ускоряет хаос', 'ускоряет работу'),
]
y = 540
d.text((M, 500), 'ИНСТРУМЕНТ', font=font(SANS, 17), fill=(120, 110, 100))
d.text((M + 400, 500), 'СИСТЕМА', font=font(SANS, 17), fill=GOLD)
for label, left, right in rows:
    d.text((M, y), label, font=font(SANS, 19), fill=MUTED)
    d.text((M, y + 38), left, font=font(SERIF, 30), fill=(150, 140, 130))
    d.text((M + 400, y + 38), right, font=font(SERIF_B, 30), fill=INK)
    d.line([(M, y + 96), (W - M, y + 96)], fill=(200, 186, 160), width=1)
    y += 145
paragraph(d, 'Разница не в модели.\nВ том, что вокруг неё.', M, 1010, 760, 29, WINE, italic=True)
footer(d, 4, MUTED, (200, 186, 160), handle=False)
save(base, '04-comparison-cream.png')
print('composition library done')
