"""Builds castle + world region models and their layout JSON (points of interest in Godot coords).
Outputs (art/models): castle_hall.glb, castle_ceiling.glb, castle_door.glb, obs_orb.glb, portal.glb,
                      world_region.glb, world_layout.json, castle_layout.json
Usage: /opt/bpyenv/bin/python art/blender/build_environment.py [castle|world|props] [--preview]
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402,F401  (load before bmesh/mathutils)
import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.noise import noise as pnoise  # noqa: E402

import dl_lib as L  # noqa: E402

PREVIEW = "--preview" in sys.argv


def gd(v):
    """Blender (x,y,z) -> Godot (x,y,z)."""
    return [round(v[0], 3), round(v[2], 3), round(-v[1], 3)]


def M():
    return {
        "wall": L.mat("StoneWall", (1, 1, 1), 0.85, tex="stone_wall.png", normal="stone_wall_n.png"),
        "floor": L.mat("StoneFloor", (1, 1, 1), 0.7, tex="stone_floor.png", normal="stone_floor_n.png"),
        "wood": L.mat("Wood", (1, 1, 1), 0.75, tex="wood.png", normal="wood_n.png"),
        "carpet": L.mat("Carpet", (1, 1, 1), 0.95, tex="carpet.png", normal="carpet_n.png", normal_strength=0.4),
        "metal": L.mat("Iron", (0.55, 0.55, 0.58), 0.4, 0.9, tex="metal.png", normal="metal_n.png", normal_strength=0.5),
        "gold": L.mat("Gold", (0.85, 0.6, 0.2), 0.28, 1.0),
        "velvet": L.mat("Velvet", (0.4, 0.02, 0.05), 0.9),
        "dark": L.mat("DarkStone", (0.09, 0.08, 0.1), 0.5),
        "flame": L.mat("Flame", (1, 0.5, 0.1), 0.5, 0, (1.0, 0.45, 0.08), 8.0),
        "glass": L.mat("WindowGlow", (0.3, 0.35, 0.8), 0.2, 0, (0.35, 0.45, 1.0), 2.5),
        "orb": L.mat("OrbGlow", (0.5, 0.1, 0.9), 0.1, 0, (0.6, 0.15, 1.0), 6.0),
        "rune": L.mat("RuneGlow", (0.4, 0.1, 0.8), 0.3, 0, (0.55, 0.2, 1.0), 4.0),
        "portal": L.mat("PortalSurface", (0.3, 0.05, 0.6), 0.1, 0, (0.5, 0.1, 1.0), 3.0),
        "grass": L.mat("Grass", (1, 1, 1), 0.95, tex="grass.png", normal="grass_n.png", normal_strength=0.6),
        "dirt": L.mat("Dirt", (1, 1, 1), 0.95, tex="dirt.png", normal="dirt_n.png"),
        "rock": L.mat("Rock", (1, 1, 1), 0.85, tex="rock.png", normal="rock_n.png"),
        "roof": L.mat("RoofTiles", (1, 1, 1), 0.8, tex="roof.png", normal="roof_n.png"),
        "bark": L.mat("Bark", (1, 1, 1), 0.9, tex="bark.png", normal="bark_n.png"),
        "leaf": L.mat("Leaves", (0.16, 0.36, 0.1), 0.8),
        "pine": L.mat("PineNeedles", (0.07, 0.22, 0.1), 0.85),
        "plaster": L.mat("Plaster", (0.7, 0.64, 0.54), 0.92),
        "cwin": L.mat("CottageWindow", (0.35, 0.25, 0.12), 0.3, 0, (1.0, 0.68, 0.32), 0.7),
        "hide": L.mat("Hide", (0.45, 0.32, 0.2), 0.9),
        "water": L.mat("Water", (0.08, 0.2, 0.3), 0.05),
        "cloth": L.mat("BannerCloth", (0.45, 0.03, 0.06), 0.85),
    }


def textured(ob, size):
    L.box_uv(ob, size)
    return ob


# =========================================================================== castle
HALL_W, HALL_Y0, HALL_Y1, HALL_H = 16.0, -6.0, 24.0, 9.0
ANTE_Y0 = -16.0


def wall_run(name, a, b, h, thick, mats, windows=0, door_w=0.0, door_h=0.0):
    """Wall segment from a to b (XY). Optional evenly spaced arched windows or a central doorway."""
    a, b = Vector(a), Vector(b)
    d = b - a
    ln = d.length
    ang = math.atan2(d.y, d.x)
    parts = []
    # build along +X then rotate
    holes = []
    if door_w:
        holes.append((ln / 2 - door_w / 2, ln / 2 + door_w / 2, 0.0, door_h))
    for i in range(windows):
        cx = ln * (i + 1) / (windows + 1)
        holes.append((cx - 0.8, cx + 0.8, 3.0, 6.5))
    # split into solid boxes around holes
    xs = sorted({0.0, ln} | {h0 for h0, _, _, _ in holes} | {h1 for _, h1, _, _ in holes})
    for x0, x1 in zip(xs[:-1], xs[1:]):
        cx = (x0 + x1) / 2
        hole = next((hh for hh in holes if hh[0] <= cx <= hh[1]), None)
        spans = [(0, h)] if not hole else [(0, hole[2]), (hole[3], h)]
        for z0, z1 in spans:
            if z1 - z0 > 0.01:
                parts.append(L.box(name, (x1 - x0, thick, z1 - z0), (cx, 0, (z0 + z1) / 2), mats["wall"]))
    # windows: frame, glow pane, sill
    for h0, h1, z0, z1 in holes:
        cx = (h0 + h1) / 2
        if z0 > 0:
            parts.append(L.box("pane", (h1 - h0, 0.08, z1 - z0), (cx, 0, (z0 + z1) / 2), mats["glass"]))
            parts.append(L.box("sill", (h1 - h0 + 0.4, thick + 0.3, 0.2), (cx, 0, z0 - 0.1), mats["dark"], bevel=0.04))
            parts.append(L.box("mullion", (0.1, 0.16, z1 - z0), (cx, 0, (z0 + z1) / 2), mats["dark"]))
            parts.append(L.box("transom", (h1 - h0, 0.16, 0.1), (cx, 0, z0 + (z1 - z0) * 0.62), mats["dark"]))
        # arch top
        arch = L.torus("arch", (h1 - h0) / 2 + 0.15, 0.2, (cx, 0, z1), mats["dark"], segs=20, ring=6, scale=(1, 1, 1))
        # keep only the upper half: a full ring would hang down into the opening
        abm = bmesh.new()
        abm.from_mesh(arch.data)
        bmesh.ops.delete(abm, geom=[v for v in abm.verts if v.co.y < -1e-4], context="VERTS")
        abm.to_mesh(arch.data)
        abm.free()
        arch.rotation_euler = (math.radians(90), 0, 0)
        arch.scale = (1, 1, thick * 3)
        parts.append(arch)
    # base + cornice trims
    parts.append(L.box("base", (ln, thick + 0.25, 0.5), (ln / 2, 0, 0.25), mats["dark"], bevel=0.05))
    parts.append(L.box("cornice", (ln, thick + 0.35, 0.35), (ln / 2, 0, h - 0.2), mats["dark"], bevel=0.06))
    for p in parts:
        p.location = Vector(p.location)
        L.bake_transform(p)
        p.data.transform(__import__("mathutils").Matrix.Rotation(ang, 4, "Z"))
        p.data.transform(__import__("mathutils").Matrix.Translation((a.x, a.y, 0)))
        L.box_uv(p, 3.0)
    return parts


def pillar(loc, h, mats):
    x, y = loc
    ps = [
        L.box("pbase", (1.3, 1.3, 0.5), (x, y, 0.25), mats["dark"], bevel=0.08),
        L.cylinder("pbase2", 0.62, 0.55, 0.35, (x, y, 0.67), mats["wall"], segs=16),
        L.cylinder("pshaft", 0.48, 0.42, h - 1.8, (x, y, 0.85 + (h - 1.8) / 2), mats["wall"], segs=16),
        L.cylinder("pcap", 0.45, 0.7, 0.5, (x, y, h - 0.7), mats["wall"], segs=16),
        L.box("pcap2", (1.5, 1.5, 0.4), (x, y, h - 0.25), mats["dark"], bevel=0.06),
    ]
    for i in range(3):
        ps.append(L.torus("pring", 0.47 - i * 0.02, 0.05, (x, y, 2.0 + i * 2.2), mats["gold"], segs=20, ring=6))
    for p in ps:
        L.bake_transform(p)
        L.box_uv(p, 2.5)
    return ps


def throne(loc, mats):
    x, y = loc
    ps = []
    ps.append(L.box("dais", (7, 5, 0.6), (x, y, 0.3), mats["dark"], bevel=0.05))
    ps.append(L.box("step", (5, 0.7, 0.3), (x, y - 2.85, 0.15), mats["dark"], bevel=0.04))
    ps.append(L.box("seat", (1.8, 1.4, 0.7), (x, y + 0.2, 0.95), mats["dark"], bevel=0.08))
    ps.append(L.box("cushion", (1.5, 1.2, 0.18), (x, y + 0.1, 1.38), mats["velvet"], bevel=0.07))
    ps.append(L.box("back", (1.8, 0.35, 3.4), (x, y + 0.95, 2.6), mats["dark"], bevel=0.08))
    ps.append(L.box("backvelvet", (1.3, 0.1, 2.2), (x, y + 0.75, 2.4), mats["velvet"], bevel=0.04))
    for side in (-1, 1):
        ps.append(L.box("arm", (0.35, 1.6, 0.35), (x + side * 0.95, y + 0.1, 1.55), mats["dark"], bevel=0.06))
        ps.append(L.sphere("armknob", 0.18, (x + side * 0.95, y - 0.75, 1.62), mats["gold"]))
        ps.append(L.cylinder("spire", 0.18, 0.02, 1.6, (x + side * 0.85, y + 0.95, 4.9), mats["dark"], segs=8))
        # great horns on throne back
        pts, rad = [], []
        for i in range(8):
            t = i / 7
            pts.append(Vector((x + side * (0.6 + 1.1 * math.sin(t * 1.6)), y + 1.0 - 0.3 * t, 3.6 + 1.9 * t - 0.6 * t * t)))
            rad.append(0.22 * (1 - t) + 0.02)
        ps.append(L.tube("thorn", pts, rad, mats["dark"], segs=10))
        ps.append(L.sphere("tipglow", 0.06, tuple(pts[-1]), mats["flame"]))
    ps.append(L.sphere("crestgem", 0.22, (x, y + 0.75, 3.9), mats["orb"], scale=(1, 0.5, 1.4)))
    ps.append(L.torus("crest", 0.32, 0.05, (x, y + 0.77, 3.9), mats["gold"]))
    ps[-1].rotation_euler = (math.radians(90), 0, 0)
    for p in ps:
        L.bake_transform(p)
        L.box_uv(p, 2.0)
    return ps


def torch_sconce(loc, facing, mats):
    """Wall torch. facing = unit XY vector pointing into the room."""
    x, y, z = loc
    fx, fy = facing
    ps = [L.box("plate", (0.3, 0.3, 0.5), (x, y, z), mats["metal"], bevel=0.03),
          L.cylinder("stick", 0.05, 0.07, 0.6, (x + fx * 0.25, y + fy * 0.25, z + 0.2), mats["wood"], segs=8,
                     rot=(fy * 35, -fx * 35, 0)),
          L.cylinder("cup", 0.13, 0.08, 0.2, (x + fx * 0.42, y + fy * 0.42, z + 0.5), mats["metal"], segs=10),
          L.cylinder("flame", 0.12, 0.0, 0.45, (x + fx * 0.42, y + fy * 0.42, z + 0.78), mats["flame"], segs=8)]
    for p in ps:
        L.bake_transform(p)
        L.box_uv(p, 1.0)
    return ps, (x + fx * 0.6, y + fy * 0.6, z + 0.9)


def banner(loc, facing_y, mats):
    x, y, z = loc
    bm = bmesh.new()
    cols, rows = 6, 10
    grid = []
    for j in range(rows + 1):
        row = []
        for i in range(cols + 1):
            u = i / cols - 0.5
            v = j / rows
            px = u * 1.6
            pz = z - v * 4.2
            if j == rows:
                pz -= (0.5 - abs(u)) * 0.8  # pointed tail
            row.append(bm.verts.new((x + px, y + 0.03 * math.sin(i * 1.7 + j), pz)))
        grid.append(row)
    for j in range(rows):
        for i in range(cols):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.03)
    b = L.obj_from_bm("banner", bm, mats["cloth"], smooth=True)
    emblem = L.torus("emblem", 0.35, 0.06, (x, y + facing_y * 0.06, z - 1.7), mats["gold"], segs=20, ring=6)
    emblem.rotation_euler = (math.radians(90), 0, 0)
    horns = []
    for side in (-1, 1):
        horns.append(L.tube("eh", [Vector((x + side * 0.2, y + facing_y * 0.06, z - 1.45)), Vector((x + side * 0.45, y + facing_y * 0.06, z - 1.2)),
                                   Vector((x + side * 0.4, y + facing_y * 0.06, z - 0.95))], [0.06, 0.04, 0.005], mats["gold"], segs=6))
    rod = L.cylinder("rod", 0.05, 0.05, 2.0, (x, y, z + 0.05), mats["gold"], segs=8, rot=(0, 90, 0))
    out = [b, emblem, rod] + horns
    for p in out:
        L.bake_transform(p)
        L.box_uv(p, 1.0)
    return out


def build_castle():
    L.reset()
    mats = M()
    parts = []
    layout = {"torches": [], "braziers": []}
    hx = HALL_W / 2
    # floor + carpet
    fl = L.box("floor", (HALL_W + 2, HALL_Y1 - ANTE_Y0 + 2, 0.4), (0, (HALL_Y1 + ANTE_Y0) / 2, -0.2), mats["floor"])
    parts.append(textured(fl, 4.0))
    cp = L.box("carpet", (3.2, 23.5, 0.04), (0, 8.0, 0.02), mats["carpet"])
    L.bake_transform(cp)
    me = cp.data
    me.uv_layers.new(name="UVMap")
    for poly in me.polygons:  # carpet UV along its length so the pattern runs down the hall
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            me.uv_layers.active.data[li].uv = ((co.x + 1.6) / 3.2, co.y / 3.2)
    parts.append(cp)
    # hall walls
    parts += wall_run("w_e", (hx, HALL_Y0), (hx, HALL_Y1), HALL_H, 1.0, mats, windows=3)
    parts += wall_run("w_w", (-hx, HALL_Y1), (-hx, HALL_Y0), HALL_H, 1.0, mats, windows=3)
    parts += wall_run("w_n", (hx, HALL_Y1), (-hx, HALL_Y1), HALL_H, 1.0, mats, windows=0)
    parts += wall_run("w_s", (-hx, HALL_Y0), (hx, HALL_Y0), HALL_H, 1.0, mats, door_w=3.0, door_h=4.0)
    # antechamber (portal room)
    ax = 6.0
    parts += wall_run("a_e", (ax, ANTE_Y0), (ax, HALL_Y0), 7.0, 1.0, mats, windows=1)
    parts += wall_run("a_w", (-ax, HALL_Y0), (-ax, ANTE_Y0), 7.0, 1.0, mats, windows=1)
    parts += wall_run("a_s", (ax, ANTE_Y0), (-ax, ANTE_Y0), 7.0, 1.0, mats)
    # door frame trim
    for side in (-1, 1):
        parts.append(textured(L.box("jamb", (0.4, 1.3, 4.3), (side * 1.7, HALL_Y0, 2.15), mats["dark"], bevel=0.05), 2))
    parts.append(textured(L.box("lintel", (3.8, 1.3, 0.5), (0, HALL_Y0, 4.25), mats["dark"], bevel=0.05), 2))
    # pillars
    for py in (1.0, 7.5, 14.0):
        for px in (-5.0, 5.0):
            parts += pillar((px, py), HALL_H, mats)
    # throne
    throne_pos = (0, 20.0)
    parts += throne(throne_pos, mats)
    # torches on side walls
    for ty in (-2.0, 4.25, 10.75, 17.0):
        for side in (-1, 1):
            ps, light = torch_sconce((side * (hx - 0.55), ty, 3.2), (-side, 0), mats)
            parts += ps
            layout["torches"].append(gd(light))
    for ty in (-13.0, -8.5):
        for side in (-1, 1):
            ps, light = torch_sconce((side * (ax - 0.55), ty, 3.0), (-side, 0), mats)
            parts += ps
            layout["torches"].append(gd(light))
    # banners behind throne and along north wall
    for bx in (-4.5, 4.5):
        parts += banner((bx, HALL_Y1 - 0.6, 7.5), -1, mats)
    # braziers flanking the carpet near throne
    for bx in (-2.6, 2.6):
        bz = [L.cylinder("bleg", 0.08, 0.05, 1.0, (bx, 16.5, 0.5), mats["metal"], segs=6),
              L.cylinder("bbowl", 0.55, 0.25, 0.35, (bx, 16.5, 1.15), mats["metal"], segs=14),
              L.torus("brim", 0.55, 0.04, (bx, 16.5, 1.32), mats["gold"]),
              L.cylinder("bfire", 0.42, 0.0, 0.8, (bx, 16.5, 1.7), mats["flame"], segs=9)]
        for p in bz:
            L.bake_transform(p)
            L.box_uv(p, 1.0)
        parts += bz
        layout["braziers"].append(gd((bx, 16.5, 2.2)))
    hall = L.merge("castle_hall", parts)
    L.export_glb("castle_hall", [hall])

    # ceiling (separate so the top-down camera can hide it)
    ceil = [textured(L.box("ceiling", (HALL_W + 2, HALL_Y1 - HALL_Y0 + 1, 0.6), (0, (HALL_Y0 + HALL_Y1) / 2, HALL_H + 0.3), mats["wall"]), 4),
            textured(L.box("ceiling2", (2 * ax + 2, HALL_Y0 - ANTE_Y0 + 1, 0.6), (0, (HALL_Y0 + ANTE_Y0) / 2, 7.3), mats["wall"]), 4)]
    for y in range(int(HALL_Y0) + 2, int(HALL_Y1), 4):
        ceil.append(textured(L.box("beam", (HALL_W, 0.6, 0.6), (0, y, HALL_H - 0.3), mats["wood"], bevel=0.05), 2))
    ceil_ob = L.merge("castle_ceiling", ceil)
    L.export_glb("castle_ceiling", [ceil_ob])

    layout.update({
        "spawn": gd((0, 15.5, 0.1)),
        "throne_seat": gd((0, throne_pos[1] + 0.15, 0.6)),
        "door_hinge": gd((-1.5, HALL_Y0, 0.0)),
        "orb": gd((-5.0, 10.75, 0.0)),
        "portal": gd((0, ANTE_Y0 + 1.2, 0.0)),
        "portal_arrive": gd((0, ANTE_Y0 + 4.0, 0.1)),
    })
    return layout, hall


def build_props():
    """Dynamic/interactive props: door, observation orb, portal."""
    L.reset()
    mats = M()
    # door: origin at hinge (left edge), opens around Z. 3m wide x 4m
    ps = [L.box("door", (2.96, 0.18, 3.95), (1.48, 0, 1.98), mats["wood"], bevel=0.02)]
    for z in (0.6, 2.0, 3.4):
        ps.append(L.box("band", (2.9, 0.24, 0.16), (1.48, 0, z), mats["metal"], bevel=0.02))
        for x in (0.2, 0.9, 1.6, 2.3, 2.8):
            ps.append(L.sphere("rivet", 0.04, (x, -0.13, z), mats["metal"]))
            ps.append(L.sphere("rivet", 0.04, (x, 0.13, z), mats["metal"]))
    ps.append(L.torus("ring", 0.13, 0.025, (2.5, -0.17, 1.9), mats["gold"]))
    ps[-1].rotation_euler = (math.radians(90), 0, 0)
    ps.append(L.torus("ring2", 0.13, 0.025, (2.5, 0.17, 1.9), mats["gold"]))
    ps[-1].rotation_euler = (math.radians(90), 0, 0)
    for p in ps:
        L.bake_transform(p)
        L.box_uv(p, 2.0)
    door = L.merge("castle_door", ps)
    L.export_glb("castle_door", [door])

    # observation orb: pedestal + rune ring (static) and separate floating orb node
    L.reset()
    mats = M()
    ps = [L.cylinder("ped0", 1.2, 1.1, 0.25, (0, 0, 0.125), mats["dark"], segs=8),
          L.cylinder("ped1", 0.5, 0.35, 0.9, (0, 0, 0.7), mats["dark"], segs=8),
          L.cylinder("ped2", 0.35, 0.7, 0.3, (0, 0, 1.3), mats["dark"], segs=8),
          L.torus("rim", 0.7, 0.05, (0, 0, 1.46), mats["gold"], segs=24),
          L.torus("runes", 1.05, 0.03, (0, 0, 0.27), mats["rune"], segs=32)]
    for i in range(8):
        a = i * math.pi / 4
        ps.append(L.box("rune", (0.12, 0.3, 0.02), (math.cos(a) * 0.85, math.sin(a) * 0.85, 0.26), mats["rune"], rot=(0, 0, math.degrees(a))))
        ps.append(L.cylinder("claw", 0.06, 0.005, 0.55, (math.cos(a) * 0.62, math.sin(a) * 0.62, 1.68), mats["gold"], segs=6,
                             rot=(math.degrees(-math.sin(a)) * 0.35, math.degrees(math.cos(a)) * 0.35, 0)) if i % 2 == 0 else
                  L.sphere("stud", 0.05, (math.cos(a) * 0.7, math.sin(a) * 0.7, 1.48), mats["gold"]))
    for p in ps:
        L.bake_transform(p)
        L.box_uv(p, 1.0)
    ped = L.merge("Pedestal", ps)
    orb = L.sphere("Orb", 0.42, (0, 0, 2.2), mats["orb"], segs=24, rings=16)
    inner = L.torus("OrbRing", 0.6, 0.03, (0, 0, 2.2), mats["gold"], segs=28)
    inner.rotation_euler = (math.radians(70), 0, 0)
    L.bake_transform(inner)
    orb_group = L.merge("Orb", [orb, inner])
    orb_group.location = (0, 0, 0)
    L.export_glb("obs_orb", [ped, orb_group])

    # portal: stone ring arch with runes + separate surface
    L.reset()
    mats = M()
    ps = []
    R = 2.2
    segs = 14
    for i in range(segs):
        a0 = math.pi * i / segs
        a1 = math.pi * (i + 1) / segs
        am = (a0 + a1) / 2
        cx, cz = math.cos(am) * R, math.sin(am) * R + 2.0
        blk = L.box("stone", (0.6, 0.9, 2 * R * math.sin(math.pi / segs / 2) * 2 + 0.05), (cx, 0, cz), mats["wall"], bevel=0.05,
                    rot=(0, -math.degrees(am) + 90 - 90, 0))
        blk.rotation_euler = (0, -am, 0)
        ps.append(blk)
        if i % 3 == 1:
            ps.append(L.box("glyph", (0.25, 0.95, 0.25), (cx * 0.98, 0, cz), mats["rune"], rot=(0, -math.degrees(am), 0)))
    for side in (-1, 1):
        ps.append(L.box("leg", (0.75, 1.0, 2.1), (side * R, 0, 1.05), mats["wall"], bevel=0.05))
        ps.append(L.box("foot", (1.2, 1.4, 0.4), (side * R, 0, 0.2), mats["dark"], bevel=0.05))
        ps.append(L.cylinder("obelisk", 0.25, 0.02, 1.8, (side * (R + 1.0), 0, 0.9), mats["dark"], segs=4))
        ps.append(L.sphere("oglow", 0.12, (side * (R + 1.0), 0, 1.9), mats["rune"]))
    ps.append(L.box("base", (2 * R + 1.8, 1.8, 0.2), (0, 0, 0.1), mats["dark"], bevel=0.04))
    ps.append(L.sphere("keystone", 0.3, (0, -0.4, 2.0 + R + 0.1), mats["orb"], scale=(1, 0.5, 1.2)))
    for p in ps:
        L.bake_transform(p)
        L.box_uv(p, 2.0)
    ring = L.merge("PortalFrame", ps)
    bm = bmesh.new()
    verts = [bm.verts.new((0, 0, 2.0))]
    for i in range(33):
        a = math.pi * i / 32
        verts.append(bm.verts.new((math.cos(a) * (R - 0.3), 0, 2.0 + math.sin(a) * (R - 0.3))))
    rim = [bm.verts.new((R - 0.3, 0, 0.2)), bm.verts.new((-(R - 0.3), 0, 0.2))]
    for i in range(1, 33):
        bm.faces.new((verts[0], verts[i], verts[i + 1]))
    bm.faces.new((verts[0], rim[0], verts[1]))
    bm.faces.new((verts[0], verts[33], rim[1]))
    bm.faces.new((verts[0], rim[1], rim[0]))
    surf = L.obj_from_bm("PortalSurface", bm, mats["portal"])
    me = surf.data
    me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            me.uv_layers.active.data[li].uv = (co.x / (2 * R) + 0.5, (co.z - 0.2) / (2 * R))
    L.export_glb("portal", [ring, surf])


# =========================================================================== world
WORLD = 70.0  # half size


def height(x, y):
    r = math.hypot(x, y)
    h = 1.2 * pnoise(Vector((x * 0.035, y * 0.035, 0.3))) + 0.4 * pnoise(Vector((x * 0.11, y * 0.11, 1.7)))
    edge = max(0.0, min(1.0, (r - 50) / 16))
    h += edge * edge * 22 + edge * 6 * pnoise(Vector((x * 0.08, y * 0.08, 5.0)))
    for (cx, cy, rad) in FLATS:
        d = math.hypot(x - cx, y - cy)
        if d < rad + 6:
            k = max(0.0, min(1.0, (d - rad) / 6))
            k = k * k * (3 - 2 * k)
            h = h * k + FLAT_H * (1 - k)
    return h


FLAT_H = 0.0
VILLAGE = (0.0, 0.0)
CAMP = (30.0, 32.0)
PORTAL = (0.0, -38.0)
FLATS = [(VILLAGE[0], VILLAGE[1], 15.0), (CAMP[0], CAMP[1], 8.0), (PORTAL[0], PORTAL[1], 6.0)]
PATH = [Vector((0, -38)), Vector((0, -22)), Vector((-2, -10)), Vector((0, 0)), Vector((8, 10)), Vector((18, 20)), Vector((28, 30))]


def path_dist(x, y):
    p = Vector((x, y))
    best = 1e9
    for a, b in zip(PATH[:-1], PATH[1:]):
        ab = b - a
        t = max(0, min(1, (p - a).dot(ab) / ab.length_squared))
        best = min(best, (a + ab * t - p).length)
    return best


def terrain(mats):
    n = 100
    step = 2 * WORLD / n
    bm = bmesh.new()
    grid = []
    for j in range(n + 1):
        row = []
        for i in range(n + 1):
            x = -WORLD + i * step
            y = -WORLD + j * step
            row.append(bm.verts.new((x, y, height(x, y))))
        grid.append(row)
    for j in range(n):
        for i in range(n):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    ob = L.obj_from_bm("terrain", bm, mats["grass"], smooth=True)
    ob.data.materials.append(mats["dirt"])
    ob.data.materials.append(mats["rock"])
    for p in ob.data.polygons:
        c = p.center
        if p.normal.z < 0.8:
            p.material_index = 2
        elif path_dist(c.x, c.y) < 2.0 or math.hypot(c.x - CAMP[0], c.y - CAMP[1]) < 6 or math.hypot(c.x, c.y) < 4.5:
            p.material_index = 1
    L.box_uv(ob, 4.0)
    # flatten UVs on top faces to world XY (box_uv already does this for upward faces)
    return ob


def pine(loc, s, mats):
    x, y = loc
    z = height(x, y)
    ps = [L.cylinder("trunk", 0.22 * s, 0.12 * s, 3.0 * s, (x, y, z + 1.5 * s), mats["bark"], segs=8)]
    for k, (r, hz) in enumerate(((2.0, 2.0), (1.6, 3.3), (1.15, 4.5), (0.7, 5.6))):
        c = L.cylinder("cone", r * s, 0.05, 2.0 * s, (x, y, z + hz * s + 1.0 * s), mats["pine"], segs=9, smooth=False)
        rng = random.Random(int(x * 13 + y * 7 + k))
        for v in c.data.vertices:
            if v.co.z < 0:
                v.co.x *= 1 + rng.uniform(-0.12, 0.12)
                v.co.y *= 1 + rng.uniform(-0.12, 0.12)
                v.co.z += rng.uniform(-0.15, 0.1)
        ps.append(c)
    return ps


def oak(loc, s, mats):
    x, y = loc
    z = height(x, y)
    rng = random.Random(int(x * 31 + y * 17))
    ps = [L.cylinder("trunk", 0.35 * s, 0.22 * s, 3.2 * s, (x, y, z + 1.6 * s), mats["bark"], segs=9)]
    for k in range(3):
        a = k * 2.1 + rng.uniform(0, 1)
        ps.append(L.tube("branch", [Vector((x, y, z + 2.6 * s)), Vector((x + math.cos(a) * 1.0 * s, y + math.sin(a) * 1.0 * s, z + 3.6 * s))],
                         [0.16 * s, 0.07 * s], mats["bark"], segs=6))
    for k in range(6):
        a = rng.uniform(0, 6.28)
        rr = rng.uniform(0.4, 1.4) * s
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=rng.uniform(1.1, 1.6) * s)
        for v in bm.verts:
            v.co *= 1 + 0.18 * pnoise(v.co * 1.3 + Vector((x, y, k)))
        c = L.obj_from_bm("leaf", bm, mats["leaf"], smooth=False)
        c.location = (x + math.cos(a) * rr, y + math.sin(a) * rr, z + (3.8 + rng.uniform(0, 1.2)) * s)
        ps.append(c)
    return ps


def rock(loc, s, mats, seed):
    x, y = loc
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in bm.verts:
        v.co *= 1 + 0.35 * pnoise(v.co * 1.1 + Vector((seed, 0, 0)))
        v.co.z *= 0.65
    ob = L.obj_from_bm("rock", bm, mats["rock"], smooth=True, sharp_angle=35)
    ob.scale = (s, s * 0.8, s)
    ob.location = (x, y, height(x, y) + 0.2 * s)
    ob.rotation_euler = (0, 0, seed)
    return [ob]


def cottage(loc, rot_deg, mats):
    x, y = loc
    z = height(x, y)
    w, d, h = 6.0, 4.5, 3.0
    ps = [L.box("found", (w + 0.4, d + 0.4, 0.8), (0, 0, 0.2), mats["wall"], bevel=0.05),
          L.box("walls", (w, d, h), (0, 0, 0.6 + h / 2), mats["plaster"])]
    # timber frame
    for sx in (-1, 1):
        for sy in (-1, 1):
            ps.append(L.box("post", (0.25, 0.25, h), (sx * (w / 2 - 0.05), sy * (d / 2 - 0.05), 0.6 + h / 2), mats["wood"]))
    for zz in (0.7, 0.6 + h):
        ps.append(L.box("beamx", (w + 0.1, d + 0.1, 0.22), (0, 0, zz), mats["wood"]))
    # diagonal braces on the back wall only (the front has the door and window); a stud on the front
    for xx in (-1.6, 1.6):
        ps.append(L.box("brace", (0.18, 0.2, 2.6), (xx, d / 2 + 0.02, 0.6 + h / 2), mats["wood"], rot=(0, 40 if xx > 0 else -40, 0)))
    ps.append(L.box("stud", (0.2, 0.2, h), (0.05, -d / 2 - 0.02, 0.6 + h / 2), mats["wood"]))
    # gables
    for sy in (-1, 1):
        bm = bmesh.new()
        v = [bm.verts.new((-w / 2, sy * d / 2, 0.6 + h)), bm.verts.new((w / 2, sy * d / 2, 0.6 + h)), bm.verts.new((0, sy * d / 2, 0.6 + h + 2.2))]
        bm.faces.new(v if sy < 0 else list(reversed(v)))
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.15)
        ps.append(L.obj_from_bm("gable", bm, mats["plaster"]))
    # roof (two slabs)
    rl = math.hypot(w / 2 + 0.6, 2.2 + 0.4)
    ang = math.degrees(math.atan2(2.2 + 0.4, w / 2 + 0.6))
    for sx in (-1, 1):
        ps.append(L.box("roof", (rl, d + 1.2, 0.22), (sx * (w / 4 + 0.05), 0, 0.6 + h + 1.05), mats["roof"], rot=(0, -sx * ang, 0)))
    ps.append(L.box("ridge", (0.3, d + 1.3, 0.3), (0, 0, 0.6 + h + 2.25), mats["wood"], rot=(0, 45, 0)))
    ps.append(L.box("chimney", (0.8, 0.8, 3.0), (1.6, 0.8, 0.6 + h + 1.3), mats["wall"], bevel=0.03))
    # door + windows (front faces -Y)
    ps.append(L.box("door", (1.1, 0.12, 2.0), (-1.2, -d / 2 - 0.05, 1.6), mats["wood"], bevel=0.02))
    ps.append(L.sphere("knob", 0.05, (-0.8, -d / 2 - 0.13, 1.6), mats["metal"]))
    for wx in (1.2,):
        ps.append(L.box("win", (1.0, 0.1, 0.9), (wx, -d / 2 - 0.04, 2.2), mats["cwin"]))
        ps.append(L.box("winframe", (1.2, 0.14, 0.12), (wx, -d / 2 - 0.06, 1.72), mats["wood"]))
        ps.append(L.box("shutter", (0.5, 0.08, 1.0), (wx - 0.8, -d / 2 - 0.08, 2.2), mats["wood"]))
        ps.append(L.box("shutter", (0.5, 0.08, 1.0), (wx + 0.8, -d / 2 - 0.08, 2.2), mats["wood"]))
    for sx in (-1, 1):
        ps.append(L.box("sidewin", (0.1, 1.0, 0.9), (sx * (w / 2 + 0.03), 0, 2.2), mats["cwin"]))
        ps.append(L.box("sidewinframe", (0.14, 1.2, 0.12), (sx * (w / 2 + 0.05), 0, 1.72), mats["wood"]))
    ps.append(L.box("step", (1.5, 0.8, 0.3), (-1.2, -d / 2 - 0.5, 0.45), mats["wall"], bevel=0.04))
    import mathutils
    T = mathutils.Matrix.Translation((x, y, z)) @ mathutils.Matrix.Rotation(math.radians(rot_deg), 4, "Z")
    for p in ps:
        L.bake_transform(p)
        p.data.transform(T)
        L.box_uv(p, 2.0)
    # door position in world for layout (front -Y rotated)
    door_local = mathutils.Vector((-1.2, -d / 2 - 1.2, 0))
    door_w = T @ door_local
    return ps, (door_w.x, door_w.y, height(door_w.x, door_w.y))


def build_world():
    L.reset()
    mats = M()
    random.seed(3)
    layout = {"trees": [], "rest_spots": [], "wander": [], "camp": None}
    ter = terrain(mats)
    L.export_glb("world_terrain", [ter])

    L.reset()
    mats = M()
    parts = []
    # village houses around the square
    houses = [((-9, 4), 200), ((8, -5), 20), ((-7, -9), 135), ((10, 8), -60)]
    for (hx, hy), rot in houses:
        ps, door = cottage((hx, hy), rot, mats)
        parts += ps
        layout["rest_spots"].append(gd(door))
    # well in the square
    wx, wy = 1.5, 1.5
    wz = height(wx, wy)
    well = [L.cylinder("wellwall", 1.0, 1.0, 1.0, (wx, wy, wz + 0.5), mats["wall"], segs=14, cap=False),
            L.cylinder("water", 0.85, 0.85, 0.05, (wx, wy, wz + 0.6), mats["water"], segs=14),
            L.torus("wellrim", 1.0, 0.12, (wx, wy, wz + 1.0), mats["wall"], segs=16, ring=6)]
    for s in (-1, 1):
        well.append(L.box("wpost", (0.15, 0.15, 2.0), (wx + s * 0.95, wy, wz + 1.5), mats["wood"]))
    well.append(L.box("wroof", (2.6, 1.4, 0.12), (wx, wy - 0.4, wz + 2.6), mats["roof"], rot=(30, 0, 0)))
    well.append(L.box("wroof", (2.6, 1.4, 0.12), (wx, wy + 0.4, wz + 2.6), mats["roof"], rot=(-30, 0, 0)))
    well.append(L.cylinder("crank", 0.06, 0.06, 2.1, (wx, wy, wz + 2.0), mats["wood"], rot=(0, 90, 0)))
    parts += well
    layout["wander"].append(gd((wx + 2.0, wy - 1.5, wz)))
    # fences around a field
    for i in range(8):
        fx = -14 + i * 2.0
        fy = 13.0
        parts.append(L.box("rail", (2.0, 0.1, 0.12), (fx + 1, fy, height(fx + 1, fy) + 0.8), mats["wood"]))
        parts.append(L.box("rail", (2.0, 0.1, 0.12), (fx + 1, fy, height(fx + 1, fy) + 0.45), mats["wood"]))
        parts.append(L.box("fpost", (0.16, 0.16, 1.1), (fx, fy, height(fx, fy) + 0.5), mats["wood"]))
    # wood pile + chopping stump (work spot)
    sx_, sy_ = -4.5, -3.0
    parts.append(L.cylinder("stump", 0.5, 0.55, 0.7, (sx_, sy_, height(sx_, sy_) + 0.3), mats["bark"], segs=12))
    for i in range(6):
        parts.append(L.cylinder("log", 0.18, 0.18, 1.6, (sx_ - 1.6, sy_ + 0.4 * (i % 3) - 0.4, height(sx_, sy_) + 0.2 + 0.35 * (i // 3)), mats["bark"], segs=8, rot=(90, 0, 0)))
    layout["work"] = gd((sx_, sy_ - 1.0, height(sx_, sy_)))
    # trees: forest ring + scattered
    rng = random.Random(11)
    placed = []
    attempts = 0
    while len(placed) < 70 and attempts < 2000:
        attempts += 1
        a = rng.uniform(0, 6.283)
        r = rng.uniform(16, 52)
        x, y = math.cos(a) * r, math.sin(a) * r
        if path_dist(x, y) < 4 or math.hypot(x - CAMP[0], y - CAMP[1]) < 10 or math.hypot(x - PORTAL[0], y - PORTAL[1]) < 8:
            continue
        if any(math.hypot(x - px, y - py) < 4.5 for px, py in placed):
            continue
        placed.append((x, y))
        s = rng.uniform(0.85, 1.35)
        parts += (pine if rng.random() < 0.55 else oak)((x, y), s, mats)
        if r < 30:
            layout["trees"].append(gd((x, y, height(x, y))))
    layout["tree_colliders"] = [gd((x, y, height(x, y))) for x, y in placed]
    # rocks
    for i in range(22):
        a = rng.uniform(0, 6.283)
        r = rng.uniform(12, 55)
        x, y = math.cos(a) * r, math.sin(a) * r
        if path_dist(x, y) < 3:
            continue
        parts += rock((x, y), rng.uniform(0.5, 1.8), mats, i)
    # goblin camp: tents, totem, campfire
    cx, cy = CAMP
    cz = height(cx, cy)
    for k in range(3):
        a = k * 2.1 + 0.4
        tx, ty = cx + math.cos(a) * 5, cy + math.sin(a) * 5
        tent = L.cylinder("tent", 2.0, 0.05, 3.0, (tx, ty, cz + 1.5), mats["hide"], segs=7, smooth=False)
        for v in tent.data.vertices:
            v.co.z += 0.1 * math.sin(v.co.x * 4)
        parts.append(tent)
        for kk in range(3):
            aa = kk * 2.1
            parts.append(L.cylinder("pole", 0.05, 0.03, 3.8, (tx + math.cos(aa) * 0.2, ty + math.sin(aa) * 0.2, cz + 2.0), mats["wood"], segs=5,
                                    rot=(math.degrees(math.sin(aa)) * 0.12, -math.degrees(math.cos(aa)) * 0.12, 0)))
    parts.append(L.cylinder("totem", 0.3, 0.25, 3.5, (cx - 2.5, cy + 1.5, cz + 1.75), mats["bark"], segs=8))
    parts.append(L.sphere("skull", 0.35, (cx - 2.5, cy + 1.7, cz + 3.6), L.mat("Bone", (0.85, 0.8, 0.68), 0.6), scale=(1, 1.1, 0.9)))
    for k in range(8):
        a = k * math.pi / 4
        parts.append(L.sphere("firestone", 0.25, (cx + math.cos(a) * 0.9, cy + math.sin(a) * 0.9, cz + 0.1), mats["rock"], scale=(1, 1, 0.6)))
    for k in range(4):
        parts.append(L.cylinder("firelog", 0.1, 0.1, 1.4, (cx, cy, cz + 0.2), mats["bark"], segs=6, rot=(90, 0, 45 * k)))
    parts.append(L.cylinder("campfire", 0.6, 0.0, 1.2, (cx, cy, cz + 0.8), mats["flame"], segs=7))
    layout["camp"] = gd((cx, cy, cz))
    layout["campfire_light"] = gd((cx, cy, cz + 1.5))
    # village wander points
    for (px, py) in ((-3, 3), (4, -2), (-2, -6), (6, 4), (-10, -2), (2, 9), (-6, 9)):
        layout["wander"].append(gd((px, py, height(px, py))))
    layout["portal"] = gd((PORTAL[0], PORTAL[1], height(*PORTAL)))
    layout["portal_arrive"] = gd((PORTAL[0], PORTAL[1] + 4, height(PORTAL[0], PORTAL[1] + 4)))
    layout["village"] = gd((0, 0, height(0, 0)))
    for p in parts:
        L.bake_transform(p)
        if not p.data.uv_layers:
            L.box_uv(p, 2.0)
    props = L.merge("world_props", parts)
    L.export_glb("world_props", [props])
    return layout


def save_layout(name, data):
    path = os.path.join(L.MODELS, name + ".json")
    with open(path, "w") as f:
        json.dump(data, f, indent=1)
    print("layout", path)


if __name__ == "__main__":
    what = [a for a in sys.argv[1:] if not a.startswith("--")] or ["castle", "props", "world"]
    if "castle" in what:
        lay, hall = build_castle()
        save_layout("castle_layout", lay)
        if PREVIEW:
            L.preview("castle_hall", target=(0, 6, 2), dist=30, elev=35, azim=200, lens=28, samples=16, size=720)
    if "props" in what:
        build_props()
    if "world" in what:
        save_layout("world_layout", build_world())
