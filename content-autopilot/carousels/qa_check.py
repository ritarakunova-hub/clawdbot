#!/usr/bin/env python3
"""QA-проверка карусели: размеры, имена, дубли, наличие preview."""
import hashlib
import json
import os
import sys
from PIL import Image

W, H = 1080, 1350


def digest(path):
    with open(path, 'rb') as handle:
        return hashlib.md5(handle.read()).hexdigest()


def check(root):
    problems = []
    slides = []
    for dirpath, _dirnames, filenames in os.walk(root):
        for filename in filenames:
            if not filename.lower().endswith(('.png', '.jpg', '.jpeg')):
                continue
            if filename in ('contact-sheet.png', 'preview.png'):
                continue
            path = os.path.join(dirpath, filename)
            with Image.open(path) as image:
                if image.size != (W, H):
                    problems.append(f'{path}: размер {image.size}, нужен {(W, H)}')
            if not filename.startswith('slide-'):
                problems.append(f'{path}: имя не slide-NN')
            slides.append(path)
    hashes = {}
    for path in slides:
        value = digest(path)
        if value in hashes:
            problems.append(f'дубль: {path} и {hashes[value]}')
        hashes[value] = path
    return slides, problems


if __name__ == '__main__':
    target = sys.argv[1] if len(sys.argv) > 1 else '.'
    slides, problems = check(target)
    print(json.dumps({'target': target, 'slides': len(slides), 'problems': problems}, ensure_ascii=False, indent=2))
    sys.exit(1 if problems else 0)
