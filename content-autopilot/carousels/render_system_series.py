import os, shutil, sys
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render_demo import (
    W, H, M, BLACK, CHARCOAL, STONE, GOLD, IVORY, SAND, RUBY, CRIMSON, PAPER, WINE, INK, MUTED,
    SERIF, SERIF_B, ITALIC, SANS, SANS_B, PORTRAIT, CAT, SUNSET, NIGHT, TEX_DARK, TEX_CRIMSON, TEX_PAPER,
    DIAMOND, font, texture, photo_panel, tracked, paragraph, headline, header, footer,
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'output', '2026-12-14-ai-system')


def save(slides, subdir):
    target = os.path.join(OUT, 'instagram', 'carousel', subdir)
    os.makedirs(target, exist_ok=True)
    for i, image in enumerate(slides, 1):
        image.save(os.path.join(target, 'slide-%02d.png' % i), 'PNG', optimize=True)
    return target


# ---------------- DARK ----------------
def dark():
    slides = []

    base = texture(TEX_DARK, BLACK, 0.35, 0.45)
    photo_panel(base, PORTRAIT, (560, 0, W, H), 'left', 0.5, 0.9)
    d = ImageDraw.Draw(base)
    header(d, '01', IVORY, STONE)
    tracked(d, 'СИСТЕМА, А НЕ ИНСТРУМЕНТ', M, 190, 13, GOLD, 4)
    headline(d, 'Ещё одна\nAI-программа\nне нужна', M, 240, 500, 78, IVORY)
    d.line([(M, 540), (M + 140, 540)], fill=GOLD, width=3)
    paragraph(d, 'Нужна система,\nв которой информация\nне теряется.', M, 580, 460, 27, GOLD, italic=True)
    footer(d, 1, SAND, STONE)
    slides.append(base)

    base = Image.new('RGB', (W, H), BLACK)
    d = ImageDraw.Draw(base)
    header(d, '02', IVORY, STONE)
    tracked(d, 'ПРОБЛЕМА', M, 180, 13, GOLD, 4)
    headline(d, 'Софт есть.\nОтвета нет.', M, 230, 760, 82, IVORY)
    rows = [
        ('01', 'Документы в трёх местах', 'и ни одна версия не главная'),
        ('02', 'Ответ зависит от человека', 'а не от системы'),
        ('03', 'AI подключили', 'но он не знает ваших правил'),
    ]
    y = 600
    for num, title, sub in rows:
        d.line([(M, y), (W - M, y)], fill=STONE, width=1)
        d.text((M, y + 24), num, font=font(SERIF, 36), fill=GOLD)
        d.text((M + 78, y + 20), title, font=font(SERIF_B, 32), fill=IVORY)
        d.text((M + 78, y + 64), sub, font=font(ITALIC, 23), fill=SAND)
        y += 150
    footer(d, 2, SAND, STONE)
    slides.append(base)

    base = texture(TEX_CRIMSON, CRIMSON, 0.25, 0.35)
    d = ImageDraw.Draw(base)
    header(d, '03', IVORY, (120, 80, 80))
    paragraph(d, '«AI ускоряет то,\nчто уже описано.\nХаос он тоже\nускоряет»', M, 300, 840, 62, IVORY, bold=True, leading=1.1)
    d.line([(M, 780), (M + 220, 780)], fill=GOLD, width=2)
    paragraph(d, 'Поэтому сначала карта,\nпотом инструмент.', M, 820, 720, 28, (235, 215, 205), italic=True)
    footer(d, 3, (235, 215, 205), (120, 80, 80))
    slides.append(base)

    base = Image.new('RGB', (W, H), CHARCOAL)
    d = ImageDraw.Draw(base)
    header(d, '04', IVORY, STONE)
    tracked(d, 'СИСТЕМА', M, 180, 13, GOLD, 4)
    headline(d, 'Пять слоёв,\nкоторые держат\nинформацию', M, 230, 760, 72, IVORY)
    steps = [
        ('01', 'Источники', 'что считается правдой'),
        ('02', 'Связи', 'что на что ссылается'),
        ('03', 'Владельцы', 'кто отвечает за актуальность'),
        ('04', 'Правила', 'как обновлять и проверять'),
        ('05', 'Вход', 'один вопрос вместо десяти'),
    ]
    y = 560
    for num, title, sub in steps:
        d.text((M, y), num, font=font(SERIF, 32), fill=GOLD)
        d.text((M + 74, y - 4), title, font=font(SERIF_B, 30), fill=IVORY)
        d.text((M + 74, y + 38), sub, font=font(ITALIC, 22), fill=SAND)
        y += 125
    footer(d, 4, SAND, STONE)
    slides.append(base)

    base = Image.new('RGB', (W, H), BLACK)
    d = ImageDraw.Draw(base)
    header(d, '05', IVORY, STONE)
    tracked(d, 'ЧЕСТНО', M, 190, 13, GOLD, 4)
    headline(d, 'Чего система\nне делает', M, 240, 760, 80, IVORY)
    lines = [
        'Не заменяет решение человека.',
        'Не чинит процесс, которого нет.',
        'Не отвечает, если данных нет.',
    ]
    y = 620
    for line in lines:
        d.line([(M, y), (W - M, y)], fill=STONE, width=1)
        paragraph(d, line, M, y + 28, 820, 30, IVORY)
        y += 150
    d.line([(M, y), (W - M, y)], fill=STONE, width=1)
    paragraph(d, 'Она возвращает ясность.\nРешение остаётся за вами.', M, y + 40, 760, 34, GOLD, italic=True)
    footer(d, 5, SAND, STONE)
    slides.append(base)

    base = Image.new('RGB', (W, H), BLACK)
    d = ImageDraw.Draw(base)
    d.rectangle([54, 54, W - 54, H - 54], outline=GOLD, width=1)
    header(d, '06', IVORY, STONE)
    tracked(d, 'НАЧАЛО', M, 210, 13, GOLD, 4)
    headline(d, 'Начните\nс карты', M, 260, 720, 92, IVORY)
    paragraph(d, 'Один процесс. 60 минут.\nКарта, узкие места, до трёх рекомендаций.\n\nБез внедрения и обязательств.', M, 700, 720, 29, SAND)
    d.line([(M, 1010), (M + 260, 1010)], fill=GOLD, width=2)
    d.text((M, 1048), '@RitaRakunova', font=font(SERIF_B, 34), fill=GOLD)
    footer(d, 6, SAND, STONE, handle=False)
    slides.append(base)
    return slides


