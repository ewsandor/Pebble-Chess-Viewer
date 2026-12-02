#!/usr/bin/env python3
"""Regenerate transparent and monochrome sprites from the piece SVG artwork."""

import io
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

from PIL import Image, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "resources/source"
OUTPUT = ROOT / "resources/images"
PIECES = {"k": "king", "q": "queen", "r": "rook", "b": "bishop", "n": "knight", "p": "pawn"}

for size in (16, 20):
    sheet = Image.new("P", (size * 12, size), 0)
    sheet.putpalette([0, 0, 0, 0, 0, 0, 170, 170, 170, 255, 255, 255] + [0] * 756)
    mono = Image.new("1", sheet.size, 1)
    mask = Image.new("1", sheet.size, 0)
    for index, (color, piece) in enumerate(
        (color, piece) for color in "ld" for piece in "kqrbnp"
    ):
        tree = ET.parse(SOURCE / f"{PIECES[piece]}-board-{size}.svg")
        if color == "d":
            for element in tree.getroot():
                for attribute in ("fill", "stroke"):
                    dark_value = element.get(f"data-dark-{attribute}")
                    if dark_value is not None:
                        element.set(attribute, dark_value)
        svg = ET.tostring(tree.getroot())
        command = ["inkscape", "--pipe", "--export-type=png", f"--export-width={size}",
                   f"--export-height={size}", "--export-filename=-"]
        raster = subprocess.run(command, input=svg, check=True, stdout=subprocess.PIPE)
        image = Image.open(io.BytesIO(raster.stdout)).convert("RGBA")
        silhouette = Image.new("L", (size, size), 0)
        for y in range(size):
            for x in range(size):
                r, g, b, alpha = image.getpixel((x, y))
                if alpha < 128:
                    continue
                level = (r + g + b) / 3
                is_light = level >= 128
                sheet.putpixel((index * size + x, y), 3 if is_light else 1)
                mono.putpixel((index * size + x, y), int(is_light))
                silhouette.putpixel((x, y), 255)
        mask.paste(silhouette.filter(ImageFilter.MaxFilter(3)).convert("1"), (index * size, 0))
    sheet.save(OUTPUT / f"pieces_{size}.png", transparency=0)
    if size == 16:
        mono.save(OUTPUT / "pieces_16_mono.png")
        mask.save(OUTPUT / "pieces_16_mask.png")
