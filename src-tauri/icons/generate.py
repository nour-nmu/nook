"""Draws icon.png and icon.ico: a cat's ears peeking over the edge of a rounded square."""
from pathlib import Path

from PIL import Image, ImageDraw

SCALE = 4
SIZE = 512 * SCALE
HERE = Path(__file__).parent
TOP, BOTTOM = (58, 52, 92), (24, 22, 44)
CAT, INNER, EYES = (255, 214, 186), (240, 150, 150), (40, 34, 62)


def px(*values: float) -> list[float]:
    return [v * SCALE for v in values]


def draw() -> Image.Image:
    shade = Image.new("RGB", (1, SIZE))
    for y in range(SIZE):
        t = y / SIZE
        shade.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(TOP, BOTTOM)))
    art = shade.resize((SIZE, SIZE))
    d = ImageDraw.Draw(art)
    for flip in (False, True):
        def side(points):
            return [((512 - x if flip else x) * SCALE, y * SCALE) for x, y in points]
        d.polygon(side([(104, 330), (124, 128), (262, 262)]), fill=CAT)
        d.polygon(side([(136, 270), (146, 180), (208, 242)]), fill=INNER)
    d.ellipse(px(96, 218, 416, 600), fill=CAT)
    for x in (182, 330):
        d.ellipse(px(x - 20, 338, x + 20, 390), fill=EYES)
        d.ellipse(px(x + 1, 346, x + 13, 360), fill=(255, 255, 255))
    d.polygon(px(244, 398, 268, 398, 256, 412), fill=INNER)

    mask = Image.new("L", (SIZE, SIZE))
    ImageDraw.Draw(mask).rounded_rectangle(px(16, 16, 496, 496), radius=112 * SCALE, fill=255)
    icon = Image.new("RGBA", (SIZE, SIZE))
    icon.paste(art, mask=mask)
    return icon.resize((512, 512), Image.LANCZOS)


if __name__ == "__main__":
    image = draw()
    image.save(HERE / "icon.png", optimize=True)
    image.save(HERE / "icon.ico", sizes=[(n, n) for n in (16, 20, 24, 32, 40, 48, 64, 128, 256)])