# ---------------- CREAM ----------------
def cream():
    slides = []

    base = texture(TEX_PAPER, PAPER, 0.14, 1.1)
    photo_panel(base, SUNSET, (0, 0, 500, H), 'right', 0.55, 1.0)
    d = ImageDraw.Draw(base)
    header(d, '01', WINE, (200, 186, 160))
    tracked(d, 'РЕДАКЦИОННАЯ КОЛОНКА', 540, 190, 12, GOLD, 4)
    headline(d, 'Не программа.\nСистема.', 540, 240, 470, 72, INK)
    d.line([(540, 470), (740, 470)], fill=GOLD, width=2)
    paragraph(d, 'Информация не должна\nзависеть от памяти\nодного человека.', 540, 510, 450, 28, MUTED, italic=True)
    footer(d, 1, MUTED, (200, 186, 160))
    slides.append(base)

    base = texture(TEX_PAPER, PAPER, 0.14, 1.1)
    d = ImageDraw.Draw(base)
    header(d, '02', WINE, (200, 186, 160))
    tracked(d, 'КОНТЕКСТ', M, 180, 12, GOLD, 4)
    headline(d, 'Информация есть.\nРаботать с ней —\nнет', M, 230, 640, 68, INK)
    paragraph(d, 'Ответ лежит в переписке, версия документа — в папке,\nа правило — в голове. Каждый новый человек\nначинает заново.\n\nAI не решает эту задачу, если под ним нет системы.', M, 540, 640, 27, MUTED, leading=1.35)
    d.line([(M, 900), (W - M, 900)], fill=(200, 186, 160), width=1)
    paragraph(d, 'Сначала описать, где живёт знание.\nПотом выбирать инструмент.', M, 940, 760, 28, WINE, italic=True)
    footer(d, 2, MUTED, (200, 186, 160))
    slides.append(base)

    base = texture(TEX_PAPER, PAPER, 0.14, 1.1)
    d = ImageDraw.Draw(base)
    header(d, '03', WINE, (200, 186, 160))
    d.line([(M, 300), (W - M, 300)], fill=GOLD, width=2)
    paragraph(d, '«Сначала карта.\nПотом инструмент.\nИначе автоматизация\nускоряет хаос»', M, 360, 860, 52, INK, bold=True, leading=1.15)
    d.line([(M, 800), (W - M, 800)], fill=GOLD, width=2)
    paragraph(d, 'Правило, которое экономит бюджет\nи время команды.', M, 850, 700, 27, MUTED, italic=True)
    footer(d, 3, MUTED, (200, 186, 160))
    slides.append(base)

    base = Image.open(NIGHT).convert('RGB')
    scale = max(W / base.width, H / base.height)
    base = base.resize((int(base.width * scale) + 1, int(base.height * scale) + 1), Image.LANCZOS)
    left = (base.width - W) // 2
    top = (base.height - H) // 2
    base = base.crop((left, top, left + W, top + H))
    from PIL import ImageEnhance
    base = ImageEnhance.Brightness(base).enhance(0.58)
    d = ImageDraw.Draw(base)
    d.rectangle([0, H - 420, W, H], fill=PAPER)
    header(d, '04', IVORY, (120, 110, 100))
    tracked(d, 'ВЗГЛЯД', M, 180, 12, GOLD, 4)
    headline(d, 'Город не\nостанавливается', M, 230, 700, 62, IVORY)
    paragraph(d, 'И информация тоже. Вопрос лишь в том,\nкто ею управляет.', M, H - 370, 760, 27, INK)
    footer(d, 4, MUTED, (200, 186, 160))
    slides.append(base)

    base = texture(TEX_PAPER, PAPER, 0.14, 1.1)
    d = ImageDraw.Draw(base)
    header(d, '05', WINE, (200, 186, 160))
    tracked(d, 'ПРОВЕРКА', M, 180, 12, GOLD, 4)
    headline(d, 'Пять вопросов\nперед покупкой AI', M, 230, 720, 66, INK)
    questions = [
        ('01', 'Где сейчас лежит ответ?'),
        ('02', 'Кто отвечает за актуальность?'),
        ('03', 'Что считается правильной версией?'),
        ('04', 'Кто проверяет ответ AI?'),
        ('05', 'Как поймём, что стало проще?'),
    ]
    y = 560
    for num, text in questions:
        d.text((M, y), num, font=font(SERIF, 30), fill=WINE)
        d.text((M + 70, y - 2), text, font=font(SERIF_B, 28), fill=INK)
        y += 120
    d.line([(M, y), (W - M, y)], fill=(200, 186, 160), width=1)
    footer(d, 5, MUTED, (200, 186, 160))
    slides.append(base)

    base = texture(TEX_PAPER, PAPER, 0.14, 1.1)
    panel_x = 640
    panel = Image.new('RGB', (W - panel_x, H), WINE)
    tex = texture(TEX_CRIMSON, WINE, 0.3, 0.4).crop((0, 0, W - panel_x, H))
    panel = Image.blend(panel, tex, 0.3)
    base.paste(panel, (panel_x, 0))
    d = ImageDraw.Draw(base)
    d.line([(panel_x, 0), (panel_x, H)], fill=GOLD, width=1)
    header(d, '06', WINE, (200, 186, 160))
    tracked(d, 'НАЧАЛО', M, 220, 12, GOLD, 4)
    headline(d, 'Начните\nс одного\nпроцесса', M, 270, 500, 70, INK)
    paragraph(d, 'Напишите «разбор».\n60 минут, карта процесса\nи до трёх рекомендаций.', M, 760, 480, 27, MUTED, leading=1.35)
    d.line([(M, H - 240), (M + 220, H - 240)], fill=GOLD, width=2)
    d.text((M, H - 205), '@RitaRakunova', font=font(SERIF_B, 32), fill=WINE)
    footer(d, 6, MUTED, (200, 186, 160), handle=False)
    slides.append(base)
    return slides


def contact(sets):
    thumbs = []
    for slides in sets:
        for image in slides:
            thumbs.append(image.resize((260, 325), Image.LANCZOS))
    sheet = Image.new('RGB', (6 * 260 + 7 * 18, 2 * 325 + 3 * 18), (12, 12, 13))
    for i, image in enumerate(thumbs):
        sheet.paste(image, (18 + (i % 6) * (260 + 18), 18 + (i // 6) * (325 + 18)))
    os.makedirs(os.path.join(OUT, 'preview'), exist_ok=True)
    sheet.save(os.path.join(OUT, 'preview', 'contact-sheet.png'), 'PNG', optimize=True)


dark_slides = dark()
cream_slides = cream()
save(dark_slides, 'dark')
save(cream_slides, 'cream')
contact([dark_slides, cream_slides])
print('series rendered', OUT)
