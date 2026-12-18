#!/usr/bin/env python3
"""Paint a soft storybook grass tile. Board cells stay readable; blooms sit near the rim."""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "resources" / "textures" / "grass_cell.png"
SIZE = 256


def clamp(value: float) -> int:
    return max(0, min(255, int(value + 0.5)))


def smooth(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def fade_hash(x: int, y: int) -> float:
    n = (x * 374761393 + y * 668265263) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def noise(x: float, y: float) -> float:
    x0, y0 = math.floor(x), math.floor(y)
    tx, ty = smooth(x - x0), smooth(y - y0)
    a = fade_hash(x0, y0)
    b = fade_hash(x0 + 1, y0)
    c = fade_hash(x0, y0 + 1)
    d = fade_hash(x0 + 1, y0 + 1)
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty


def fbm(x: float, y: float) -> float:
    value = 0.0
    amp = 0.55
    freq = 1.0
    for _ in range(4):
        value += noise(x * freq, y * freq) * amp
        freq *= 2.05
        amp *= 0.5
    return value


def write_png(path: Path, width: int, height: int, pixels: bytearray) -> None:
    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(pixels[y * stride : (y + 1) * stride])

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    path.write_bytes(png)


def blend(buf: bytearray, x: int, y: int, color: tuple[int, int, int, int]) -> None:
    if x < 0 or y < 0 or x >= SIZE or y >= SIZE:
        return
    i = (y * SIZE + x) * 4
    sr, sg, sb, sa = color
    if sa <= 0:
        return
    dr, dg, db, da = buf[i], buf[i + 1], buf[i + 2], buf[i + 3]
    a = sa / 255
    out_a = sa + da * (1 - a)
    if out_a <= 0:
        return
    buf[i] = clamp((sr * sa + dr * da * (1 - a)) / out_a)
    buf[i + 1] = clamp((sg * sa + dg * da * (1 - a)) / out_a)
    buf[i + 2] = clamp((sb * sa + db * da * (1 - a)) / out_a)
    buf[i + 3] = clamp(out_a)


def disc(buf: bytearray, cx: float, cy: float, radius: float, color: tuple[int, int, int, int]) -> None:
    r = int(radius) + 1
    for y in range(int(cy - r), int(cy + r) + 1):
        for x in range(int(cx - r), int(cx + r) + 1):
            d = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
            if d <= radius:
                cover = color[3]
            elif d <= radius + 1:
                cover = int(color[3] * (radius + 1 - d))
            else:
                continue
            blend(buf, x, y, (color[0], color[1], color[2], cover))


def ellipse(buf: bytearray, cx: float, cy: float, rx: float, ry: float, color: tuple[int, int, int, int]) -> None:
    for y in range(int(cy - ry - 1), int(cy + ry + 2)):
        for x in range(int(cx - rx - 1), int(cx + rx + 2)):
            nx = (x + 0.5 - cx) / max(0.1, rx)
            ny = (y + 0.5 - cy) / max(0.1, ry)
            d = math.hypot(nx, ny)
            if d <= 1:
                cover = color[3]
            elif d <= 1.15:
                cover = int(color[3] * (1.15 - d) / 0.15)
            else:
                continue
            blend(buf, x, y, (color[0], color[1], color[2], max(0, cover)))


def main() -> None:
    buf = bytearray(SIZE * SIZE * 4)
    for y in range(SIZE):
        for x in range(SIZE):
            nx, ny = x / SIZE, y / SIZE
            field = fbm(nx * 3.2 + 2, ny * 3.2 + 5)
            sun = 0.55 + 0.45 * (1 - ny * 0.65) * (0.75 + 0.25 * math.cos(nx * 3.1))
            light = max(0.0, min(1.0, field * 0.72 + sun * 0.38))
            # Warm yellow-green into fresh meadow green.
            r = 168 + light * 62 - (1 - light) * 28
            g = 196 + light * 42
            b = 92 + light * 36 - ny * 10
            # Soft shade pockets, never dark enough to hide a sheep.
            shade = noise(nx * 7 + 1.2, ny * 7 + 0.4)
            if shade > 0.72:
                r -= 16
                g -= 8
            i = (y * SIZE + x) * 4
            buf[i : i + 4] = bytes((clamp(r), clamp(g), clamp(b), 255))

    # Soft tufts. The middle of the tile stays quieter so a sheep face still reads.
    for k in range(110):
        px = fade_hash(k, 3) * SIZE
        py = fade_hash(k, 9) * SIZE
        center = math.hypot(px - SIZE / 2, py - SIZE / 2) / (SIZE * 0.72)
        if center < 0.38 and fade_hash(k, 4) > 0.55:
            continue
        blades = 4 + int(fade_hash(k, 8) * 3)
        tall = 8 + fade_hash(k, 5) * 7
        for blade in range(blades):
            lean = (blade - (blades - 1) / 2) * 1.7 + (fade_hash(k + blade, 6) - 0.5) * 2
            tone = fade_hash(k + blade, 7)
            if tone < 0.33:
                color = (78, 156, 62, 170)
            elif tone < 0.66:
                color = (112, 186, 74, 160)
            else:
                color = (198, 224, 120, 140)
            height = tall * (0.75 + 0.25 * fade_hash(blade, k))
            for t in range(int(height)):
                bend = lean * (t / height) ** 1.2
                x = int(px + bend)
                y = int(py - t)
                blend(buf, x, y, color)
                if t > height * 0.45:
                    blend(buf, x + 1, y, (color[0], color[1], color[2], color[3] // 3))

    def flower(cx: float, cy: float, petal: tuple[int, int, int], scale: float = 1) -> None:
        for angle in range(6):
            theta = angle * math.pi / 3
            ellipse(
                buf,
                cx + math.cos(theta) * 6 * scale,
                cy + math.sin(theta) * 6 * scale,
                4.2 * scale,
                3.1 * scale,
                (*petal, 230),
            )
        disc(buf, cx, cy, 3.1 * scale, (255, 214, 96, 255))
        disc(buf, cx - 1, cy - 1, 1.2 * scale, (255, 244, 200, 220))

    def clover(cx: float, cy: float) -> None:
        for dx, dy in ((-3.2, -1), (3.2, -1), (0, 3.4)):
            disc(buf, cx + dx, cy + dy, 3.3, (72, 168, 78, 235))
            disc(buf, cx + dx - 0.6, cy + dy - 0.8, 1.2, (186, 230, 150, 180))
        blend(buf, int(cx), int(cy), (48, 120, 54, 255))

    def mushroom(cx: float, cy: float) -> None:
        ellipse(buf, cx, cy + 3, 2.2, 4.2, (244, 224, 196, 255))
        ellipse(buf, cx, cy - 2, 7.2, 5.2, (232, 92, 96, 255))
        disc(buf, cx - 2.4, cy - 2.6, 1.15, (255, 236, 220, 230))
        disc(buf, cx + 2.2, cy - 1.4, 0.9, (255, 236, 220, 210))

    # Blooms live near the edges so the flock stays easy to read.
    flower(36, 40, (255, 250, 245))
    flower(214, 48, (255, 168, 186), 0.92)
    flower(28, 214, (255, 214, 102), 0.86)
    flower(196, 188, (255, 186, 214), 0.8)
    clover(168, 34)
    clover(48, 150)
    clover(210, 230)
    mushroom(128, 228)
    mushroom(232, 132)

    # A few pale clovers of light, like sun on the lawn.
    for cx, cy, radius in ((70, 80, 18), (180, 120, 22), (90, 190, 14)):
        disc(buf, cx, cy, radius, (255, 255, 230, 28))

    write_png(OUT, SIZE, SIZE, buf)
    print(OUT, OUT.stat().st_size)


if __name__ == "__main__":
    main()
