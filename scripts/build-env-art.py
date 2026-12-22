#!/usr/bin/env python3
"""
Build HD-2D environment assets for Triad Front:
- arena_bg.jpg: Processed 1280x720 Nano Banana battlefield with subtle HUD-edge vignette
- base_left.png / base_right.png: Detailed HD-2D stone-and-brass Citadel Keep (160x220)
- tower_left.png / tower_right.png: Detailed HD-2D Ballista Watchtower (96x112)
"""

from __future__ import annotations

import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

OUT_DIR = Path("packages/client/public/assets/env")
NANO_ARENA = Path(
    "/Users/ntwkkm/.gemini/antigravity/brain/72dc3569-1acc-4f2d-8491-3247b09eed2d/triad_front_battlefield_1797942824551.jpg"
)


def build_arena_bg() -> None:
    im = Image.open(NANO_ARENA).convert("RGBA")
    # Center-crop to 16:9 and resize to 1280x720
    w, h = im.size
    target_ratio = 1280 / 720
    cur_ratio = w / h
    if cur_ratio > target_ratio:
        nw = int(h * target_ratio)
        left = (w - nw) // 2
        im = im.crop((left, 0, left + nw, h))
    else:
        nh = int(w / target_ratio)
        top = (h - nh) // 2
        im = im.crop((0, top, w, top + nh))

    im = im.resize((1280, 720), Image.Resampling.LANCZOS)
    # Slightly darken/desaturate slightly so units pop with high figure-ground contrast
    im = ImageEnhance.Brightness(im).enhance(0.86)
    im = ImageEnhance.Contrast(im).enhance(1.06)

    # Subtle top & bottom HUD gradient veil so top/bottom HUD cards read effortlessly
    veil = Image.new("RGBA", (1280, 720), (0, 0, 0, 0))
    vd = ImageDraw.Draw(veil)
    for y in range(110):
        alpha = int(175 * ((110 - y) / 110) ** 1.4)
        vd.line([(0, y), (1280, y)], fill=(14, 12, 18, alpha))
    for y in range(590, 720):
        alpha = int(195 * ((y - 590) / 130) ** 1.3)
        vd.line([(0, y), (1280, y)], fill=(14, 12, 18, alpha))

    out = Image.alpha_composite(im, veil).convert("RGB")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    dst = OUT_DIR / "arena_bg.jpg"
    out.save(dst, "JPEG", quality=88, optimize=True)
    print(f"Built {dst} (1280x720)")


def _draw_stone_rect(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    base_rgb: tuple[int, int, int],
    rng: random.Random,
    outline: tuple[int, int, int, int] = (20, 18, 24, 255),
) -> None:
    x0, y0, x1, y1 = box
    draw.rectangle(box, fill=(*base_rgb, 255), outline=outline, width=2)
    # Stone masonry courses
    row_h = 12
    for row_idx, ry in enumerate(range(y0 + 3, y1 - 4, row_h)):
        draw.line([(x0 + 2, ry), (x1 - 2, ry)], fill=(28, 25, 34, 150), width=1)
        offset = 10 if row_idx % 2 == 0 else 20
        for rx in range(x0 + offset, x1 - 4, 22):
            draw.line(
                [(rx, ry), (rx, min(y1 - 2, ry + row_h))],
                fill=(28, 25, 34, 130),
                width=1,
            )
            # Subtle warm/cool stone variation
            delta = rng.randint(-12, 12)
            br = max(20, min(230, base_rgb[0] + delta))
            bg = max(20, min(230, base_rgb[1] + delta))
            bb = max(20, min(230, base_rgb[2] + delta))
            draw.rectangle(
                (rx + 2, ry + 2, min(x1 - 3, rx + 18), min(y1 - 3, ry + row_h - 2)),
                fill=(br, bg, bb, 90),
            )
    # Top sunlit bevel + right shadow
    draw.line([(x0 + 2, y0 + 2), (x1 - 2, y0 + 2)], fill=(190, 182, 168, 120), width=2)
    draw.line([(x1 - 2, y0 + 2), (x1 - 2, y1 - 2)], fill=(16, 14, 20, 160), width=3)


