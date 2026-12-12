from PIL import Image, ImageDraw, ImageFont, ImageEnhance, ImageChops
import os, shutil, textwrap

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKSPACE = os.path.abspath(os.path.join(ROOT, '..', '..', '..', '..', '..'))
BRAND = os.path.join(WORKSPACE, 'brand')
SITE = os.path.join(WORKSPACE, 'taina-work', 'repos', 'wt', 'site', 'taina-site-v2')

OUT = os.path.join(ROOT, 'output', 'carousels')
W, H = 1080, 1350
M = 72

BLACK = (10, 10, 11)
CHARCOAL = (26, 26, 31)
STONE = (58, 58, 63)
GOLD = (212, 175, 55)
IVORY = (237, 232, 219)
SAND = (201, 185, 154)
RUBY = (226, 44, 52)
CRIMSON = (143, 29, 36)
PAPER = (242, 235, 221)
WINE = (90, 22, 32)
INK = (20, 17, 16)
MUTED = (120, 104, 88)

SERIF = 'C:/Windows/Fonts/cormorant.ttf'
SERIF_B = 'C:/Windows/Fonts/cormorant_bold.ttf'
ITALIC = 'C:/Windows/Fonts/cormorant_italic.ttf'
SANS = 'C:/Windows/Fonts/arial.ttf'
SANS_B = 'C:/Windows/Fonts/arialbd.ttf'

PORTRAIT = os.path.join(SITE, 'public', 'img', 'founder.jpg')
CAT = os.path.join(SITE, 'public', 'img', 'cat-eyes.jpg')
SUNSET = os.path.join(BRAND, 'IMG_9514.jpeg')
NIGHT = os.path.join(BRAND, 'IMG_0497.jpeg')
TEX_DARK = os.path.join(BRAND, 'asset-library', 'TAINA_Asset_Library_V1', '04_TEXTURES', 'dark_stone_texture.jpg')
TEX_CRIMSON = os.path.join(BRAND, 'asset-library', 'TAINA_Asset_Library_V1', '04_TEXTURES', 'crimson_silk_wave.jpg')
TEX_PAPER = os.path.join(BRAND, 'asset-library', 'TAINA_Asset_Library_V1', '04_TEXTURES', 'warm_metal_texture.jpg')
DIAMOND = os.path.join(BRAND, 'asset-library', 'TAINA_Asset_Library_V1', '03_VECTOR_ELEMENTS', 'ruby_diamond_raster.png')


def font(path, size):
    return ImageFont.truetype(path, size)


def cover(path, w=W, h=H):
    image = Image.open(path).convert('RGB')
    scale = max(w / image.width, h / image.height)
    image = image.resize((int(image.width * scale) + 1, int(image.height * scale) + 1), Image.LANCZOS)
    left = (image.width - w) // 2
    top = (image.height - h) // 2
    return image.crop((left, top, left + w, top + h))


def texture(path, base_color, alpha=0.2, brightness=1.0):
    base = Image.new('RGB', (W, H), base_color)
    image = cover(path)
    image = ImageEnhance.Brightness(image).enhance(brightness)
    return Image.blend(base, image, alpha)


