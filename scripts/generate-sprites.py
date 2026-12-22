#!/usr/bin/env python3
"""
Deterministic Fire Emblem (GBA tactical RPG) style sprite sheet generator for Triad Front.
Produces 9 RGBA PNG sprite sheets (64x64 per frame, 6 frames per row: 4 walk + 2 attack)
with dedicated Left (Royal Blue), Right (Imperial Crimson), and Neutral (Sovereign Gold) rows,
plus an asset-manifest.json with provenance and technical metadata.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Dict, List, Tuple
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "packages" / "client" / "public" / "assets" / "sprites"
MANIFEST_PATH = (
    ROOT / "packages" / "client" / "public" / "assets" / "asset-manifest.json"
)

RGBA = Tuple[int, int, int, int]
OUTLINE: RGBA = (20, 16, 32, 255)  # Warm Fire Emblem dark indigo-umber outline
SHADOW: RGBA = (12, 10, 22, 110)  # Ground contact shadow

PALETTES: Dict[str, Dict[str, RGBA]] = {
    "left": {
        "t_dark": (28, 56, 138, 255),
        "t_mid": (56, 106, 222, 255),
        "t_hi": (124, 174, 255, 255),
        "cape_d": (22, 44, 110, 255),
        "cape_m": (42, 82, 186, 255),
        "cape_h": (92, 142, 240, 255),
        "metal_d": (92, 108, 134, 255),
        "metal_m": (158, 176, 202, 255),
        "metal_h": (232, 240, 252, 255),
        "gold_d": (146, 102, 28, 255),
        "gold_m": (218, 174, 68, 255),
        "gold_h": (255, 236, 156, 255),
        "wood_d": (86, 52, 32, 255),
        "wood_m": (138, 88, 52, 255),
        "wood_h": (182, 128, 82, 255),
        "skin_d": (188, 134, 98, 255),
        "skin_m": (236, 188, 150, 255),
        "bio_d": (68, 38, 112, 255),
        "bio_m": (118, 66, 184, 255),
        "bio_h": (176, 124, 242, 255),
        "fx_m": (124, 224, 255, 255),
        "fx_h": (244, 252, 255, 255),
        "eye": (255, 234, 112, 255),
    },
    "right": {
        "t_dark": (124, 24, 38, 255),
        "t_mid": (198, 46, 64, 255),
        "t_hi": (244, 114, 124, 255),
        "cape_d": (96, 18, 30, 255),
        "cape_m": (164, 34, 52, 255),
        "cape_h": (222, 84, 96, 255),
        "metal_d": (74, 68, 86, 255),
        "metal_m": (128, 122, 146, 255),
        "metal_h": (200, 194, 214, 255),
        "gold_d": (132, 86, 26, 255),
        "gold_m": (204, 152, 56, 255),
        "gold_h": (250, 222, 136, 255),
        "wood_d": (74, 42, 28, 255),
        "wood_m": (122, 72, 46, 255),
        "wood_h": (164, 108, 72, 255),
        "skin_d": (184, 130, 96, 255),
        "skin_m": (232, 184, 146, 255),
        "bio_d": (96, 24, 72, 255),
        "bio_m": (162, 44, 118, 255),
        "bio_h": (226, 108, 182, 255),
        "fx_m": (255, 132, 104, 255),
        "fx_h": (255, 242, 214, 255),
        "eye": (255, 214, 92, 255),
    },
    "neutral": {
        "t_dark": (54, 40, 74, 255),
        "t_mid": (92, 70, 126, 255),
        "t_hi": (146, 118, 188, 255),
        "cape_d": (120, 68, 16, 255),
        "cape_m": (196, 126, 28, 255),
        "cape_h": (248, 196, 72, 255),
        "metal_d": (48, 42, 62, 255),
        "metal_m": (88, 80, 112, 255),
        "metal_h": (152, 142, 182, 255),
        "gold_d": (156, 98, 18, 255),
        "gold_m": (232, 168, 42, 255),
        "gold_h": (255, 238, 144, 255),
        "wood_d": (80, 50, 32, 255),
        "wood_m": (132, 84, 52, 255),
        "wood_h": (176, 122, 82, 255),
        "skin_d": (160, 118, 92, 255),
        "skin_m": (212, 170, 138, 255),
        "bio_d": (58, 36, 86, 255),
        "bio_m": (106, 68, 152, 255),
        "bio_h": (168, 122, 218, 255),
        "fx_m": (255, 198, 64, 255),
        "fx_h": (255, 250, 212, 255),
        "eye": (255, 88, 72, 255),
    },
}


class PixelCanvas:
    """32x32 pixel-art canvas with helper primitives and automatic Fire Emblem outline pass."""

    def __init__(self, size: int = 32):
        self.size = size
        self.grid: List[List[RGBA | None]] = [[None] * size for _ in range(size)]
        self.shadow_grid: List[List[RGBA | None]] = [[None] * size for _ in range(size)]

    def px(self, x: int, y: int, color: RGBA) -> None:
        if 0 <= x < self.size and 0 <= y < self.size:
            self.grid[y][x] = color

    def rect(self, x: int, y: int, w: int, h: int, color: RGBA) -> None:
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                self.px(xx, yy, color)

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, color: RGBA) -> None:
        for y in range(self.size):
            for x in range(self.size):
                dx = (x - cx) / max(rx, 0.1)
                dy = (y - cy) / max(ry, 0.1)
                if dx * dx + dy * dy <= 1.0:
                    self.px(x, y, color)

    def ground_shadow(self, cx: float, cy: float, rx: float, ry: float = 2.0) -> None:
        for y in range(self.size):
            for x in range(self.size):
                dx = (x - cx) / max(rx, 0.1)
                dy = (y - cy) / max(ry, 0.1)
                if dx * dx + dy * dy <= 1.0:
                    self.shadow_grid[y][x] = SHADOW

    def line(self, x0: int, y0: int, x1: int, y1: int, color: RGBA) -> None:
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            self.px(x0, y0, color)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def to_image(self, scale: int = 2) -> Image.Image:
        img = Image.new("RGBA", (self.size, self.size), (0, 0, 0, 0))
        pixels = img.load()
        assert pixels is not None

        # 1. Ground shadow underneath
        for y in range(self.size):
            for x in range(self.size):
                if self.shadow_grid[y][x] is not None:
                    pixels[x, y] = self.shadow_grid[y][x]

        # 2. Automatic 4-neighbor dark outline around sprite body
        for y in range(self.size):
            for x in range(self.size):
                if self.grid[y][x] is not None:
                    continue
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if (
                        0 <= nx < self.size
                        and 0 <= ny < self.size
                        and self.grid[ny][nx] is not None
                    ):
                        pixels[x, y] = OUTLINE
                        break

        # 3. Sprite body pixels
        for y in range(self.size):
            for x in range(self.size):
                col = self.grid[y][x]
                if col is not None:
                    pixels[x, y] = col

        return img.resize(
            (self.size * scale, self.size * scale), Image.Resampling.NEAREST
        )


def draw_melee(c: PixelCanvas, p: Dict[str, RGBA], frame: int) -> None:
    """Fire Emblem Mercenary / Knight: crested helm, cape, kite shield, broadsword."""
    bob = 1 if frame in (1, 3) else 0
    step = -1 if frame == 1 else (1 if frame == 3 else 0)
    atk_wind = frame == 4
    atk_hit = frame == 5

    c.ground_shadow(15, 28, 7, 2.1)

    # Flowing cape behind
    cape_dx = -1 if frame in (1, 2) else 0
    c.rect(7 + cape_dx, 14 + bob, 6, 10, p["cape_d"])
    c.rect(8 + cape_dx, 14 + bob, 4, 8, p["cape_m"])
    c.rect(9 + cape_dx, 15 + bob, 2, 4, p["cape_h"])

    # Greaves / legs
    c.rect(12 + step, 22 + bob, 3, 5 - bob, p["metal_d"])
    c.rect(12 + step, 22 + bob, 2, 3, p["metal_m"])
    c.rect(16 - step, 22 + bob, 3, 5 - bob, p["metal_d"])
    c.rect(16 - step, 22 + bob, 2, 3, p["metal_m"])

    # Armored cuirass & tabard
    c.rect(12, 14 + bob, 7, 8, p["t_dark"])
    c.rect(13, 14 + bob, 5, 7, p["t_mid"])
    c.rect(14, 15 + bob, 3, 3, p["t_hi"])
    c.rect(12, 19 + bob, 7, 2, p["gold_m"])  # Belt

    # Shoulder pauldrons
    c.rect(10, 13 + bob, 4, 3, p["metal_m"])
    c.rect(11, 13 + bob, 2, 2, p["metal_h"])
    c.rect(17, 13 + bob, 4, 3, p["metal_m"])
    c.rect(18, 13 + bob, 2, 2, p["metal_h"])

    # Crested helm & visor
    c.rect(12, 7 + bob, 7, 6, p["metal_d"])
    c.rect(13, 7 + bob, 5, 5, p["metal_m"])
    c.rect(14, 8 + bob, 3, 2, p["metal_h"])
    c.rect(16, 10 + bob, 3, 2, p["skin_m"])  # Face slit
    c.px(18, 10 + bob, OUTLINE)
    # Crest plume
    c.rect(10 + cape_dx, 5 + bob, 5, 2, p["t_mid"])
    c.rect(12, 4 + bob, 4, 2, p["t_hi"])

    # Kite shield (front-left)
    c.rect(15, 16 + bob, 4, 6, p["t_dark"])
    c.rect(16, 16 + bob, 3, 5, p["metal_h"])
    c.rect(16, 17 + bob, 2, 3, p["t_mid"])
    c.px(17, 18 + bob, p["gold_h"])

    # Broadsword + attack arc
    if atk_wind:
        c.line(18, 13, 12, 5, p["metal_h"])
        c.line(17, 13, 11, 6, p["metal_m"])
        c.rect(17, 12, 3, 2, p["gold_m"])
    elif atk_hit:
        c.line(19, 16, 28, 15, p["metal_h"])
        c.line(19, 17, 27, 16, p["metal_m"])
        c.rect(18, 15, 2, 3, p["gold_h"])
        # Slash crescent
        c.line(23, 8, 28, 13, p["fx_m"])
        c.line(25, 9, 29, 15, p["fx_h"])
        c.line(28, 16, 24, 22, p["fx_m"])
    else:
        c.line(19, 16 + bob, 24, 9 + bob, p["metal_h"])
        c.line(20, 16 + bob, 24, 10 + bob, p["metal_m"])
        c.rect(18, 15 + bob, 3, 2, p["gold_m"])


def draw_ranged(c: PixelCanvas, p: Dict[str, RGBA], frame: int) -> None:
    """Fire Emblem Sniper / Archer: feathered hood, quiver, tall recurve bow."""
    bob = 1 if frame in (1, 3) else 0
    step = -1 if frame == 1 else (1 if frame == 3 else 0)
    atk_wind = frame == 4
    atk_hit = frame == 5

    c.ground_shadow(15, 28, 6.5, 2.0)

    # Quiver on back
    c.line(9, 11 + bob, 12, 18 + bob, p["wood_m"])
    c.px(8, 10 + bob, p["fx_h"])
    c.px(10, 10 + bob, p["gold_h"])

    # Boots / stride
    c.rect(12 + step, 22 + bob, 3, 5 - bob, p["wood_d"])
    c.rect(16 - step, 22 + bob, 3, 5 - bob, p["wood_d"])

    # Ranger tunic & cloak
    c.rect(11, 14 + bob, 7, 8, p["t_dark"])
    c.rect(12, 14 + bob, 5, 7, p["t_mid"])
    c.rect(13, 15 + bob, 3, 4, p["t_hi"])
    c.rect(11, 19 + bob, 7, 2, p["wood_h"])

    # Head & feathered ranger hood
    c.rect(12, 8 + bob, 6, 5, p["skin_m"])
    c.rect(11, 7 + bob, 7, 3, p["t_mid"])
    c.rect(12, 6 + bob, 5, 2, p["t_hi"])
    c.line(9, 6 + bob, 12, 7 + bob, p["gold_h"])  # Feather plume
    c.px(16, 10 + bob, OUTLINE)

    # Recurve Longbow
    bx = 21 if not atk_wind else 20
    c.line(bx - 1, 9 + bob, bx + 2, 14 + bob, p["wood_h"])
    c.line(bx + 2, 14 + bob, bx + 2, 19 + bob, p["wood_m"])
    c.line(bx + 2, 19 + bob, bx - 1, 24 + bob, p["wood_d"])
    c.px(bx + 2, 16 + bob, p["gold_m"])

    if atk_wind:
        # Bowstring drawn back + glowing arrow
        c.line(bx - 1, 10 + bob, 16, 16 + bob, p["metal_h"])
        c.line(bx - 1, 23 + bob, 16, 16 + bob, p["metal_h"])
        c.line(16, 16 + bob, 25, 16 + bob, p["gold_h"])
        c.rect(24, 15 + bob, 2, 3, p["fx_h"])
    elif atk_hit:
        c.line(bx - 1, 10 + bob, bx - 1, 23 + bob, p["metal_h"])
        c.line(23, 16 + bob, 30, 16 + bob, p["fx_h"])
        c.px(29, 15 + bob, p["fx_m"])
        c.px(29, 17 + bob, p["fx_m"])
    else:
        c.line(bx - 1, 10 + bob, bx - 1, 23 + bob, p["metal_m"])
        c.line(16, 16 + bob, 22, 16 + bob, p["wood_h"])


def draw_tank(c: PixelCanvas, p: Dict[str, RGBA], frame: int) -> None:
    """Fire Emblem General: massive plate armor, greathelm, tower shield, heavy lance."""
    bob = 1 if frame in (1, 3) else 0
    step = -1 if frame == 1 else (1 if frame == 3 else 0)
    atk_wind = frame == 4
    atk_hit = frame == 5

    c.ground_shadow(15, 29, 9.5, 2.4)

    # Heavy armored boots
    c.rect(10 + step, 23 + bob, 4, 5 - bob, p["metal_d"])
    c.rect(17 - step, 23 + bob, 4, 5 - bob, p["metal_d"])
    c.rect(11 + step, 23 + bob, 2, 3, p["metal_m"])
    c.rect(18 - step, 23 + bob, 2, 3, p["metal_m"])

    # Huge plate torso
    c.rect(9, 12 + bob, 12, 11, p["metal_d"])
    c.rect(10, 13 + bob, 10, 9, p["metal_m"])
    c.rect(11, 14 + bob, 8, 5, p["t_mid"])
    c.rect(12, 14 + bob, 6, 2, p["t_hi"])
    c.rect(10, 20 + bob, 10, 2, p["gold_m"])

    # Oversized spiked pauldrons
    c.rect(6, 10 + bob, 5, 6, p["t_dark"])
    c.rect(7, 11 + bob, 4, 4, p["t_mid"])
    c.rect(8, 11 + bob, 2, 2, p["gold_h"])
    c.rect(19, 10 + bob, 5, 6, p["t_dark"])
    c.rect(19, 11 + bob, 4, 4, p["t_mid"])
    c.rect(20, 11 + bob, 2, 2, p["gold_h"])

    # Horned Greathelm
    c.rect(11, 5 + bob, 8, 7, p["metal_d"])
    c.rect(12, 6 + bob, 6, 5, p["metal_m"])
    c.rect(13, 6 + bob, 4, 2, p["metal_h"])
    c.rect(14, 9 + bob, 4, 1, OUTLINE)  # Visor slit
    c.px(16, 9 + bob, p["eye"])
    c.line(10, 6 + bob, 8, 3 + bob, p["gold_h"])
    c.line(19, 6 + bob, 21, 3 + bob, p["gold_h"])

    # Tower shield
    c.rect(16, 14 + bob, 6, 10, p["gold_d"])
    c.rect(17, 15 + bob, 4, 8, p["t_mid"])
    c.rect(18, 16 + bob, 2, 6, p["t_hi"])
    c.rect(17, 18 + bob, 4, 2, p["gold_h"])

    # Heavy Lance
    lx = -3 if atk_wind else (4 if atk_hit else 0)
    c.line(12 + lx, 18 + bob, 26 + min(lx, 4), 17 + bob, p["wood_h"])
    c.rect(24 + min(lx, 4), 16 + bob, 3, 3, p["metal_h"])
    c.px(27 + min(lx, 4), 17 + bob, p["fx_h"])
    if atk_hit:
        c.line(25, 14, 30, 17, p["fx_m"])
        c.line(25, 20, 30, 17, p["fx_m"])


def draw_siege(c: PixelCanvas, p: Dict[str, RGBA], frame: int) -> None:
    """Fire Emblem Ballista / Siege Engine: timber chassis, spoked wheels, torsion bow."""
    rattle = 1 if frame in (1, 3) else 0
    atk_wind = frame == 4
    atk_hit = frame == 5

    c.ground_shadow(16, 28, 11, 2.2)

    # Heavy timber frame
    c.rect(6, 18 + rattle, 19, 5, p["wood_d"])
    c.rect(7, 18 + rattle, 17, 3, p["wood_m"])
    c.rect(8, 19 + rattle, 14, 1, p["wood_h"])
    # Team heraldry banner plate
    c.rect(10, 19 + rattle, 8, 3, p["t_mid"])
    c.rect(12, 19 + rattle, 4, 2, p["gold_m"])

    # Torsion bow arms & rail
    c.rect(11, 13 + rattle, 14, 3, p["metal_d"])
    c.rect(12, 13 + rattle, 12, 2, p["metal_m"])
    c.line(21, 9 + rattle, 23, 14 + rattle, p["wood_h"])
    c.line(21, 19 + rattle, 23, 15 + rattle, p["wood_h"])
    c.rect(20, 11 + rattle, 3, 7, p["gold_m"])

    # Spoked iron-rimmed wheels (rotating spokes)
    for wx in (10, 21):
        c.ellipse(wx, 24, 3.6, 3.6, p["wood_d"])
        c.ellipse(wx, 24, 2.4, 2.4, p["wood_h"])
        c.px(wx, 24, p["metal_h"])
        if frame % 2 == 0:
            c.px(wx, 22, p["metal_d"])
            c.px(wx, 26, p["metal_d"])
        else:
            c.px(wx - 2, 24, p["metal_d"])
            c.px(wx + 2, 24, p["metal_d"])

    # Siege bolt / firing blast
    if atk_wind:
        c.line(8, 14 + rattle, 23, 14 + rattle, p["gold_h"])
        c.rect(22, 13 + rattle, 3, 3, p["fx_m"])
    elif atk_hit:
        c.line(22, 14, 30, 14, p["fx_h"])
        c.rect(25, 11, 4, 6, p["fx_m"])
        c.rect(26, 12, 3, 4, p["fx_h"])
    else:
        c.line(12, 14 + rattle, 26, 14 + rattle, p["metal_h"])
        c.px(26, 14 + rattle, p["gold_h"])


def draw_paladin(c: PixelCanvas, p: Dict[str, RGBA], frame: int) -> None:
    """Fire Emblem Royal Paladin: radiant winged crest, billowing mantle, holy lance."""
    bob = 1 if frame in (1, 3) else 0
    atk_wind = frame == 4
    atk_hit = frame == 5

    c.ground_shadow(15, 29, 8.5, 2.2)

    # Radiant halo behind helm
    c.ellipse(15, 7 + bob, 5.2, 2.0, p["gold_h"])
    c.ellipse(15, 7 + bob, 3.5, 1.0, p["fx_h"])

    # Winged mantle / aura plumes
    wing_dy = -1 if frame in (0, 2) else 1
    c.line(11, 13 + bob, 5, 7 + bob + wing_dy, p["metal_h"])
    c.line(11, 15 + bob, 4, 10 + bob + wing_dy, p["gold_h"])
    c.line(11, 17 + bob, 6, 14 + bob + wing_dy, p["metal_m"])

    # Flowing royal cape
    c.rect(8, 15 + bob, 6, 10, p["t_dark"])
    c.rect(9, 15 + bob, 4, 9, p["t_mid"])
    c.rect(10, 16 + bob, 2, 6, p["gold_m"])

    # White-gold greaves & armor
    c.rect(12, 22 + bob, 3, 5 - bob, p["metal_m"])
    c.rect(16, 22 + bob, 3, 5 - bob, p["metal_m"])
    c.rect(11, 13 + bob, 8, 9, p["metal_h"])
    c.rect(12, 14 + bob, 6, 7, p["t_mid"])
    c.rect(14, 14 + bob, 2, 7, p["gold_h"])  # Holy cross vertical
    c.rect(12, 16 + bob, 6, 2, p["gold_h"])  # Holy cross horizontal

    # Crowned helm
    c.rect(12, 7 + bob, 6, 6, p["metal_h"])
    c.rect(13, 8 + bob, 4, 3, p["gold_m"])
    c.rect(15, 10 + bob, 3, 2, p["skin_m"])

    # Holy Lance
    if atk_wind:
        c.line(17, 17, 22, 4, p["gold_h"])
        c.rect(21, 3, 3, 3, p["fx_h"])
    elif atk_hit:
        c.line(16, 16, 29, 14, p["gold_h"])
        c.rect(26, 12, 4, 5, p["fx_h"])
        c.line(28, 9, 28, 19, p["gold_h"])
    else:
        c.line(17, 18 + bob, 26, 9 + bob, p["gold_h"])
        c.rect(25, 8 + bob, 2, 2, p["fx_h"])


def draw_broodmother(c: PixelCanvas, p: Dict[str, RGBA], frame: int) -> None:
    """Fire Emblem Dread Wyrm / Broodmother: horned bio-carapace, beating wings, glowing eyes."""
    bob = -1 if frame in (1, 2) else 0
    wing = -2 if frame in (0, 3) else 2
    atk_wind = frame == 4
    atk_hit = frame == 5

    c.ground_shadow(16, 29, 9.5, 2.3)

    # Dorsal jagged wings
    c.line(13, 14 + bob, 5, 6 + bob + wing, p["bio_d"])
    c.line(14, 15 + bob, 6, 8 + bob + wing, p["bio_m"])
    c.line(15, 16 + bob, 8, 10 + bob + wing, p["t_mid"])
    c.line(16, 14 + bob, 11, 5 + bob + wing, p["bio_h"])

    # Armored bio-carapace torso
    c.ellipse(15, 19 + bob, 8.5, 6.2, p["bio_d"])
    c.ellipse(15, 18 + bob, 7.2, 5.0, p["bio_m"])
    c.ellipse(14, 17 + bob, 4.5, 3.0, p["bio_h"])
    # Team spine crest plates
    for sx in (10, 13, 16, 19):
        c.rect(sx, 13 + bob, 2, 3, p["t_hi"])

    # Claws / talons
    c.line(11, 24 + bob, 9, 27, p["metal_d"])
    c.line(18, 24 + bob, 20, 27, p["metal_d"])

    # Horned head & jaws
    hx = 21 if not atk_wind else 19
    hy = 15 + bob - (1 if atk_wind else 0)
    c.ellipse(hx, hy, 4.5, 3.8, p["bio_m"])
    c.rect(hx - 1, hy - 3, 4, 2, p["t_mid"])
    c.line(hx - 1, hy - 3, hx - 3, hy - 6, p["gold_h"])  # Horn
    c.px(hx + 2, hy - 1, p["eye"])
    c.px(hx + 3, hy - 1, p["eye"])

    if atk_wind:
        c.ellipse(hx + 3, hy + 2, 2.2, 2.2, p["fx_m"])
    elif atk_hit:
        c.ellipse(27, hy + 1, 3.6, 3.0, p["fx_m"])
        c.ellipse(27, hy + 1, 2.0, 1.8, p["fx_h"])


def draw_broodling(c: PixelCanvas, p: Dict[str, RGBA], frame: int) -> None:
    """Fire Emblem Shadow Imp / Broodling: swift winged dart fiend."""
    bob = -1 if frame in (0, 2) else 1
    wing = -2 if frame % 2 == 0 else 2
    atk_hit = frame == 5

    c.ground_shadow(16, 26, 5.5, 1.6)

    # Jagged bat wings
    c.line(14, 16 + bob, 8, 10 + bob + wing, p["bio_d"])
    c.line(14, 17 + bob, 9, 12 + bob + wing, p["t_mid"])
    c.line(17, 15 + bob, 13, 9 + bob + wing, p["bio_h"])

    # Compact dart body
    c.ellipse(16, 17 + bob, 4.8, 3.5, p["bio_d"])
    c.ellipse(16, 16 + bob, 3.8, 2.6, p["bio_m"])
    c.rect(15, 14 + bob, 4, 2, p["t_hi"])
    c.px(19, 16 + bob, p["eye"])
    c.px(20, 16 + bob, p["eye"])

    # Claws / lunge slash
    if atk_hit:
        c.line(21, 13, 27, 17, p["fx_h"])
        c.line(21, 19, 27, 16, p["fx_m"])
    else:
        c.line(18, 19 + bob, 22, 21 + bob, p["bio_h"])


def draw_titan(c: PixelCanvas, p: Dict[str, RGBA], frame: int) -> None:
    """Fire Emblem Arcane Colossus / War Titan: heavy runic mech with twin shoulder cannons."""
    bob = 1 if frame in (1, 3) else 0
    step = -1 if frame == 1 else (1 if frame == 3 else 0)
    atk_wind = frame == 4
    atk_hit = frame == 5

    c.ground_shadow(15, 29, 10.5, 2.5)

    # Massive armored legs
    c.rect(9 + step, 22 + bob, 5, 6 - bob, p["metal_d"])
    c.rect(10 + step, 22 + bob, 3, 4, p["metal_m"])
    c.rect(17 - step, 22 + bob, 5, 6 - bob, p["metal_d"])
    c.rect(18 - step, 22 + bob, 3, 4, p["metal_m"])

    # Heavy chassis
    c.rect(8, 10 + bob, 15, 12, p["metal_d"])
    c.rect(9, 11 + bob, 13, 10, p["metal_m"])
    c.rect(10, 12 + bob, 11, 7, p["t_dark"])
    c.rect(11, 13 + bob, 9, 5, p["t_mid"])
    # Gold rune trim
    c.rect(9, 10 + bob, 13, 2, p["gold_m"])
    c.rect(9, 20 + bob, 13, 2, p["gold_m"])

    # Glowing Arcane Core
    core_col = p["fx_h"] if atk_wind or atk_hit else p["gold_h"]
    c.ellipse(15.5, 15.5 + bob, 2.6, 2.6, p["fx_m"])
    c.ellipse(15.5, 15.5 + bob, 1.5, 1.5, core_col)

    # Armored head / visor
    c.rect(12, 6 + bob, 7, 4, p["metal_h"])
    c.rect(14, 7 + bob, 4, 2, p["eye"])

    # Twin Shoulder Cannons
    c.rect(7, 7 + bob, 6, 4, p["metal_d"])
    c.rect(18, 8 + bob, 9, 4, p["metal_h"])
    c.rect(20, 9 + bob, 7, 2, p["gold_h"])
    c.rect(18, 15 + bob, 8, 4, p["metal_m"])
    c.rect(20, 16 + bob, 6, 2, p["gold_m"])

    if atk_wind:
        c.ellipse(27, 10 + bob, 2.2, 2.2, p["fx_h"])
        c.ellipse(26, 17 + bob, 2.0, 2.0, p["fx_h"])
    elif atk_hit:
        c.ellipse(28, 10 + bob, 3.4, 3.0, p["fx_m"])
        c.ellipse(28, 10 + bob, 1.8, 1.8, p["fx_h"])
        c.ellipse(27, 17 + bob, 3.0, 2.5, p["fx_m"])
        c.ellipse(27, 17 + bob, 1.5, 1.5, p["fx_h"])


def draw_boss(c: PixelCanvas, p: Dict[str, RGBA], frame: int) -> None:
    """Fire Emblem Dread Sovereign / Dragon Overlord: crown-helm, dragon wings, runeblade."""
    bob = 1 if frame in (1, 3) else 0
    wing = -1 if frame in (0, 2) else 1
    atk_wind = frame == 4
    atk_hit = frame == 5

    c.ground_shadow(16, 29, 11.5, 2.6)

    # Sweeping Dragon Wings
    c.line(11, 13 + bob, 2, 4 + bob + wing, p["cape_d"])
    c.line(11, 15 + bob, 3, 7 + bob + wing, p["cape_m"])
    c.line(12, 17 + bob, 4, 11 + bob + wing, p["cape_h"])
    c.line(12, 19 + bob, 5, 16 + bob + wing, p["cape_d"])

    # Royal tattered cape
    c.rect(7, 14 + bob, 8, 13, p["cape_d"])
    c.rect(8, 15 + bob, 6, 11, p["cape_m"])
    c.rect(9, 16 + bob, 3, 8, p["cape_h"])

    # Armored Sovereign Body
    c.rect(10, 22 + bob, 4, 6 - bob, p["metal_d"])
    c.rect(17, 22 + bob, 4, 6 - bob, p["metal_d"])
    c.rect(10, 11 + bob, 11, 11, p["metal_d"])
    c.rect(11, 12 + bob, 9, 9, p["t_mid"])
    c.rect(12, 13 + bob, 7, 5, p["t_hi"])
    # Gold sovereign chestplate & pauldrons
    c.rect(8, 10 + bob, 5, 5, p["gold_m"])
    c.rect(18, 10 + bob, 5, 5, p["gold_m"])
    c.rect(14, 13 + bob, 3, 5, p["gold_h"])

    # Crowned Horned Helm
    c.rect(12, 4 + bob, 7, 7, p["metal_d"])
    c.rect(13, 5 + bob, 5, 5, p["metal_m"])
    c.line(12, 5 + bob, 9, 1 + bob, p["gold_h"])
    c.line(18, 5 + bob, 21, 1 + bob, p["gold_h"])
    c.rect(14, 3 + bob, 3, 2, p["gold_h"])  # Crown
    c.px(15, 8 + bob, p["eye"])
    c.px(17, 8 + bob, p["eye"])

    # Colossal Runeblade
    if atk_wind:
        c.line(20, 13, 13, 2, p["gold_h"])
        c.line(19, 13, 12, 3, p["fx_h"])
        c.ellipse(13, 3, 2.5, 2.5, p["fx_m"])
    elif atk_hit:
        c.line(19, 15, 30, 14, p["gold_h"])
        c.line(19, 16, 30, 15, p["fx_h"])
        c.line(24, 5, 30, 14, p["fx_m"])
        c.line(26, 6, 31, 15, p["fx_h"])
        c.line(30, 16, 24, 25, p["fx_m"])
    else:
        c.line(20, 18 + bob, 28, 6 + bob, p["metal_h"])
        c.line(21, 18 + bob, 28, 7 + bob, p["gold_h"])
        c.rect(19, 16 + bob, 3, 3, p["gold_m"])


DRAWERS = {
    "melee": draw_melee,
    "ranged": draw_ranged,
    "tank": draw_tank,
    "siege": draw_siege,
    "paladin": draw_paladin,
    "broodmother": draw_broodmother,
    "broodling": draw_broodling,
    "titan": draw_titan,
    "boss": draw_boss,
}


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    frames_per_row = 6
    frame_size = 64
    manifest_assets = []

    for unit_type, drawer in DRAWERS.items():
        sides = (
            ["left", "right", "neutral"] if unit_type == "boss" else ["left", "right"]
        )
        sheet_w = frames_per_row * frame_size
        sheet_h = len(sides) * frame_size
        sheet = Image.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))

        for row_idx, side in enumerate(sides):
            palette = PALETTES[side]
            for frame_idx in range(frames_per_row):
                canvas = PixelCanvas(32)
                drawer(canvas, palette, frame_idx)
                frame_img = canvas.to_image(scale=2)
                sheet.paste(frame_img, (frame_idx * frame_size, row_idx * frame_size))

        out_path = OUT_DIR / f"{unit_type}.png"
        sheet.save(out_path, format="PNG", optimize=True)
        manifest_assets.append(
            {
                "id": f"unit_{unit_type}",
                "path": f"assets/sprites/{unit_type}.png",
                "unit_type": unit_type,
                "frame_size": [frame_size, frame_size],
                "sheet_size": [sheet_w, sheet_h],
                "frames_per_row": frames_per_row,
                "rows": sides,
                "animations": {
                    "walk": {"frames": [0, 1, 2, 3], "fps": 8, "loop": True},
                    "attack": {"frames": [4, 5], "fps": 12, "loop": False},
                },
                "pivot": [0.5, 0.55],
                "filtering": "nearest",
                "source": {
                    "kind": "procedural_authored",
                    "generator": "scripts/generate-sprites.py",
                    "style": "Fire Emblem GBA tactical pixel art",
                },
                "license": "Original / Project-Authored",
                "technical_checks_passed": False,
            }
        )
        print(
            f"Generated {out_path.relative_to(ROOT)} ({sheet_w}x{sheet_h}, rows={sides})"
        )

    manifest = {
        "project": "Triad Front",
        "art_direction": "Fire Emblem GBA Tactical Pixel Art (Royal Blue vs Imperial Crimson vs Sovereign Gold)",
        "assets": manifest_assets,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote manifest: {MANIFEST_PATH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
