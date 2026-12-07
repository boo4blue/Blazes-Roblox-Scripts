"""Procedural, seamlessly tiling textures (albedo + normal map) -> art/textures/*.png
Usage: /opt/bpyenv/bin/python art/blender/gen_textures.py
"""
import os

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "textures")
N = 512
rng = np.random.default_rng(7)


def noise(scale, octaves=4, seed=0):
    """Tileable value noise via wrapped bilinear upsampling of random grids."""
    r = np.random.default_rng(seed)
    out = np.zeros((N, N))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        g = max(2, int(scale * 2 ** o))
        grid = r.random((g, g))
        x = np.linspace(0, g, N, endpoint=False)
        i0 = np.floor(x).astype(int) % g
        i1 = (i0 + 1) % g
        f = x - np.floor(x)
        f = f * f * (3 - 2 * f)
        a = grid[i0][:, i0] * (1 - f)[None, :] + grid[i0][:, i1] * f[None, :]
        b = grid[i1][:, i0] * (1 - f)[None, :] + grid[i1][:, i1] * f[None, :]
        out += amp * (a * (1 - f)[:, None] + b * f[:, None])
        tot += amp
        amp *= 0.5
    return out / tot


def normal_from_height(h, strength=4.0):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)


def save(name, rgb, h, strength=4.0):
    os.makedirs(OUT, exist_ok=True)
    Image.fromarray(np.clip(rgb * 255, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name + ".png"))
    Image.fromarray(normal_from_height(h, strength)).save(os.path.join(OUT, name + "_n.png"))
    print("texture", name)


def colorize(t, c0, c1):
    c0, c1 = np.array(c0), np.array(c1)
    return c0[None, None] * (1 - t[..., None]) + c1[None, None] * t[..., None]


def bricks(rows, cols, mortar, jitter, seed, stagger=True):
    y, x = np.mgrid[0:N, 0:N] / N
    ry = y * rows
    row = np.floor(ry).astype(int)
    off = np.where(row % 2 == 1, 0.5, 0.0) if stagger else 0.0
    rx = (x * cols + off) % cols
    col = np.floor(rx).astype(int)
    fy, fx = ry - row, rx - col
    edge = np.minimum(np.minimum(fx, 1 - fx) / cols * N / N * cols, np.minimum(fy, 1 - fy))
    d = np.minimum(np.minimum(fx, 1 - fx) * (N / cols), np.minimum(fy, 1 - fy) * (N / rows))
    r = np.random.default_rng(seed)
    tone = r.random((rows, cols + 1))
    shade = tone[row % rows, col % (cols + 1)]
    m = np.clip(d / (mortar * N / 64), 0, 1)  # 0 at mortar, 1 inside brick
    bevel = np.clip(d / (jitter * N / 64), 0, 1)
    return m, bevel, shade


def stone_wall():
    m, bevel, shade = bricks(8, 4, 1.0, 5.0, 1)
    n = noise(8, 5, 11)
    h = bevel ** 0.6 * (0.8 + 0.2 * n) * m
    t = np.clip(0.35 + 0.35 * shade + 0.3 * (n - 0.5), 0, 1)
    rgb = colorize(t, (0.22, 0.2, 0.22), (0.47, 0.44, 0.45))
    rgb = rgb * (0.55 + 0.45 * m[..., None])
    moss = np.clip((noise(3, 4, 5) - 0.62) * 4, 0, 1) * (1 - m * 0.6)
    rgb = rgb * (1 - moss[..., None] * 0.5) + np.array([0.12, 0.18, 0.08]) * moss[..., None] * 0.5
    save("stone_wall", rgb, h, 6)


def stone_floor():
    m, bevel, shade = bricks(4, 4, 0.8, 6.0, 2, stagger=False)
    n = noise(10, 5, 21)
    cracks = np.clip(1 - np.abs(noise(6, 3, 22) - 0.5) * 40, 0, 1) * 0.6
    h = bevel ** 0.5 * m * (0.85 + 0.15 * n) - cracks * 0.15
    t = np.clip(0.3 + 0.4 * shade + 0.3 * (n - 0.5), 0, 1)
    rgb = colorize(t, (0.16, 0.14, 0.16), (0.36, 0.33, 0.35)) * (0.5 + 0.5 * m[..., None]) * (1 - cracks[..., None] * 0.5)
    save("stone_floor", rgb, h, 6)


def wood():
    y, x = np.mgrid[0:N, 0:N] / N
    planks = 6
    p = np.floor(x * planks).astype(int)
    fx = x * planks - p
    gap = np.clip(np.minimum(fx, 1 - fx) * N / planks / 2.5, 0, 1)
    r = np.random.default_rng(3)
    tone = r.random(planks + 1)[p]
    grain = noise(2, 5, 31)
    rings = np.sin((y * 40 + grain * 12 + p * 3.1) * np.pi) * 0.5 + 0.5
    t = np.clip(0.35 + 0.25 * tone + 0.25 * rings * 0.6 + 0.2 * (noise(16, 3, 32) - 0.5), 0, 1)
    rgb = colorize(t, (0.2, 0.11, 0.05), (0.48, 0.3, 0.15)) * (0.45 + 0.55 * gap[..., None])
    h = gap * (0.9 + 0.1 * rings)
    save("wood", rgb, h, 5)


