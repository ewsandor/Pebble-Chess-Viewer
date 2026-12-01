#!/usr/bin/env python3
"""Regenerate transparent and monochrome sprites from the credited SVG artwork."""

import io
from pathlib import Path
import subprocess

from PIL import Image, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "resources/source/cburnett"
OUTPUT = ROOT / "resources/images"

for size in (16, 20):
    sheet = Image.new("P", (size * 12, size), 0)
    sheet.putpalette([0, 0, 0, 0, 0, 0, 170, 170, 170, 255, 255, 255] + [0] * 756)
    mono = Image.new("1", sheet.size, 1)
    mask = Image.new("1", sheet.size, 0)
    for index, (color, piece) in enumerate(
        (color, piece) for color in "ld" for piece in "kqrbnp"
    ):
        raster = subprocess.run(
            ["magick", "-background", "none", str(SOURCE / f"Chess_{piece}{color}t45.svg"),
             "-resize", f"{size}x{size}", "png:-"],
            check=True, stdout=subprocess.PIPE,
        )
        image = Image.open(io.BytesIO(raster.stdout)).convert("RGBA")
        silhouette = Image.new("L", (size, size), 0)
        for y in range(size):
            for x in range(size):
                r, g, b, alpha = image.getpixel((x, y))
                if alpha < 110:
                    continue
                level = (r + g + b) / 3
                sheet.putpixel((index * size + x, y), 3 if level > 200 else 2 if level > 80 else 1)
                mono.putpixel((index * size + x, y), int(level > 200))
                silhouette.putpixel((x, y), 255)
        mask.paste(silhouette.filter(ImageFilter.MaxFilter(3)).convert("1"), (index * size, 0))
    sheet.save(OUTPUT / f"pieces_{size}.png", transparency=0)
    if size == 16:
        mono.save(OUTPUT / "pieces_16_mono.png")
        mask.save(OUTPUT / "pieces_16_mask.png")