def build_fortress(side: str) -> None:
    w, h = 160, 220
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    rng = random.Random(42 if side == "left" else 99)

    is_left = side == "left"
    banner = (62, 118, 224) if is_left else (196, 56, 62)
    banner_hi = (122, 174, 255) if is_left else (244, 118, 118)
    banner_dark = (32, 64, 138) if is_left else (118, 26, 32)
    brass = (204, 164, 84)
    brass_hi = (246, 220, 138)
    ink = (20, 18, 24, 255)

    # Ground contact shadow
    d.ellipse((14, h - 42, w - 14, h - 8), fill=(10, 8, 14, 150))

    # Back citadel spire & twin towers
    _draw_stone_rect(d, (28, 38, 66, 178), (74, 70, 82), rng)
    _draw_stone_rect(d, (94, 38, 132, 178), (68, 64, 76), rng)

    # Conical slate roofs with brass finials
    for cx in (47, 113):
        d.polygon(
            [(cx - 24, 42), (cx, 12), (cx + 24, 42)],
            fill=(*banner_dark, 255),
            outline=ink,
        )
        d.polygon([(cx - 18, 40), (cx, 16), (cx + 4, 40)], fill=(*banner, 220))
        d.line([(cx, 4), (cx, 14)], fill=(*brass_hi, 255), width=3)
        d.ellipse((cx - 4, 2, cx + 4, 10), fill=(*brass_hi, 255), outline=ink)

    # Main central fortress keep
    _draw_stone_rect(d, (22, 68, 138, 196), (86, 82, 94), rng)

    # Crenellations / battlements across parapet
    for bx in range(18, 134, 20):
        d.rectangle(
            (bx, 56, bx + 14, 72), fill=(98, 94, 106, 255), outline=ink, width=2
        )
        d.line([(bx + 2, 58), (bx + 12, 58)], fill=(200, 192, 178, 150), width=2)

    # Brass trim belt
    d.rectangle((22, 102, 138, 110), fill=(*brass, 255), outline=ink, width=1)
    d.line([(24, 104), (136, 104)], fill=(*brass_hi, 200), width=2)

    # Warm glowing arrow-slit windows
    for wx in (44, 116):
        d.rectangle(
            (wx - 5, 76, wx + 5, 96), fill=(26, 20, 28, 255), outline=ink, width=2
        )
        d.rectangle((wx - 3, 79, wx + 3, 94), fill=(255, 196, 86, 235))
        d.rectangle((wx - 2, 81, wx + 2, 87), fill=(255, 242, 185, 255))

    # Arched iron portcullis gatehouse
    gx0, gy0, gx1, gy1 = 52, 132, 108, 196
    d.pieslice(
        (gx0, gy0, gx1, gy0 + 52),
        180,
        360,
        fill=(22, 18, 26, 255),
        outline=ink,
        width=2,
    )
    d.rectangle((gx0, gy0 + 26, gx1, gy1), fill=(22, 18, 26, 255), outline=ink, width=2)
    # Warm interior forge/torch glow
    d.ellipse((62, 152, 98, 194), fill=(210, 110, 42, 75))
    # Iron portcullis grille
    for bar_x in range(gx0 + 9, gx1, 9):
        d.line([(bar_x, gy0 + 10), (bar_x, gy1 - 2)], fill=(86, 84, 96, 255), width=2)
    for bar_y in range(gy0 + 24, gy1, 12):
        d.line([(gx0 + 3, bar_y), (gx1 - 3, bar_y)], fill=(76, 74, 86, 255), width=2)
    # Brass arch keystone frame
    d.arc(
        (gx0 - 3, gy0 - 3, gx1 + 3, gy0 + 55), 180, 360, fill=(*brass_hi, 255), width=4
    )

    # Twin fluttering heraldic banners
    for bx in (32, 128):
        d.rectangle(
            (bx - 9, 114, bx + 9, 166), fill=(*banner, 255), outline=ink, width=2
        )
        d.polygon(
            [(bx - 9, 166), (bx, 178), (bx + 9, 166)],
            fill=(*banner_dark, 255),
            outline=ink,
        )
        d.line([(bx - 6, 116), (bx - 6, 162)], fill=(*banner_hi, 180), width=2)
        d.ellipse((bx - 4, 132, bx + 4, 144), fill=(*brass_hi, 255), outline=ink)

    # Center shield emblem above gate
    d.polygon(
        [(80, 112), (94, 118), (90, 134), (80, 142), (70, 134), (66, 118)],
        fill=(*banner, 255),
        outline=ink,
    )
    d.line([(80, 116), (80, 138)], fill=(*brass_hi, 255), width=3)
    d.line([(71, 124), (89, 124)], fill=(*brass_hi, 255), width=3)

    if not is_left:
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)

    dst = OUT_DIR / f"base_{side}.png"
    im.save(dst, "PNG", optimize=True)
    print(f"Built {dst} ({w}x{h})")