def photo_panel(base, path, box, fade_side='left', focus=0.5, brightness=1.0):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    image = Image.open(path).convert('RGB')
    scale = max(w / image.width, h / image.height)
    image = image.resize((int(image.width * scale) + 1, int(image.height * scale) + 1), Image.LANCZOS)
    left = int((image.width - w) * focus)
    top = max(0, (image.height - h) // 2)
    image = image.crop((left, top, left + w, top + h))
    image = ImageEnhance.Color(image).enhance(0.85)
    image = ImageEnhance.Brightness(image).enhance(brightness)
    mask = Image.new('L', (w, h), 255)
    md = ImageDraw.Draw(mask)
    fade = int(w * 0.35)
    if fade_side == 'left':
        for i in range(fade):
            md.line([(i, 0), (i, h)], fill=int(255 * i / fade))
    elif fade_side == 'right':
        for i in range(fade):
            md.line([(w - 1 - i, 0), (w - 1 - i, h)], fill=int(255 * i / fade))
    elif fade_side == 'bottom':
        for i in range(fade):
            md.line([(0, h - 1 - i), (w, h - 1 - i)], fill=int(255 * i / fade))
    base.paste(image, (x0, y0), mask)


def tracked(draw, text, x, y, size, color, spacing=5):
    f = font(SANS_B, size)
    cursor = x
    for ch in text:
        draw.text((cursor, y), ch, font=f, fill=color)
        cursor += draw.textlength(ch, font=f) + spacing


def paragraph(draw, text, x, y, width, size, color, bold=False, italic=False, leading=1.25):
    path = SERIF_B if bold else (ITALIC if italic else SERIF)
    f = font(path, size)
    for para in text.split('\n'):
        for line in textwrap.wrap(para, width=max(8, int(width / (size * 0.47)))) or ['']:
            draw.text((x, y), line, font=f, fill=color)
            y += int(size * leading)
    return y


def headline(draw, text, x, y, width, size, color):
    f = font(SERIF_B, size)
    for line in text.split('\n'):
        draw.text((x, y), line, font=f, fill=color)
        y += int(size * 0.98)
    return y


def footer(draw, page, color, line_color, handle=True):
    draw.line([(M, H - 92), (W - M, H - 92)], fill=line_color, width=1)
    if handle:
        draw.text((M, H - 70), '@RitaRakunova', font=font(SANS, 19), fill=color)
    draw.text((W - M - 62, H - 72), '%02d / 06' % page, font=font(SANS, 18), fill=color)


def header(draw, number, color, muted):
    draw.text((M, 58), 'TAINA STUDIO', font=font(SANS_B, 18), fill=color)
    draw.text((W - M - 38, 48), number, font=font(SERIF, 46), fill=GOLD)
    draw.line([(M, 102), (W - M, 102)], fill=muted, width=1)


def save_set(name, slides, copy_text, notes):
    folder = os.path.join(OUT, name)
    vk = os.path.join(folder, 'vk')
    tg = os.path.join(folder, 'telegram')
    os.makedirs(vk, exist_ok=True)
    os.makedirs(tg, exist_ok=True)
    for index, image in enumerate(slides, 1):
        filename = 'slide-%02d.png' % index
        image.save(os.path.join(vk, filename), 'PNG', optimize=True)
        shutil.copyfile(os.path.join(vk, filename), os.path.join(tg, filename))
    with open(os.path.join(folder, 'copy.md'), 'w', encoding='utf-8') as handle:
        handle.write(copy_text)
    with open(os.path.join(folder, 'design-notes.md'), 'w', encoding='utf-8') as handle:
        handle.write(notes)
    preview = Image.new('RGB', (3 * 340 + 4 * 24, 2 * 425 + 3 * 24), (12, 12, 13))
    for index, image in enumerate(slides):
        thumb = image.resize((340, 425), Image.LANCZOS)
        x = 24 + (index % 3) * (340 + 24)
        y = 24 + (index // 3) * (425 + 24)
        preview.paste(thumb, (x, y))
    preview.save(os.path.join(folder, 'preview.png'), 'PNG', optimize=True)
    print('saved', folder)


# ---------- A. DARK TAINA ----------
def dark_series():
    slides = []

    base = texture(TEX_DARK, BLACK, 0.35, 0.45)
    photo_panel(base, PORTRAIT, (560, 0, W, H), 'left', 0.5, 0.9)
    draw = ImageDraw.Draw(base)
    header(draw, '01', IVORY, STONE)
    tracked(draw, 'ХАОС И ПРОЦЕСС', M, 190, 14, GOLD, 5)
    headline(draw, 'Хаос — это\nне характер.', M, 240, 500, 84, IVORY)
    draw.line([(M, 500), (M + 140, 500)], fill=GOLD, width=3)
    headline(draw, 'Это отсутствие\nпроцесса.', M, 540, 500, 84, GOLD)
    paragraph(draw, 'Одна и та же задача возвращается каждый день —\nпотому что у неё нет владельца и маршрута.', M, 780, 460, 25, SAND, italic=True)
    footer(draw, 1, SAND, STONE)
    slides.append(base)

    base = Image.new('RGB', (W, H), BLACK)
    draw = ImageDraw.Draw(base)
    header(draw, '02', IVORY, STONE)
    tracked(draw, 'КОНТЕКСТ', M, 180, 14, GOLD, 5)
    headline(draw, 'Три признака,\nчто процесс\nпотерялся', M, 230, 700, 76, IVORY)
    rows = [
        ('01', 'Вопросы приходят в три места', 'и нигде нет полной картины'),
        ('02', 'Ответ зависит от человека', 'а не от согласованного источника'),
        ('03', 'Версии расходятся', 'и никто не знает, какая главная'),
    ]
    y = 650
    for num, title, sub in rows:
        draw.line([(M, y), (W - M, y)], fill=STONE, width=1)
        draw.text((M, y + 24), num, font=font(SERIF, 38), fill=GOLD)
        draw.text((M + 80, y + 20), title, font=font(SERIF_B, 32), fill=IVORY)
        draw.text((M + 80, y + 66), sub, font=font(ITALIC, 24), fill=SAND)
        y += 150
    footer(draw, 2, SAND, STONE)
    slides.append(base)

    base = texture(TEX_CRIMSON, CRIMSON, 0.25, 0.35)
    draw = ImageDraw.Draw(base)
    header(draw, '03', IVORY, (120, 80, 80))
    ruby = Image.open(DIAMOND).convert('RGBA').resize((54, 54), Image.LANCZOS)
    base.paste(ruby, (M, 220), ruby)
    paragraph(draw, '«Если ответ зависит\nот того, кто его помнит,\nэто не система»', M, 320, 820, 68, IVORY, bold=True, leading=1.08)
    draw.line([(M, 720), (M + 220, 720)], fill=GOLD, width=2)
    paragraph(draw, 'Система отвечает одинаково — независимо от того,\nкто сегодня на смене.', M, 760, 760, 27, (235, 215, 205), italic=True)
    footer(draw, 3, (235, 215, 205), (120, 80, 80))
    slides.append(base)

    base = Image.new('RGB', (W, H), BLACK)
    photo_panel(base, CAT, (520, 0, W, H), 'left', 0.5, 0.85)
    draw = ImageDraw.Draw(base)
    header(draw, '04', IVORY, STONE)
    tracked(draw, 'ВЗГЛЯД СО СТОРОНЫ', M, 200, 14, GOLD, 5)
    headline(draw, 'Кот видит\nвсё.', M, 250, 460, 82, IVORY)
    paragraph(draw, 'Но за процесс\nотвечает человек.\n\nКот — только напоминание,\nчто наблюдать полезно.', M, 620, 430, 26, SAND, italic=True)
    footer(draw, 4, SAND, STONE)
    slides.append(base)

    base = Image.new('RGB', (W, H), CHARCOAL)
    draw = ImageDraw.Draw(base)
    header(draw, '05', IVORY, STONE)
    tracked(draw, 'СТРУКТУРА', M, 180, 14, GOLD, 5)
    headline(draw, 'Как выглядит\nпорядок', M, 230, 700, 74, IVORY)
    steps = [
        ('01', 'Карта', 'как задача приходит и где ждёт'),
        ('02', 'Владелец', 'кто отвечает за результат'),
        ('03', 'Источник', 'где лежит согласованная версия'),
        ('04', 'Проверка', 'как понять, что стало проще'),
    ]
    y = 600
    for num, title, sub in steps:
        draw.text((M, y), num, font=font(SERIF, 36), fill=GOLD)
        draw.text((M + 80, y - 4), title, font=font(SERIF_B, 34), fill=IVORY)
        draw.text((M + 80, y + 42), sub, font=font(ITALIC, 24), fill=SAND)
        y += 150
    footer(draw, 5, SAND, STONE)
    slides.append(base)

    base = Image.new('RGB', (W, H), BLACK)
    draw = ImageDraw.Draw(base)
    draw.rectangle([54, 54, W - 54, H - 54], outline=GOLD, width=1)
    header(draw, '06', IVORY, STONE)
    tracked(draw, 'НАЧАЛО', M, 210, 14, GOLD, 5)
    headline(draw, 'Начните\nс одного\nпроцесса', M, 260, 780, 88, IVORY)
    paragraph(draw, '60 минут. Карта процесса, узкие места\nи до трёх рекомендаций.\n\nБез внедрения и обязательств.', M, 720, 720, 30, SAND)
    draw.line([(M, 1010), (M + 260, 1010)], fill=GOLD, width=2)
    draw.text((M, 1048), '@RitaRakunova', font=font(SERIF_B, 34), fill=GOLD)
    footer(draw, 6, SAND, STONE, handle=False)
    slides.append(base)

    copy_text = """# Хаос — это не характер. Это отсутствие процесса

Одна и та же задача возвращается каждый день, потому что у неё нет владельца и маршрута.

Три признака: вопросы приходят в три места; ответ зависит от человека; версии расходятся.

Если ответ зависит от того, кто его помнит, — это не система.

Начните с одного процесса: 60 минут, карта, узкие места и до трёх рекомендаций.

#taina_разбор
"""
    notes = """# Образец A — DARK TAINA

Направление: тёмная ветка бренда, 80% чёрного, золото точечно, красный как событие.
Шрифты: Cormorant Garamond (заголовки), Arial/Inter-подобный для служебных подписей.
Сетка: поля 72 px, номер слайда, линия-разделитель.
Композиции: обложка с портретом, список, цитата на кримсоне, кот как визуальная пауза, структура, финал в рамке.
Слайды 1080×1350.
"""
    save_set('2026-12-13-dark-chaos', slides, copy_text, notes)


# ---------- B. CREAM EDITORIAL ----------
def cream_series():
    slides = []

    base = texture(TEX_PAPER, PAPER, 0.14, 1.1)
    photo_panel(base, SUNSET, (0, 0, 520, H), 'right', 0.55, 1.0)
    draw = ImageDraw.Draw(base)
    header(draw, '01', WINE, (200, 186, 160))
    tracked(draw, 'РЕДАКЦИОННАЯ КОЛОНКА', 560, 190, 13, GOLD, 4)
    headline(draw, 'Порядок\nначинается\nне с инструмента', 560, 240, 450, 64, INK)
    draw.line([(560, 560), (760, 560)], fill=GOLD, width=2)
    paragraph(draw, 'А с вопроса: где именно\nтеряется время?', 560, 600, 430, 30, MUTED, italic=True)
    footer(draw, 1, MUTED, (200, 186, 160))
    slides.append(base)

    base = texture(TEX_PAPER, PAPER, 0.14, 1.1)
    draw = ImageDraw.Draw(base)
    header(draw, '02', WINE, (200, 186, 160))
    tracked(draw, 'КОНТЕКСТ', M, 180, 13, GOLD, 4)
    headline(draw, 'Знание есть.\nДоступного\nзнания — нет', M, 230, 620, 72, INK)
    paragraph(draw, 'Инструкции лежат в трёх папках, ответ — в голове\nу одного человека, а версия документа — в переписке.\n\nЭто не про технологии. Это про то, что знание\nне собрано в одно место.', M, 560, 620, 28, MUTED, leading=1.35)
    draw.line([(M, 900), (W - M, 900)], fill=(200, 186, 160), width=1)
    paragraph(draw, 'Когда появляется карта источников,\nстановится видно, чего не хватает.', M, 940, 760, 30, WINE, italic=True)
    footer(draw, 2, MUTED, (200, 186, 160))
    slides.append(base)

    base = texture(TEX_PAPER, PAPER, 0.14, 1.1)
    draw = ImageDraw.Draw(base)
    header(draw, '03', WINE, (200, 186, 160))
    draw.line([(M, 300), (W - M, 300)], fill=GOLD, width=2)
    paragraph(draw, '«Сначала карта.\nПотом инструмент.\nИначе автоматизация\nускоряет хаос»', M, 360, 860, 54, INK, bold=True, leading=1.15)
    draw.line([(M, 820), (W - M, 820)], fill=GOLD, width=2)
    paragraph(draw, 'Правило, которое экономит бюджет\nи время команды.', M, 870, 700, 28, MUTED, italic=True)
    footer(draw, 3, MUTED, (200, 186, 160))
    slides.append(base)

    base = cover(NIGHT)
    base = ImageEnhance.Brightness(base).enhance(0.62)
    draw = ImageDraw.Draw(base)
    draw.rectangle([0, H - 430, W, H], fill=PAPER)
    header(draw, '04', IVORY, (120, 110, 100))
    tracked(draw, 'ВЗГЛЯД', M, 180, 13, GOLD, 4)
    headline(draw, 'Город не\nостанавливается', M, 230, 700, 64, IVORY)
    paragraph(draw, 'И процессы тоже. Вопрос лишь в том,\nкто ими управляет.', M, H - 380, 760, 28, INK)
    footer(draw, 4, MUTED, (200, 186, 160))
    slides.append(base)

    base = texture(TEX_PAPER, PAPER, 0.14, 1.1)
    draw = ImageDraw.Draw(base)
    header(draw, '05', WINE, (200, 186, 160))
    tracked(draw, 'СТРУКТУРА', M, 180, 13, GOLD, 4)
    headline(draw, 'Четыре слоя\nкарты знаний', M, 230, 700, 70, INK)
    layers = [
        ('01', 'Источники', 'документы, регламенты, письма'),
        ('02', 'Связи', 'что на что ссылается и что устарело'),
        ('03', 'Владельцы', 'кто отвечает за актуальность'),
        ('04', 'Пробелы', 'чего не хватает для ответа'),
    ]
    y = 600
    for num, title, sub in layers:
        draw.text((M, y), num, font=font(SERIF, 34), fill=WINE)
        draw.text((M + 76, y - 2), title, font=font(SERIF_B, 34), fill=INK)
        draw.text((M + 76, y + 42), sub, font=font(ITALIC, 24), fill=MUTED)
        y += 140
    draw.line([(M, y), (W - M, y)], fill=(200, 186, 160), width=1)
    footer(draw, 5, MUTED, (200, 186, 160))
    slides.append(base)

    base = texture(TEX_PAPER, PAPER, 0.14, 1.1)
    panel_x = 640
    panel = Image.new('RGB', (W - panel_x, H), WINE)
    tex = cover(TEX_CRIMSON, W - panel_x, H)
    panel = Image.blend(panel, tex, 0.28)
    base.paste(panel, (panel_x, 0))
    draw = ImageDraw.Draw(base)
    draw.line([(panel_x, 0), (panel_x, H)], fill=GOLD, width=1)
    header(draw, '06', WINE, (200, 186, 160))
    tracked(draw, 'НАЧАЛО', M, 220, 13, GOLD, 4)
    headline(draw, 'Начните\nс одного\nпроцесса', M, 270, 500, 72, INK)
    paragraph(draw, 'Напишите «разбор».\n60 минут, карта процесса\nи до трёх рекомендаций.', M, 760, 480, 28, MUTED, leading=1.35)
    draw.line([(M, H - 240), (M + 220, H - 240)], fill=GOLD, width=2)
    draw.text((M, H - 205), '@RitaRakunova', font=font(SERIF_B, 32), fill=WINE)
    footer(draw, 6, MUTED, (200, 186, 160), handle=False)
    slides.append(base)

    copy_text = """# Порядок начинается не с инструмента

Знание в компании есть. Доступного знания — нет: инструкции в трёх папках, ответ — в голове у одного человека, версия документа — в переписке.

Сначала карта источников и связей. Потом инструмент. Иначе автоматизация ускоряет хаос.

Четыре слоя: источники, связи, владельцы, пробелы.

Начните с одного процесса — напишите «разбор».

#taina_разбор
"""
    notes = """# Образец B — CREAM EDITORIAL

Направление: кремовая бумага, вино, золото, антиква, журнальная вёрстка.
Шрифты: Cormorant Garamond для заголовков и цитат, служебные подписи — гротеск.
Сетка: поля 72 px, тонкие золотые линии, крупные поля.
Композиции: фото-разворот, текст с колонкой, цитата, полнокадровое фото с плашкой, список слоёв, финал с винной панелью.
Слайды 1080×1350.
"""
    save_set('2026-12-13-cream-order', slides, copy_text, notes)


if __name__ == '__main__':
    dark_series()
    cream_series()
    print('done')
