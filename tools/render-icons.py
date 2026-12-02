#!/usr/bin/env python3
"""Render the menu, timeline and store icons."""

from pathlib import Path
import subprocess
import tempfile

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "resources/source/cburnett/Chess_nlt45.svg"
MENU_SOURCE = ROOT / "resources/source/knight-menu.svg"
OUTPUT = ROOT / "resources/images"

with tempfile.TemporaryDirectory() as directory:
    raster = Path(directory) / "icon.png"
    icons = [(25, MENU_SOURCE, OUTPUT / "app-icon.png")]
    icons.extend(
        (size, ROOT / f"resources/source/knight-timeline-{size}.svg",
         OUTPUT / f"timeline-icon-{size}.png")
        for size in (50, 80)
    )
    for size, source, output in icons:
        subprocess.run(
            ["inkscape", str(source), f"--export-width={size}", f"--export-height={size}",
             f"--export-filename={raster}"],
            check=True,
        )
        image = Image.open(raster).convert("RGBA")
        icon = Image.new("P", image.size)
        icon.putpalette([0, 0, 0, 0, 0, 0, 255, 255, 255] + [0] * 759)
        icon.putdata([
            0 if alpha < 128 else 2 if red >= 128 else 1
            for y in range(size)
            for x in range(size)
            for red, _, _, alpha in [image.getpixel((x, y))]
        ])
        icon.save(output, transparency=0)

for size in (80, 144):
    subprocess.run(
        ["inkscape", str(SOURCE), f"--export-width={size}", f"--export-height={size}",
         "--export-background=#55aa55", "--export-background-opacity=1",
         f"--export-filename={OUTPUT / f'store-icon-{size}.png'}"],
        check=True,
    )
