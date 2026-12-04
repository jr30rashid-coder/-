#!/usr/bin/env python3
"""Draw the app icons with the standard library only.

PWA install prompts want PNGs at 192 and 512, plus a maskable variant, and
iOS wants a 180px touch icon. There is no build-time image tool in this
repo, so the art is generated here: a ringed planet, a few stars, and the
same navy the UI uses. Run from the repo root:

    python3 scripts/make-icons.py
"""

from __future__ import annotations

import math
import random
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "frontend" / "public" / "icons"

BG_IN = (18, 30, 58)
BG_OUT = (4, 6, 13)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def mix(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[float, float, float]:
    t = max(0.0, min(1.0, t))
    return (lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t))


def shade(base: tuple[float, float, float], factor: float) -> tuple[int, int, int]:
    return tuple(max(0, min(255, int(channel * factor))) for channel in base)  # type: ignore[return-value]


def render(size: int, *, scale: float = 1.0, radius_ratio: float = 0.30) -> bytes:
    """RGBA bytes for one icon, supersampled 3x for smooth edges."""
    ss = 3
    w = h = size * ss
    pixels = [[(0, 0, 0, 255)] * w for _ in range(h)]

    cx, cy = w / 2, h / 2
    planet_r = w * radius_ratio * scale
    planet_cx, planet_cy = cx, cy - h * 0.015 * scale

    # Background: a soft vertical glow, darker at the corners.
    for y in range(h):
        for x in range(w):
            dist = math.hypot((x - cx) / w, (y - cy) / h)
            t = min(1.0, dist * 1.7)
            color = mix(BG_IN, BG_OUT, t)
            pixels[y][x] = (int(color[0]), int(color[1]), int(color[2]), 255)

    # Stars, seeded so every run draws the same sky.
    rng = random.Random(1986)
    for _ in range(int(46 * scale * scale) + 18):
        sx = rng.uniform(0, w)
        sy = rng.uniform(0, h)
        if math.hypot(sx - planet_cx, sy - planet_cy) < planet_r * 1.35:
            continue
        brightness = rng.uniform(0.35, 1.0)
        base = (214, 232, 255)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                px, py = int(sx + dx), int(sy + dy)
                if 0 <= px < w and 0 <= py < h:
                    old = pixels[py][px]
                    alpha = brightness * (0.9 if (dx or dy) else 1.0)
                    pixels[py][px] = (
                        int(lerp(old[0], base[0], alpha)),
                        int(lerp(old[1], base[1], alpha)),
                        int(lerp(old[2], base[2], alpha)),
                        255,
                    )

    # The ring: an ellipse in rotated space, drawn behind the planet first,
    # then again over the lower half so it reads as passing in front.
    ring_angle = math.radians(-18)
    ring_a = planet_r * 1.95
    ring_b = planet_r * 0.62
    ring_thickness = max(1.0, planet_r * 0.10)

    def ring_pixel(x: float, y: float) -> float:
        dx, dy = x - planet_cx, y - planet_cy
        rx = dx * math.cos(ring_angle) + dy * math.sin(ring_angle)
        ry = -dx * math.sin(ring_angle) + dy * math.cos(ring_angle)
        value = (rx / ring_a) ** 2 + (ry / ring_b) ** 2
        edge = abs(value - 1.0) * ring_b * 1.6
        if edge > ring_thickness:
            return 0.0
        return 1.0 - edge / ring_thickness

    ring_color = (126, 200, 255)
    for y in range(h):
        for x in range(w):
            strength = ring_pixel(x, y)
            if strength <= 0:
                continue
            inside_planet = math.hypot(x - planet_cx, y - planet_cy) <= planet_r
            if inside_planet:
                continue
            old = pixels[y][x]
            color = mix((old[0], old[1], old[2]), ring_color, strength * 0.75)
            pixels[y][x] = (int(color[0]), int(color[1]), int(color[2]), 255)

    # The planet: a lit sphere with a warm terminator.
    highlight = (-0.36, -0.42)
    for y in range(int(planet_cy - planet_r) - 1, int(planet_cy + planet_r) + 2):
        for x in range(int(planet_cx - planet_r) - 1, int(planet_cx + planet_r) + 2):
            if not (0 <= x < w and 0 <= y < h):
                continue
            dx = (x - planet_cx) / planet_r
            dy = (y - planet_cy) / planet_r
            dist = math.hypot(dx, dy)
            if dist > 1.0:
                continue
            # Lambert-ish shading from a highlight direction.
            light = max(0.0, 1.0 - math.hypot(dx - highlight[0], dy - highlight[1]) / 1.35)
            base = mix((96, 46, 14), (255, 196, 92), light)
            base = mix(base, (255, 244, 205), max(0.0, light - 0.72) * 2.2)
            edge = 1.0 - max(0.0, (dist - 0.86) / 0.14) * 0.55
            color = shade(base, edge)
            alpha = 1.0 if dist < 0.985 else max(0.0, (1.0 - dist) / 0.015)
            old = pixels[y][x]
            pixels[y][x] = (
                int(lerp(old[0], color[0], alpha)),
                int(lerp(old[1], color[1], alpha)),
                int(lerp(old[2], color[2], alpha)),
                255,
            )

    # Front half of the ring: over the planet, below its centre.
    for y in range(int(planet_cy + planet_r * 0.15), int(planet_cy + ring_b + planet_r)):
        for x in range(int(planet_cx - ring_a - 2), int(planet_cx + ring_a + 2)):
            if not (0 <= x < w and 0 <= y < h):
                continue
            strength = ring_pixel(x, y)
            if strength <= 0:
                continue
            old = pixels[y][x]
            color = mix((old[0], old[1], old[2]), ring_color, strength * 0.85)
            pixels[y][x] = (int(color[0]), int(color[1]), int(color[2]), 255)

    # Downsample.
    out = bytearray()
    for y in range(size):
        out.append(0)  # filter type 0
        for x in range(size):
            r = g = b = 0
            for sy in range(ss):
                for sx in range(ss):
                    pixel = pixels[y * ss + sy][x * ss + sx]
                    r += pixel[0]
                    g += pixel[1]
                    b += pixel[2]
            count = ss * ss
            out.extend((r // count, g // count, b // count, 255))
    return bytes(out)


def write_png(path: Path, size: int, raw: bytes) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
    path.write_bytes(png)
    print(f"{path.relative_to(path.parents[3])}  {size}x{size}  {len(png) // 1024} KB")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    write_png(OUT / "icon-192.png", 192, render(192))
    write_png(OUT / "icon-512.png", 512, render(512))
    # Maskable: the same art pulled inside the 80% safe circle.
    write_png(OUT / "maskable-512.png", 512, render(512, scale=0.76))
    write_png(OUT / "apple-touch-icon.png", 180, render(180, scale=0.92))
    write_png(OUT / "favicon-32.png", 32, render(32, scale=1.05))


if __name__ == "__main__":
    main()
