#!/usr/bin/env python3
"""Render assets/og.png (1200x630) for TraderFlo social cards.

Branded graphic only: type and a simple chart line. No photos, no people.
Requires Pillow (pip install pillow). Re-run from the repo root:
    python3 tools/render_og.py
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "og.png")
W, H = 1200, 630
BG = (11, 18, 32)
PANEL = (18, 27, 46)
LINE = (42, 56, 86)
ACCENT = (92, 200, 255)
TEXT = (232, 238, 247)
MUTED = (170, 183, 202)
FONT = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"


def main():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 18, H), fill=ACCENT)
    d.rounded_rectangle((64, 70, 560, 560), radius=24, fill=PANEL, outline=LINE, width=2)
    # Simple price path. Coordinates are inside the panel, not a chart of any real market.
    pts = [(110, 430), (180, 360), (250, 390), (330, 280), (400, 300), (480, 190)]
    d.line(pts, fill=ACCENT, width=8, joint="curve")
    for x, y in (pts[0], pts[-1]):
        d.ellipse((x - 7, y - 7, x + 7, y + 7), fill=ACCENT)
    d.text((620, 150), "TraderFlo", font=ImageFont.truetype(FONT, 92), fill=TEXT)
    d.text((620, 270), "Free position-size calculator,", font=ImageFont.truetype(FONT_REG, 36), fill=MUTED)
    d.text((620, 320), "journal, and backtester.", font=ImageFont.truetype(FONT_REG, 36), fill=MUTED)
    d.text((620, 430), "Educational tools, not financial advice.", font=ImageFont.truetype(FONT_REG, 26), fill=ACCENT)
    img.save(OUT, "PNG", optimize=True)
    assert img.size == (1200, 630)
    print(OUT, os.path.getsize(OUT))


if __name__ == "__main__":
    main()