def build_tower(side: str) -> None:
    w, h = 96, 112
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    rng = random.Random(101 if side == "left" else 202)

    is_left = side == "left"
    banner = (62, 118, 224) if is_left else (196, 56, 62)
    brass = (204, 164, 84)
    brass_hi = (246, 220, 138)
    ink = (20, 18, 24, 255)

    # Contact shadow
    d.ellipse((14, h - 24, w - 14, h - 6), fill=(10, 8, 14, 145))

    # Octagonal/tapered stone watchtower shaft
    _draw_stone_rect(d, (24, 42, 72, 96), (82, 78, 90), rng)
    # Stone flared base
    _draw_stone_rect(d, (18, 84, 78, 100), (66, 62, 74), rng)

    # Parapet platform with brass rim
    d.rectangle((16, 34, 80, 46), fill=(96, 92, 104, 255), outline=ink, width=2)
    d.line([(18, 36), (78, 36)], fill=(*brass_hi, 220), width=2)

    # Glowing slit window + faction banner
    d.rectangle((44, 54, 52, 74), fill=(255, 198, 92, 235), outline=ink, width=2)
    d.rectangle((32, 46, 64, 54), fill=(*banner, 255), outline=ink, width=1)

    # Roof-mounted heavy brass ballista facing RIGHT
    d.rectangle((26, 22, 64, 34), fill=(112, 78, 48, 255), outline=ink, width=2)
    # Bow arms
    d.line([(54, 28), (44, 10)], fill=(*brass, 255), width=5)
    d.line([(54, 28), (44, 44)], fill=(*brass, 255), width=5)
    d.line([(44, 10), (32, 28), (44, 44)], fill=(235, 225, 200, 220), width=2)
    # Loaded steel bolt
    d.line([(30, 28), (84, 28)], fill=(220, 226, 236, 255), width=3)
    d.polygon([(80, 23), (92, 28), (80, 33)], fill=(*brass_hi, 255), outline=ink)

    if not is_left:
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)

    dst = OUT_DIR / f"tower_{side}.png"
    im.save(dst, "PNG", optimize=True)
    print(f"Built {dst} ({w}x{h})")


