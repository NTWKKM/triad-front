#!/usr/bin/env python3
"""
Convert Nano Banana HD-2D character renders into crisp 128x128 animated
team-colored Phaser spritesheets (6 frames/row: 4 walk + 2 attack).
"""

from __future__ import annotations

import json
import sys
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

FRAME_SIZE = 128
FRAMES_PER_ROW = 6

TEAM_PALETTES = {
    "left": {
        "tint": (90, 144, 245),
        "rim": (130, 185, 255),
        "slash": (140, 200, 255),
        "blend": 0.13,
    },
    "right": {
        "tint": (222, 86, 86),
        "rim": (255, 130, 130),
        "slash": (255, 150, 120),
        "blend": 0.15,
    },
    "neutral": {
        "tint": (223, 180, 74),
        "rim": (255, 224, 130),
        "slash": (255, 215, 110),
        "blend": 0.12,
    },
}


def remove_white_background(img: Image.Image, remove_inner: bool = True) -> Image.Image:
    """Remove exterior pure/near-white background via border flood-fill + anti-halo defringe."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    visited = [[False] * w for _ in range(h)]
    removed = [[False] * w for _ in range(h)]
    q: deque[tuple[int, int]] = deque()

    def is_bg(r: int, g: int, b: int) -> bool:
        hi = max(r, g, b)
        lo = min(r, g, b)
        return lo >= 224 and (hi - lo) <= 28

    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_bg(r, g, b) and not visited[y][x]:
                visited[y][x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, _ = px[x, y]
            if is_bg(r, g, b) and not visited[y][x]:
                visited[y][x] = True
                q.append((x, y))

    while q:
        x, y = q.popleft()
        removed[y][x] = True
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                r, g, b, _ = px[nx, ny]
                if is_bg(r, g, b):
                    visited[ny][nx] = True
                    q.append((nx, ny))

    # Also remove enclosed pure-white background pockets (inside bowstrings, wheels, legs, claws)
    if remove_inner:

        def is_pure_white(r: int, g: int, b: int) -> bool:
            hi = max(r, g, b)
            lo = min(r, g, b)
            return lo >= 242 and (hi - lo) <= 12

        seen_inner = [[False] * w for _ in range(h)]
        for sy in range(1, h - 1):
            for sx in range(1, w - 1):
                if removed[sy][sx] or seen_inner[sy][sx]:
                    continue
                r, g, b, a = px[sx, sy]
                if a == 0 or not is_pure_white(r, g, b):
                    continue
                comp: list[tuple[int, int]] = []
                iq: deque[tuple[int, int]] = deque([(sx, sy)])
                seen_inner[sy][sx] = True
                while iq:
                    cx, cy = iq.popleft()
                    comp.append((cx, cy))
                    for nx, ny in (
                        (cx - 1, cy),
                        (cx + 1, cy),
                        (cx, cy - 1),
                        (cx, cy + 1),
                    ):
                        if (
                            0 <= nx < w
                            and 0 <= ny < h
                            and not removed[ny][nx]
                            and not seen_inner[ny][nx]
                        ):
                            nr, ng, nb, na = px[nx, ny]
                            if na > 0 and is_bg(nr, ng, nb):
                                seen_inner[ny][nx] = True
                                iq.append((nx, ny))
                # Any enclosed near-white pocket with >= 20 pixels is background cutout (not a tiny specular dot)
                if len(comp) >= 20:
                    for cx, cy in comp:
                        removed[cy][cx] = True
                        px[cx, cy] = (0, 0, 0, 0)

    # Defringe 2-pixel halo along removed boundary
    for _ in range(2):
        to_soften: list[tuple[int, int, int]] = []
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                if removed[y][x]:
                    continue
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                adj_bg = (
                    removed[y - 1][x]
                    or removed[y + 1][x]
                    or removed[y][x - 1]
                    or removed[y][x + 1]
                )
                if adj_bg:
                    lum = (r + g + b) // 3
                    sat = max(r, g, b) - min(r, g, b)
                    if lum >= 190 and sat <= 36:
                        to_soften.append((x, y, 0))
                    elif lum >= 145 and sat <= 40:
                        to_soften.append((x, y, 1))
        for x, y, mode in to_soften:
            if mode == 0:
                removed[y][x] = True
                px[x, y] = (0, 0, 0, 0)
            else:
                r, g, b, a = px[x, y]
                px[x, y] = (int(r * 0.55), int(g * 0.55), int(b * 0.55), int(a * 0.65))

    return rgba


def normalize_character(img: Image.Image, fill_ratio: float = 0.84) -> Image.Image:
    """Tightly crop to alpha bounds and fit cleanly into FRAME_SIZE x FRAME_SIZE."""
    bbox = img.getbbox()
    if not bbox:
        return Image.new("RGBA", (FRAME_SIZE, FRAME_SIZE), (0, 0, 0, 0))
    cropped = img.crop(bbox)
    cw, ch = cropped.size
    max_dim = int(FRAME_SIZE * fill_ratio)
    scale = min(max_dim / max(1, cw), max_dim / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    resized = ImageEnhance.Sharpness(resized).enhance(1.18)

    canvas = Image.new("RGBA", (FRAME_SIZE, FRAME_SIZE), (0, 0, 0, 0))
    ox = (FRAME_SIZE - nw) // 2
    oy = FRAME_SIZE - 10 - nh  # grounded feet near bottom
    canvas.paste(resized, (ox, max(4, oy)), resized)
    return canvas


def apply_team_style(base: Image.Image, team: str) -> Image.Image:
    """Apply subtle heraldic team tint + crisp rim light without washing out painted art."""
    pal = TEAM_PALETTES[team]
    tr, tg, tb = pal["tint"]
    rr, rg, rb = pal["rim"]
    blend = pal["blend"]

    out = base.copy()
    w, h = out.size
    px = out.load()

    # Build alpha mask to detect top/right rim edges
    alpha = out.split()[3]
    eroded = alpha.filter(ImageFilter.MinFilter(3))
    apx = alpha.load()
    epx = eroded.load()

    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 16:
                continue
            # Subtle mid-tone faction tint (preserve dark outlines and bright speculars)
            lum = (r * 299 + g * 587 + b * 114) / 1000.0
            if 38 < lum < 225:
                r = int(r * (1.0 - blend) + tr * blend)
                g = int(g * (1.0 - blend) + tg * blend)
                b = int(b * (1.0 - blend) + tb * blend)
            # Crisp rim highlight along silhouette edge
            if apx[x, y] > 180 and epx[x, y] < 90 and lum > 30:
                r = min(255, int(r * 0.68 + rr * 0.32))
                g = min(255, int(g * 0.68 + rg * 0.32))
                b = min(255, int(b * 0.68 + rb * 0.32))
            px[x, y] = (r, g, b, a)

    return out


def make_frame(
    styled: Image.Image,
    dx: int,
    dy: int,
    angle: float,
    scale_x: float,
    scale_y: float,
    attack_glow: tuple[int, int, int] | None = None,
) -> Image.Image:
    """Generate one animation frame with grounded contact shadow and dynamic motion."""
    frame = Image.new("RGBA", (FRAME_SIZE, FRAME_SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(frame)

    # Contact shadow on ground
    shadow_w = int(34 * scale_x)
    shadow_cx = FRAME_SIZE // 2 + dx
    shadow_cy = FRAME_SIZE - 10
    draw.ellipse(
        (shadow_cx - shadow_w, shadow_cy - 6, shadow_cx + shadow_w, shadow_cy + 5),
        fill=(10, 8, 14, 115),
    )

    # Transform sprite around bottom-center pivot
    sw = max(1, int(round(FRAME_SIZE * scale_x)))
    sh = max(1, int(round(FRAME_SIZE * scale_y)))
    spr = styled.resize((sw, sh), Image.Resampling.LANCZOS)
    if abs(angle) > 0.01:
        spr = spr.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)

    ox = (FRAME_SIZE - spr.width) // 2 + dx
    oy = (FRAME_SIZE - spr.height) // 2 + dy
    frame.alpha_composite(spr, (ox, oy))

    if attack_glow is not None:
        sr, sg, sb = attack_glow
        slash = Image.new("RGBA", (FRAME_SIZE, FRAME_SIZE), (0, 0, 0, 0))
        sd = ImageDraw.Draw(slash)
        sd.arc(
            (FRAME_SIZE - 56, 20, FRAME_SIZE - 4, FRAME_SIZE - 20),
            start=295,
            end=65,
            fill=(sr, sg, sb, 210),
            width=5,
        )
        sd.arc(
            (FRAME_SIZE - 50, 26, FRAME_SIZE - 10, FRAME_SIZE - 26),
            start=305,
            end=55,
            fill=(255, 250, 230, 180),
            width=2,
        )
        frame.alpha_composite(slash)

    return frame


def apply_race_variant(base: Image.Image, variant: str | None) -> Image.Image:
    """Apply distinct faction material/glow styling for Swarm and Mech core units."""
    if not variant:
        return base
    out = base.copy()
    w, h = out.size
    px = out.load()

    if variant == "swarm_ranged":
        # Bioluminescent venom-emerald/violet spitter carapace + dorsal acid glow
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a < 16:
                    continue
                lum = (r + g + b) / 3.0
                if lum > 110:
                    r = min(255, int(r * 0.78 + 45))
                    g = min(255, int(g * 1.12 + 30))
                    b = min(255, int(b * 0.92 + 18))
                else:
                    r = int(r * 0.92)
                    g = min(255, int(g * 1.06))
                    b = min(255, int(b * 1.10))
                px[x, y] = (r, g, b, a)
        d = ImageDraw.Draw(out)
        d.ellipse((46, 36, 78, 56), fill=(118, 240, 126, 110))
        d.ellipse((54, 41, 70, 51), fill=(210, 255, 160, 180))
    elif variant == "swarm_siege":
        # Molten-acid Hive Mortar glow on abdomen
        d = ImageDraw.Draw(out)
        d.ellipse((20, 56, 62, 92), fill=(164, 245, 76, 105))
        d.ellipse((30, 64, 52, 82), fill=(228, 255, 128, 175))
    elif variant == "mech_melee":
        # Brushed steel-brass Striker with bright cyan energy visor/blade
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a < 16:
                    continue
                r = min(255, int(r * 0.92 + 12))
                g = min(255, int(g * 0.98 + 14))
                b = min(255, int(b * 1.08 + 18))
                px[x, y] = (r, g, b, a)
        d = ImageDraw.Draw(out)
        d.ellipse((68, 34, 86, 46), fill=(92, 232, 255, 155))
    elif variant == "mech_ranged":
        # Rail-Gunner Mech with glowing cyan rail-cannon muzzle
        d = ImageDraw.Draw(out)
        d.rectangle((66, 28, 106, 36), fill=(72, 224, 255, 175))
        d.ellipse((98, 25, 114, 39), fill=(180, 248, 255, 210))
    elif variant == "mech_tank":
        # Heavy copper-brass Dreadnought with glowing amber furnace core
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a < 16:
                    continue
                r = min(255, int(r * 1.08 + 14))
                g = min(255, int(g * 0.96 + 6))
                b = int(b * 0.80)
                px[x, y] = (r, g, b, a)
        d = ImageDraw.Draw(out)
        d.ellipse((56, 30, 74, 42), fill=(255, 196, 68, 175))
    elif variant == "mech_siege":
        # Burnished iron-and-brass Steam Mortar with glowing furnace core
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a < 16:
                    continue
                r = min(255, int(r * 1.06 + 10))
                g = min(255, int(g * 0.95 + 4))
                b = int(b * 0.82)
                px[x, y] = (r, g, b, a)
        d = ImageDraw.Draw(out)
        d.ellipse((86, 44, 108, 62), fill=(255, 168, 52, 165))

    return out


def build_spritesheet(
    src_path: Path,
    dst_path: Path,
    is_boss: bool,
    fill_ratio: float,
    remove_inner: bool = True,
    variant: str | None = None,
) -> None:
    raw = Image.open(src_path)
    cutout = remove_white_background(raw, remove_inner=remove_inner)
    base = normalize_character(cutout, fill_ratio=fill_ratio)
    base = apply_race_variant(base, variant)

    teams = ["left", "right", "neutral"] if is_boss else ["left", "right"]
    sheet = Image.new(
        "RGBA", (FRAME_SIZE * FRAMES_PER_ROW, FRAME_SIZE * len(teams)), (0, 0, 0, 0)
    )

    for row_idx, team in enumerate(teams):
        styled = apply_team_style(base, team)
        slash_col = TEAM_PALETTES[team]["slash"]
        # 4 walk frames + 2 attack frames
        specs = [
            (0, 0, 0.0, 1.00, 1.00, None),
            (1, -3, -2.0, 0.98, 1.03, None),
            (2, 1, 0.5, 1.02, 0.98, None),
            (0, -3, 1.5, 0.99, 1.02, None),
            (5, -2, -4.5, 1.04, 0.98, None),
            (9, 0, -7.0, 1.07, 0.96, slash_col),
        ]
        for col_idx, (dx, dy, ang, sx, sy, glow) in enumerate(specs):
            fr = make_frame(styled, dx, dy, ang, sx, sy, glow)
            sheet.paste(fr, (col_idx * FRAME_SIZE, row_idx * FRAME_SIZE))

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dst_path, "PNG", optimize=True)
    print(f"Built {dst_path.name} ({sheet.width}x{sheet.height}) from {src_path.name}")


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: build-nano-sprites.py <mapping.json>", file=sys.stderr)
        return 1
    mapping = json.loads(Path(sys.argv[1]).read_text())
    out_dir = Path("packages/client/public/assets/sprites")
    for unit_type, src_str in mapping.items():
        src = Path(src_str)
        if not src.exists():
            print(f"SKIP {unit_type}: missing {src}", file=sys.stderr)
            continue
        fill = (
            0.90 if unit_type == "boss" else 0.78 if unit_type == "broodling" else 0.85
        )
        build_spritesheet(
            src,
            out_dir / f"{unit_type}.png",
            is_boss=(unit_type == "boss"),
            fill_ratio=fill,
            remove_inner=(unit_type != "paladin"),
        )

    # Also build distinct Swarm and Mech core unit spritesheets from Nano Banana renders
    race_variants = [
        ("swarm_melee", "broodling", 0.86, True, None),
        ("swarm_ranged", "broodling", 0.84, True, "swarm_ranged"),
        ("swarm_tank", "broodmother", 0.86, True, None),
        ("swarm_siege", "broodmother", 0.88, True, "swarm_siege"),
        ("mech_melee", "titan", 0.78, True, "mech_melee"),
        ("mech_ranged", "titan", 0.80, True, "mech_ranged"),
        ("mech_tank", "tank", 0.88, True, "mech_tank"),
        ("mech_siege", "siege", 0.88, True, "mech_siege"),
    ]
    for out_name, base_key, fill_ratio, rem_inner, variant in race_variants:
        src_str = mapping.get(base_key)
        if not src_str:
            continue
        src = Path(src_str)
        if not src.exists():
            continue
        build_spritesheet(
            src,
            out_dir / f"{out_name}.png",
            is_boss=False,
            fill_ratio=fill_ratio,
            remove_inner=rem_inner,
            variant=variant,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
