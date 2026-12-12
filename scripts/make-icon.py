#!/usr/bin/env python3
"""Generate the Rust-GHAC extension icon without third-party libraries."""

import math
import os
import struct
import zlib

SIZE = 256
SS = 3
W = SIZE * SS


def rounded_rect(x, y, size, radius):
    """Return True inside a rounded square (coordinate in [0,size))."""
    if x < 0 or y < 0 or x >= size or y >= size:
        return False
    r = radius
    if x < r and y < r:
        return (x - r) ** 2 + (y - r) ** 2 <= r * r
    if x >= size - r and y < r:
        return (x - (size - r)) ** 2 + (y - r) ** 2 <= r * r
    if x < r and y >= size - r:
        return (x - r) ** 2 + (y - (size - r)) ** 2 <= r * r
    if x >= size - r and y >= size - r:
        return (x - (size - r)) ** 2 + (y - (size - r)) ** 2 <= r * r
    return True


# 5x7 bitmap font for the letters we need.
FONT = {
    "G": ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
    "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "C": ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
}


def render():
    buf = bytearray(W * W * 4)
    cx, cy = 128.0, 96.0
    for py in range(W):
        y = py / SS
        for px in range(W):
            x = px / SS
            idx = (py * W + px) * 4
            if not rounded_rect(x, y, SIZE, 46):
                continue
            # Background: warm dark vertical gradient.
            t = max(0.0, min(1.0, y / SIZE))
            r = int(32 + 26 * (1 - t))
            g = int(17 + 12 * (1 - t))
            b = int(13 + 10 * (1 - t))

            # Subtle diagonal glow behind the gear.
            d = math.hypot(x - 76, y - 66)
            glow = max(0.0, 1.0 - d / 150.0) * 0.35
            r = min(255, int(r + 120 * glow))
            g = min(255, int(g + 42 * glow))
            b = min(255, int(b + 18 * glow))

            # Gear.
            dx = x - cx
            dy = y - cy
            dist = math.hypot(dx, dy)
            angle = math.atan2(dy, dx)
            tooth = max(0.0, math.cos(12 * angle)) ** 5
            outer = 58 + 22 * tooth
            if dist <= outer:
                # Rust orange gradient + rim light.
                shade = 0.72 + 0.28 * max(0.0, 1.0 - (y - (cy - outer)) / (outer * 2))
                if dist > outer - 4:
                    shade *= 0.72
                r = int(206 * shade + 24)
                g = int(75 * shade + 12)
                b = int(38 * shade + 6)
                # Central R.
                if draw_glyph(x, y, "R", 110, cy - 25, 7.2):
                    r, g, b = 255, 238, 230

            # Bottom wordmark GHAC.
            if 184 <= y <= 216:
                # Draw each letter centered.
                total_w = 4 * (5 * 4) + 3 * 4
                start_x = (SIZE - total_w) / 2
                for i, ch in enumerate("GHAC"):
                    gx = start_x + i * (5 * 4 + 4)
                    if draw_glyph(x, y, ch, gx, 184, 4.0):
                        r, g, b = 255, 209, 191
                        break

            # Thin border.
            if x < 3 or y < 3 or x >= SIZE - 3 or y >= SIZE - 3:
                r, g, b = 122, 46, 28

            buf[idx] = max(0, min(255, r))
            buf[idx + 1] = max(0, min(255, g))
            buf[idx + 2] = max(0, min(255, b))
            buf[idx + 3] = 255

    # Downsample with box filter.
    out = bytearray(SIZE * SIZE * 4)
    for y in range(SIZE):
        for x in range(SIZE):
            rr = gg = bb = aa = 0
            for sy in range(SS):
                for sx in range(SS):
                    idx = ((y * SS + sy) * W + (x * SS + sx)) * 4
                    rr += buf[idx]
                    gg += buf[idx + 1]
                    bb += buf[idx + 2]
                    aa += buf[idx + 3]
            idx = (y * SIZE + x) * 4
            out[idx] = rr // (SS * SS)
            out[idx + 1] = gg // (SS * SS)
            out[idx + 2] = bb // (SS * SS)
            out[idx + 3] = aa // (SS * SS)
    return bytes(out)


def draw_glyph(x, y, ch, origin_x, origin_y, scale):
    rows = FONT.get(ch)
    if not rows:
        return False
    col = int((x - origin_x) // scale)
    row = int((y - origin_y) // scale)
    if col < 0 or row < 0 or col >= 5 or row >= 7:
        return False
    return rows[row][col] == "1"


def png(width, height, rgba):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba[y * stride:(y + 1) * stride])
    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    target = os.path.join(root, "icons", "icon.png")
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, "wb") as fh:
        fh.write(png(SIZE, SIZE, render()))
    print("wrote", target)


if __name__ == "__main__":
    main()