def build_swarm_hive(side: str) -> None:
    w, h = 160, 220
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    is_left = side == "left"
    accent = (74, 152, 245) if is_left else (218, 66, 76)
    bio_glow = (168, 242, 92) if is_left else (255, 186, 62)
    chitin_dark = (42, 34, 48, 255)
    chitin_mid = (66, 52, 68, 255)
    chitin_hi = (98, 78, 96, 255)
    ink = (20, 18, 24, 255)

    # Contact shadow
    d.ellipse((14, h - 42, w - 14, h - 8), fill=(10, 8, 14, 160))

    # Jagged organic chitin spires
    d.polygon(
        [(38, 178), (22, 74), (48, 24), (72, 88), (68, 178)],
        fill=chitin_dark,
        outline=ink,
    )
    d.polygon(
        [(92, 178), (88, 72), (118, 18), (138, 86), (124, 178)],
        fill=chitin_dark,
        outline=ink,
    )
    # Main central organic hive mound
    d.polygon(
        [(18, 196), (26, 98), (54, 52), (80, 34), (108, 54), (136, 100), (142, 196)],
        fill=chitin_mid,
        outline=ink,
    )

    # Segmented carapace ribs
    for ry in (76, 102, 128, 154):
        d.arc((28, ry - 18, 132, ry + 26), 195, 345, fill=chitin_hi, width=5)
        d.arc((28, ry - 16, 132, ry + 28), 195, 345, fill=ink, width=2)

    # Bioluminescent venom/egg sacs
    for sx, sy, rx, ry in ((42, 118, 12, 16), (118, 118, 12, 16), (80, 68, 14, 18)):
        d.ellipse(
            (sx - rx, sy - ry, sx + rx, sy + ry),
            fill=(*bio_glow, 220),
            outline=ink,
            width=2,
        )
        d.ellipse(
            (sx - rx // 2, sy - ry // 2, sx + rx // 3, sy + ry // 3),
            fill=(248, 255, 210, 235),
        )

    # Organic fang-framed hive maw (gateway)
    d.pieslice(
        (48, 136, 112, 202), 180, 360, fill=(22, 14, 26, 255), outline=ink, width=2
    )
    d.rectangle((48, 168, 112, 196), fill=(22, 14, 26, 255), outline=ink, width=2)
    d.ellipse((60, 154, 100, 194), fill=(*accent, 95))
    # Bone fangs along maw rim
    for fx in (54, 68, 82, 96):
        d.polygon(
            [(fx, 146), (fx + 5, 164), (fx + 10, 146)],
            fill=(214, 202, 178, 255),
            outline=ink,
        )

    # Team bioluminescent crest veins
    d.line([(80, 38), (80, 52)], fill=(*accent, 255), width=4)
    d.ellipse((74, 88, 86, 102), fill=(*accent, 255), outline=ink, width=2)

    if not is_left:
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    dst = OUT_DIR / f"base_swarm_{side}.png"
    im.save(dst, "PNG", optimize=True)
    print(f"Built {dst} ({w}x{h})")


def build_mech_foundry(side: str) -> None:
    w, h = 160, 220
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    rng = random.Random(303 if side == "left" else 404)
    is_left = side == "left"
    accent = (76, 168, 255) if is_left else (238, 82, 76)
    brass = (204, 164, 84)
    brass_hi = (248, 224, 142)
    ink = (20, 18, 24, 255)

    # Contact shadow
    d.ellipse((14, h - 42, w - 14, h - 8), fill=(10, 8, 14, 160))

    # Twin industrial brass smokestacks
    for sx in (36, 110):
        d.rectangle((sx, 22, sx + 18, 92), fill=(62, 66, 76, 255), outline=ink, width=2)
        d.rectangle((sx - 3, 18, sx + 21, 28), fill=(*brass, 255), outline=ink, width=2)
        d.rectangle((sx, 48, sx + 18, 56), fill=(*brass, 255), outline=ink, width=1)

    # Heavy riveted ironclad citadel hull
    _draw_stone_rect(d, (20, 68, 140, 196), (56, 62, 74), rng)
    # Angled armored roof cap
    d.polygon(
        [(16, 70), (34, 46), (126, 46), (144, 70)], fill=(74, 80, 92, 255), outline=ink
    )
    d.line([(36, 49), (124, 49)], fill=(*brass_hi, 200), width=2)

    # Glowing reactor core window
    d.ellipse((62, 78, 98, 114), fill=(20, 24, 32, 255), outline=(*brass, 255), width=3)
    d.ellipse((68, 84, 92, 108), fill=(*accent, 235))
    d.ellipse((74, 90, 86, 102), fill=(235, 250, 255, 255))

    # Heavy brass trim & rivets
    d.rectangle((20, 120, 140, 128), fill=(*brass, 255), outline=ink, width=1)
    for rx in range(28, 136, 16):
        d.ellipse((rx - 2, 122, rx + 2, 126), fill=ink)

    # Armored steel blast gate
    d.rectangle(
        (48, 136, 112, 196), fill=(28, 30, 38, 255), outline=(*brass_hi, 255), width=3
    )
    d.line([(80, 138), (80, 194)], fill=(*brass, 255), width=3)
    for gy in (152, 168, 184):
        d.line([(50, gy), (110, gy)], fill=(76, 82, 94, 255), width=2)
    # Faction neon/arc strip lights beside gate
    for lx in (30, 122):
        d.rectangle((lx, 138, lx + 8, 182), fill=(*accent, 235), outline=ink, width=2)

    if not is_left:
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    dst = OUT_DIR / f"base_mech_{side}.png"
    im.save(dst, "PNG", optimize=True)
    print(f"Built {dst} ({w}x{h})")


def main() -> int:
    build_arena_bg()
    build_fortress("left")
    build_fortress("right")
    build_swarm_hive("left")
    build_swarm_hive("right")
    build_mech_foundry("left")
    build_mech_foundry("right")
    build_tower("left")
    build_tower("right")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