def grass():
    n1 = noise(4, 6, 41)
    blades = noise(64, 2, 42)
    t = np.clip(0.35 + 0.5 * (n1 - 0.5) + 0.4 * (blades - 0.5), 0, 1)
    rgb = colorize(t, (0.13, 0.25, 0.06), (0.36, 0.55, 0.16))
    flowers = (noise(48, 1, 43) > 0.86) & (noise(6, 2, 44) > 0.55)
    rgb[flowers] = rgb[flowers] * 0.3 + np.array([0.85, 0.8, 0.35]) * 0.7
    save("grass", rgb, blades * 0.6 + n1 * 0.4, 3)


def dirt():
    n1 = noise(6, 6, 51)
    pebbles = np.clip((noise(40, 2, 52) - 0.62) * 6, 0, 1)
    t = np.clip(0.4 + 0.5 * (n1 - 0.5), 0, 1)
    rgb = colorize(t, (0.24, 0.16, 0.09), (0.45, 0.33, 0.2))
    rgb = rgb * (1 - pebbles[..., None] * 0.4) + pebbles[..., None] * np.array([0.5, 0.47, 0.42]) * 0.4
    save("dirt", rgb, n1 * 0.5 + pebbles * 0.5, 4)


def roof():
    m, bevel, shade = bricks(10, 8, 0.6, 3.0, 61)
    y = (np.mgrid[0:N, 0:N][0] / N * 10) % 1.0
    slope = 1 - y  # each shingle row overlaps the next
    n = noise(12, 3, 62)
    h = slope * 0.7 * m + bevel * 0.3
    t = np.clip(0.3 + 0.4 * shade + 0.3 * (n - 0.5), 0, 1)
    rgb = colorize(t, (0.28, 0.08, 0.05), (0.55, 0.2, 0.12)) * (0.4 + 0.6 * (0.5 + 0.5 * slope)[..., None]) * (0.5 + 0.5 * m[..., None])
    save("roof", rgb, h, 6)


def bark():
    y, x = np.mgrid[0:N, 0:N] / N
    n = noise(3, 5, 71)
    ridges = np.abs(np.sin((x * 9 + n * 2.5) * np.pi))
    h = ridges ** 0.5 * (0.7 + 0.3 * noise(20, 3, 72))
    rgb = colorize(np.clip(h * 0.8, 0, 1), (0.12, 0.08, 0.05), (0.38, 0.27, 0.18))
    save("bark", rgb, h, 6)


def carpet():
    y, x = np.mgrid[0:N, 0:N] / N
    border = (np.abs(x - 0.5) > 0.40)
    stripe = (np.abs(x - 0.5) > 0.36) & (np.abs(x - 0.5) < 0.38)
    diamond = (np.abs(((x - 0.5) * 4) % 1 - 0.5) + np.abs((y * 4) % 1 - 0.5)) < 0.18
    fib = noise(128, 1, 81)
    rgb = np.zeros((N, N, 3)) + np.array([0.42, 0.04, 0.06])
    rgb[border] = (0.18, 0.02, 0.03)
    rgb[stripe | (diamond & (np.abs(x - 0.5) < 0.3))] = (0.78, 0.56, 0.2)
    rgb *= (0.85 + 0.3 * (fib - 0.5))[..., None]
    save("carpet", rgb, fib * 0.3, 2)


def metal():
    n = noise(20, 4, 91)
    scratches = np.clip(1 - np.abs(noise(2, 6, 92) - 0.5) * 60, 0, 1)
    rgb = colorize(np.clip(0.5 + 0.4 * (n - 0.5) + scratches * 0.3, 0, 1), (0.25, 0.25, 0.27), (0.6, 0.6, 0.63))
    save("metal", rgb, n * 0.3 + scratches * 0.2, 2)


def rock():
    n = noise(4, 7, 101)
    strata = np.sin((np.mgrid[0:N, 0:N][0] / N * 14 + n * 4) * np.pi) * 0.5 + 0.5
    h = n * 0.7 + strata * 0.3
    rgb = colorize(np.clip(h, 0, 1), (0.25, 0.24, 0.24), (0.55, 0.53, 0.5))
    lich = np.clip((noise(8, 3, 102) - 0.66) * 5, 0, 1)
    rgb = rgb * (1 - lich[..., None] * 0.5) + lich[..., None] * np.array([0.35, 0.4, 0.18]) * 0.5
    save("rock", rgb, h, 7)


if __name__ == "__main__":
    for f in (stone_wall, stone_floor, wood, grass, dirt, roof, bark, carpet, metal, rock):
        f()
