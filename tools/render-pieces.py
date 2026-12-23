#!/usr/bin/env python3
"""Render the board piece sprite sheets from the pixel maps in resources/source."""

from pathlib import Path

from PIL import Image, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "resources/source"
OUTPUT = ROOT / "resources/images"
NAMES = [f"{color} {piece}" for color in ("white", "black")
         for piece in ("king", "queen", "rook", "bishop", "knight", "pawn")]
PALETTE = [0, 0, 0, 0, 0, 0, 170, 170, 170, 255, 255, 255] + [0] * 756
INDEX = {".": 0, "#": 1, "o": 3}
HALO = 1


def load_pieces(size):
    """Return {name: rows} for one pixel-map file, checking its shape."""
    path = SOURCE / f"pieces-{size}.txt"
    pieces = {}
    rows = None
    for line in path.read_text().splitlines():
        if not line or line.startswith(";"):
            continue
        if line in NAMES:
            rows = pieces[line] = []
        elif rows is None or len(line) != size or set(line) - set(INDEX):
            raise ValueError(f"{path.name}: unexpected line {line!r}")
        else:
            rows.append(line)
    if set(pieces) != set(NAMES) or any(len(rows) != size for rows in pieces.values()):
        raise ValueError(f"{path.name}: expected 12 pieces of {size} rows")
    return pieces


def render_color(pieces, size, path):
    sheet = Image.new("P", (size * len(NAMES), size), 0)
    sheet.putpalette(PALETTE)
    for index, name in enumerate(NAMES):
        for y, row in enumerate(pieces[name]):
            for x, pixel in enumerate(row):
                sheet.putpixel((index * size + x, y), INDEX[pixel])
    sheet.save(path, transparency=0)


def render_mono(pieces, size):
    """Write the 1-bit sprites and the larger silhouette mask that forms their halo.

    The sprite sits in the top left corner of its mask, so the halo stays inside
    the square.
    """
    mask_size = size + HALO
    mono = Image.new("1", (size * len(NAMES), size), 1)
    mask = Image.new("1", (mask_size * len(NAMES), mask_size), 0)
    for index, name in enumerate(NAMES):
        silhouette = Image.new("L", (mask_size, mask_size), 0)
        for y, row in enumerate(pieces[name]):
            for x, pixel in enumerate(row):
                if pixel == ".":
                    continue
                mono.putpixel((index * size + x, y), int(pixel == "o"))
                silhouette.putpixel((x, y), 255)
        halo = silhouette.filter(ImageFilter.MaxFilter(2 * HALO + 1))
        mask.paste(halo.convert("1"), (index * mask_size, 0))
    mono.save(OUTPUT / f"pieces_{size}_mono.png")
    mask.save(OUTPUT / f"pieces_{size}_mask.png")


if __name__ == "__main__":
    small = load_pieces(16)
    # The 16 px sprites sit on 16 and 17 px squares, where the tall black king's cross
    # would touch the piece or board frame above it, so its top row is left off.
    small["black king"] = ["." * 16] + small["black king"][1:]
    render_color(small, 16, OUTPUT / "pieces_16.png")
    render_mono(small, 16)
    render_color(load_pieces(20), 20, OUTPUT / "pieces_20.png")
