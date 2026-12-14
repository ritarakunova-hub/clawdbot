import os, sys, textwrap
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render_demo import (
    W, H, M, BLACK, GOLD, IVORY, SAND, CRIMSON, PAPER, WINE, INK, MUTED, STONE,
    SERIF, SERIF_B, ITALIC, SANS, SANS_B, PORTRAIT, CAT, TEX_DARK, TEX_PAPER, TEX_CRIMSON,
    DIAMOND, font, texture, tracked, paragraph, headline,
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.abspath(os.path.join(ROOT, '..', '..', '..', '..', '..', 'brand', 'asset-library', 'TAINA_Asset_Library_V1'))
OUT = os.path.join(ROOT, 'output', '2027-01-journal-prototype')
os.makedirs(OUT, exist_ok=True)


def paste_rgba(base, path, box, size=None):
    image = Image.open(path).convert('RGBA')
    if size:
        image = image.resize(size, Image.LANCZOS)
    base.paste(image, box, image)


def rounded_mask(size, radius):
    mask = Image.new('L', size, 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle([0, 0, size[0], size[1]], radius=radius, fill=255)
    return mask


def cover():
    base = texture(TEX_DARK, BLACK, 0.4, 0.4)
    draw = ImageDraw.Draw(base)

    draw.rectangle([42, 42, W - 42, H - 42], outline=GOLD, width=1)
    draw.rectangle([52, 52, W - 52, H - 52], outline=(110, 92, 46), width=1)

    paste_rgba(base, os.path.join(ASSETS, '03_VECTOR_ELEMENTS', 'gold_corner_raster.png'), (18, 18), (220, 220))
    corner = Image.open(os.path.join(ASSETS, '03_VECTOR_ELEMENTS', 'gold_corner_raster.png')).convert('RGBA')
    corner = corner.transpose(Image.FLIP_LEFT_RIGHT).transpose(Image.FLIP_TOP_BOTTOM).resize((220, 220), Image.LANCZOS)
    base.paste(corner, (W - 238, H - 238), corner)

    title = 'TAINA JOURNAL'
    tw = sum(draw.textlength(ch, font=font(SANS_B, 16)) + 7 for ch in title)
    tracked(draw, title, (W - tw) / 2, 92, 16, IVORY, 7)
    label = 'ВЫПУСК 01  ·  ЯНВАРЬ 2027'
    width = sum(draw.textlength(ch, font=font(SANS_B, 14)) + 4 for ch in label)
    tracked(draw, label, (W - width) / 2, 130, 14, GOLD, 4)

    # Портрет в арочной рамке.
    portrait = Image.open(PORTRAIT).convert('RGB')
    pw, ph = 470, 600
    scale = max(pw / portrait.width, ph / portrait.height)
    portrait = portrait.resize((int(portrait.width * scale) + 1, int(portrait.height * scale) + 1), Image.LANCZOS)
    left = (portrait.width - pw) // 2
    portrait = portrait.crop((left, 0, left + pw, ph))
    portrait = ImageEnhance.Color(portrait).enhance(0.7)
    portrait = ImageEnhance.Brightness(portrait).enhance(0.88)
    mask = Image.new('L', (pw, ph), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([0, 0, pw, ph], radius=235, fill=255)
    base.paste(portrait, (W // 2 - pw // 2, 220), mask)
    draw = ImageDraw.Draw(base)
    draw.rounded_rectangle([W // 2 - pw // 2 - 10, 210, W // 2 + pw // 2 + 10, 830], radius=245, outline=GOLD, width=2)

    # Ромб-акцент.
    paste_rgba(base, DIAMOND, (W // 2 - 24, 835), (48, 48))

    title_font = font(SERIF_B, 104)
    for i, line in enumerate(['ЧЕЛОВЕК', 'И СМЫСЛ']):
        width = draw.textlength(line, font=title_font)
        draw.text(((W - width) / 2, 905 + i * 96), line, font=title_font, fill=IVORY)

    draw.line([(W // 2 - 120, 1130), (W // 2 + 120, 1130)], fill=GOLD, width=2)
    tagline = 'INTELLIGENCE MEETS IMAGINATION'
    tw = sum(draw.textlength(ch, font=font(SANS_B, 15)) + 5 for ch in tagline)
    tracked(draw, tagline, (W - tw) / 2, 1152, 15, SAND, 5)
    draw.text((84, H - 96), '@RitaRakunova', font=font(SANS, 18), fill=SAND)
    draw.text((W - 150, H - 100), '01', font=font(SERIF, 44), fill=GOLD)
    base.save(os.path.join(OUT, 'journal-cover-dark.png'), 'PNG', optimize=True)


def spread():
    width, height = 1440, 1920
    base = Image.new('RGB', (width, height), PAPER)
    tex = Image.open(TEX_PAPER).convert('RGB')
    scale = max(width / tex.width, height / tex.height)
    tex = tex.resize((int(tex.width * scale) + 1, int(tex.height * scale) + 1), Image.LANCZOS)
    left = (tex.width - width) // 2
    top = (tex.height - height) // 2
    tex = tex.crop((left, top, left + width, top + height))
    base = Image.blend(base, ImageEnhance.Brightness(tex).enhance(1.1), 0.14)
    draw = ImageDraw.Draw(base)

    margin = 120
    draw.text((margin, 84), 'TAINA JOURNAL', font=font(SANS_B, 18), fill=WINE)
    draw.text((margin + 250, 84), 'ВЫПУСК 01  ·  ЯНВАРЬ 2027', font=font(SANS, 16), fill=MUTED)
    draw.text((width - margin - 40, 84), '12', font=font(SERIF, 32), fill=WINE)
    draw.line([(margin, 130), (width - margin, 130)], fill=GOLD, width=2)

    draw.text((margin, 190), 'Красота как способ видеть', font=font(SERIF_B, 76), fill=INK)
    draw.text((margin, 292), 'Размышление о внимании, вкусе и человеческой стороне технологий', font=font(ITALIC, 32), fill=MUTED)

    body = (
        'Красота — это не украшение и не приятная случайность. Это способность распознавать '
        'ценное. Мы замечаем её раньше, чем умеем объяснить: в свете на стене, в паузе между '
        'словами, в точности жеста.\n\n'
        'Технологии научились собирать изображения быстрее, чем мы успеваем почувствовать. '
        'Поэтому вопрос не в том, как сделать красивее, а в том, как не потерять способность '
        'видеть. Внимание — это ресурс, который нельзя автоматизировать до конца.\n\n'
        'Красота требует времени. Она появляется там, где кто-то остановился и посмотрел '
        'дважды. В этом смысле творчество — не производство объектов, а тренировка взгляда.\n\n'
        'Когда мы строим систему, мы тоже учимся видеть: где процесс лишний, где смысл '
        'потерялся, где нужна пауза. Порядок и красота — не противоположности. Это два '
        'способа одного внимания.\n\n'
        'Можно ли научиться чувствовать заново? Наверное, да — если начать замечать, '
        'что уже происходит вокруг. Остальное приложится.'
    )

    col_w = 540
    gap = 80
    col_gap = 80
    start_y = 420
    font_path = SERIF
    size = 30

    # Простая вёрстка в две колонки.
    blocks = [textwrap.wrap(para, width=34) for para in body.split('\n\n')]
    total_lines = sum(len(block) for block in blocks)
    target = total_lines // 2
    chunks = [[], []]
    running = 0
    for block in blocks:
        index = 0 if running < target else 1
        chunks[index].extend(block + [''])
        running += len(block)
    chunks[0] = chunks[0][:-1]
    chunks[1] = chunks[1][:-1]

    col_x = [margin, margin + col_w + gap]
    line_h = int(size * 1.45)
    for index, chunk in enumerate(chunks):
        y = start_y
        for line in chunk:
            if line == '':
                y += int(line_h * 0.7)
                continue
            draw.text((col_x[index], y), line, font=font(font_path, size), fill=INK)
            y += line_h

    # Тонкая иллюстрация-полоса внизу.
    draw.line([(width // 2 - 160, 1200), (width // 2 + 160, 1200)], fill=GOLD, width=2)
    quote = 'Красота требует времени.'
    qw = draw.textlength(quote, font=font(ITALIC, 52))
    draw.text(((width - qw) / 2, 1240), quote, font=font(ITALIC, 52), fill=WINE)
    draw.line([(width // 2 - 160, 1330), (width // 2 + 160, 1330)], fill=GOLD, width=2)
    draw.line([(margin, height - 190), (width - margin, height - 190)], fill=GOLD, width=2)
    draw.text((margin, height - 160), '@RitaRakunova', font=font(SANS, 18), fill=MUTED)
    draw.text((width - margin - 180, height - 160), 'TAINA · 2027', font=font(SANS, 18), fill=MUTED)
    # Красный ромб внизу.
    paste_rgba(base, DIAMOND, (width // 2 - 20, height - 175), (40, 40))
    base.save(os.path.join(OUT, 'journal-spread-cream.png'), 'PNG', optimize=True)


cover()
spread()
print('journal prototype rendered', OUT)
