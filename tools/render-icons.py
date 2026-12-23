#!/usr/bin/env python3
"""Render the menu, timeline and store icons."""

from pathlib import Path
import runpy
import subprocess
import tempfile

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "resources/source/cburnett/Chess_nlt45.svg"
OUTPUT = ROOT / "resources/images"
pieces = runpy.run_path(str(ROOT / "tools/render-pieces.py"), run_name="pieces")


def save_icon(image, output):
    """Threshold an RGBA image to a transparent, black and white palette."""
    icon = Image.new("P", image.size)
    icon.putpalette([0, 0, 0, 0, 0, 0, 255, 255, 255] + [0] * 759)
    icon.putdata([
        0 if alpha < 128 else 2 if red >= 128 else 1
        for y in range(image.height)
        for x in range(image.width)
        for red, _, _, alpha in [image.getpixel((x, y))]
    ])
    icon.save(output, transparency=0)


# The menu icon is the 20 px board knight itself, centered on the 25 px canvas.
menu = Image.new("RGBA", (25, 25))
colors = {"#": (0, 0, 0, 255), "o": (255, 255, 255, 255)}
for y, row in enumerate(pieces["load_pieces"](20)["white knight"]):
    for x, pixel in enumerate(row):
        if pixel in colors:
            menu.putpixel((x + 3, y + 2), colors[pixel])
save_icon(menu, OUTPUT / "app-icon.png")

with tempfile.TemporaryDirectory() as directory:
    raster = Path(directory) / "icon.png"
    icons = [
        (size, ROOT / f"resources/source/knight-timeline-{size}.svg",
         OUTPUT / f"timeline-icon-{size}.png")
        for size in (50, 80)
    ]
    for size, source, output in icons:
        subprocess.run(
            ["inkscape", str(source), f"--export-width={size}", f"--export-height={size}",
             f"--export-filename={raster}"],
            check=True,
        )
        save_icon(Image.open(raster).convert("RGBA"), output)

for size in (80, 144):
    subprocess.run(
        ["inkscape", str(SOURCE), f"--export-width={size}", f"--export-height={size}",
         "--export-background=#55aa55", "--export-background-opacity=1",
         f"--export-filename={OUTPUT / f'store-icon-{size}.png'}"],
        check=True,
    )
