"""Builds rigged, animated characters -> art/models/{demon_lord,adventurer,goblin}.glb
Usage: /opt/bpyenv/bin/python art/blender/build_characters.py [--preview]
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402,F401  (must load before mathutils)
from mathutils import Vector  # noqa: E402

import dl_lib as L  # noqa: E402

PREVIEW = "--preview" in sys.argv


def S(v, sx, sz):
    return (v[0] * sx, v[1] * sx, v[2] * sz)


def body_skeleton(sx, sz, torso=1.0, limb=1.0, belly=1.0, under=None):
    """Vertex skeleton + radii for the Skin modifier. Returns verts, edges, radii."""
    t, l = torso, limb
    pts = [
        ((0, 0, 0.92), (0.15 * t, 0.11 * t * belly)),     # 0 pelvis (root)
        ((0, 0.005, 1.12), (0.135 * t, 0.1 * t * belly)), # 1 waist
        ((0, 0, 1.34), (0.17 * t, 0.115 * t)),            # 2 chest
        ((0, 0, 1.5), (0.19 * t, 0.1 * t)),               # 3 shoulders line
        ((0, 0, 1.6), (0.055, 0.055)),                    # 4 neck
        ((-0.19, 0, 1.48), (0.06 * l, 0.06 * l)),         # 5 shoulder L
        ((-0.31, 0, 1.25), (0.045 * l, 0.045 * l)),       # 6 elbow L
        ((-0.4, 0.02, 1.03), (0.036 * l, 0.033 * l)),     # 7 wrist L
        ((0.19, 0, 1.48), (0.06 * l, 0.06 * l)),          # 8 shoulder R
        ((0.31, 0, 1.25), (0.045 * l, 0.045 * l)),        # 9 elbow R
        ((0.4, 0.02, 1.03), (0.036 * l, 0.033 * l)),      # 10 wrist R
        ((-0.1, 0, 0.86), (0.085 * l, 0.085 * l)),        # 11 hip L
        ((-0.11, 0.01, 0.52), (0.06 * l, 0.06 * l)),      # 12 knee L
        ((-0.11, -0.01, 0.11), (0.042 * l, 0.042 * l)),   # 13 ankle L
        ((0.1, 0, 0.86), (0.085 * l, 0.085 * l)),         # 14 hip R
        ((0.11, 0.01, 0.52), (0.06 * l, 0.06 * l)),       # 15 knee R
        ((0.11, -0.01, 0.11), (0.042 * l, 0.042 * l)),    # 16 ankle R
    ]
    edges = [(0, 1), (1, 2), (2, 3), (3, 4), (3, 5), (5, 6), (6, 7), (3, 8), (8, 9), (9, 10),
             (0, 11), (11, 12), (12, 13), (0, 14), (14, 15), (15, 16)]
    verts = [S(p, sx, sz) for p, _ in pts]
    under = under or {}
    radii = [(r[0] * sx * under.get(i, 1.0), r[1] * sx * under.get(i, 1.0)) for i, (_, r) in enumerate(pts)]
    return verts, edges, radii


# Skin under clothing is shrunk so garments never z-fight with it. Keys = skeleton vertex index.
UNDER_CLOTHES = {
    "adventurer": {0: 0.8, 1: 0.8, 2: 0.82, 3: 0.82, 5: 0.78, 8: 0.78, 11: 0.78, 12: 0.8, 14: 0.78, 15: 0.8, 13: 0.85, 16: 0.85},
    "demon_lord": {0: 0.75, 1: 0.75, 2: 0.78, 3: 0.8, 11: 0.75, 12: 0.75, 13: 0.8, 14: 0.75, 15: 0.75, 16: 0.8, 6: 0.9, 7: 0.85, 9: 0.9, 10: 0.85},
    "goblin": {0: 0.85, 11: 0.85, 14: 0.85},
}


def limb_wrap(name, a, b, ra, rb, material, segs=12):
    """Clothing/armour sleeve between two points."""
    pts = [Vector(a).lerp(Vector(b), i / 4) for i in range(5)]
    radii = [ra + (rb - ra) * i / 4 for i in range(5)]
    return L.tube(name, pts, radii, material, segs=segs)


def pivot_rotate(ob, pivot, deg_x):
    """Rotate an object around a pivot about the X axis (tilt weapons forward/down)."""
    from mathutils import Matrix
    R = Matrix.Rotation(math.radians(deg_x), 3, "X")
    pv = Vector(pivot)
    ob.location = pv + R @ (Vector(ob.location) - pv)
    ob.rotation_euler = (R @ ob.rotation_euler.to_matrix()).to_euler()


def hand(name, loc, side, sx, mat):
    h = L.sphere(name, 0.05 * sx, loc, mat, scale=(0.75, 0.9, 1.25))
    thumb = L.sphere(name + "_t", 0.022 * sx, (loc[0] + 0.03 * side * -1 * sx, loc[1] + 0.035 * sx, loc[2] + 0.01),
                     mat, scale=(1, 1, 1.5))
    return [h, thumb]


def foot(name, ankle, sx, mat, boot=None):
    a = Vector(ankle)
    h = a.z + 0.03
    f = L.box(name, (0.1 * sx, 0.24 * sx, 0.07 * sx), (a.x, a.y + 0.06 * sx, 0.035 * sx), boot or mat, bevel=0.025 * sx)
    ank = L.cylinder(name + "_ank", 0.05 * sx, 0.045 * sx, h, (a.x, a.y, h / 2), boot or mat, segs=12)
    return [f, ank]


def build_humanoid(kind):
    L.reset()
    if kind == "demon_lord":
        sx, sz = 1.08, 1.12
    elif kind == "goblin":
        sx, sz = 0.78, 0.72
    else:
        sx, sz = 1.0, 1.0
    bones = L.scaled_bones(sx, sz)
    arm = L.armature(kind + "_rig", bones)

    def B(name):
        for n, h, t, _ in bones:
            if n == name:
                return Vector(h), Vector(t)

    parts = []  # (object, rigid_bone or None, only_bones or None)
    head_c = Vector((0, 0.01, 1.76 * sz))

    if kind == "demon_lord":
        skin = L.mat("DL_Skin", (0.36, 0.3, 0.42), 0.55)
        armor = L.mat("DL_Armor", (0.06, 0.055, 0.07), 0.35, 0.85)
        trim = L.mat("DL_Gold", (0.85, 0.6, 0.2), 0.3, 1.0)
        cloth = L.mat("DL_Cape", (0.32, 0.02, 0.05), 0.75)
        cloth_in = L.mat("DL_CapeInner", (0.08, 0.0, 0.02), 0.8)
        horn = L.mat("DL_Horn", (0.12, 0.1, 0.1), 0.45, 0.1)
        horn_tip = L.mat("DL_HornTip", (0.55, 0.08, 0.05), 0.4, 0.0, (1.0, 0.15, 0.05), 1.5)
        eye = L.mat("DL_Eye", (1, 0.1, 0.05), 0.2, 0, (1.0, 0.12, 0.04), 6.0)
        hair = L.mat("DL_Hair", (0.03, 0.03, 0.04), 0.5)
        gem = L.mat("DL_Gem", (0.6, 0.0, 0.05), 0.1, 0.0, (1.0, 0.05, 0.1), 4.0)
        legs_m, torso_m, boot_m = armor, armor, armor
        bodyw = dict(torso=1.15, limb=1.12)
    elif kind == "goblin":
        skin = L.mat("GB_Skin", (0.28, 0.45, 0.16), 0.6)
        cloth = L.mat("GB_Cloth", (0.35, 0.22, 0.12), 0.9)
        leather = L.mat("GB_Leather", (0.2, 0.12, 0.07), 0.7)
        eye = L.mat("GB_Eye", (1, 0.85, 0.1), 0.2, 0, (1, 0.8, 0.1), 2.0)
        wood = L.mat("GB_Club", (0.3, 0.18, 0.09), 0.85)
        spike = L.mat("GB_Spike", (0.5, 0.5, 0.52), 0.35, 0.9)
        legs_m, torso_m, boot_m = skin, skin, leather
        bodyw = dict(torso=1.05, limb=1.2, belly=1.25)
    else:
        skin = L.mat("AV_Skin", (0.78, 0.55, 0.4), 0.55)
        tunic = L.mat("AV_Tunic", (0.16, 0.38, 0.22), 0.8)
        pants = L.mat("AV_Pants", (0.25, 0.2, 0.16), 0.85)
        leather = L.mat("AV_Leather", (0.32, 0.18, 0.09), 0.6)
        steel = L.mat("AV_Steel", (0.75, 0.75, 0.78), 0.25, 1.0)
        hair = L.mat("AV_Hair", (0.28, 0.15, 0.06), 0.6)
        eye = L.mat("AV_Eye", (0.05, 0.05, 0.06), 0.15)
        legs_m, torso_m, boot_m = pants, tunic, leather
        bodyw = dict(torso=1.0, limb=1.0)

    # ---- body (skin), clothing layers over it
    v, e, r = body_skeleton(sx, sz, under=UNDER_CLOTHES.get(kind), **bodyw)
    body = L.skin_body(kind + "_body", v, e, r, skin)
    parts.append((body, None, None))

    # head
    if kind == "goblin":
        head = L.sphere("head", 0.17 * sx, head_c + Vector((0, 0.02, -0.04)), skin, scale=(1.05, 1.0, 0.95), segs=20, rings=14)
    else:
        head = L.sphere("head", 0.125 * sx, head_c, skin, scale=(0.92, 1.0, 1.12), segs=20, rings=14)
    parts.append((head, "head", None))
    jaw = L.sphere("jaw", 0.09 * sx, head_c + Vector((0, 0.035, -0.08 * sz)), skin, scale=(0.95, 0.9, 0.8))
    parts.append((jaw, "head", None))
    nose_len = 0.06 if kind == "goblin" else 0.03
    nose = L.cylinder("nose", 0.022 * sx, 0.008, nose_len * sx, head_c + Vector((0, (0.12 if kind != "goblin" else 0.17) * sx, -0.01)),
                      skin, segs=8, rot=(-80, 0, 0))
    parts.append((nose, "head", None))
    # eyes
    ey = (0.105 if kind != "goblin" else 0.14) * sx
    ez = head_c.z + 0.02
    for side in (-1, 1):
        er = (0.022 if kind != "goblin" else 0.032) * sx
        eo = L.sphere("eye", er, (side * 0.045 * sx * (1.3 if kind == "goblin" else 1), head_c.y + ey, ez), eye, scale=(1.2, 0.6, 0.9))
        parts.append((eo, "head", None))
        brow_m = hair if kind != "goblin" else skin
        brow = L.box("brow", (0.055 * sx, 0.02 * sx, 0.014 * sx),
                     (side * 0.046 * sx, head_c.y + ey + 0.005, ez + 0.038 * sx), brow_m, bevel=0.005,
                     rot=(0, side * (-18 if kind == "demon_lord" else -6), 0))
        parts.append((brow, "head", None))
        # ears
        if kind == "goblin":
            ear = L.tube("ear", [head_c + Vector((side * 0.15 * sx, 0, 0.0)), head_c + Vector((side * 0.28 * sx, -0.03, 0.06)),
                                 head_c + Vector((side * 0.38 * sx, -0.06, 0.12))], [0.05 * sx, 0.035 * sx, 0.004], skin, segs=8)
            ear.scale = (1, 0.45, 1)
        else:
            ear = L.sphere("ear", 0.03 * sx, (side * 0.115 * sx, head_c.y - 0.005, ez - 0.01), skin, scale=(0.4, 0.8, 1.2))
            if kind == "demon_lord":
                ear = L.tube("ear", [Vector((side * 0.105 * sx, head_c.y, ez - 0.02)), Vector((side * 0.16 * sx, head_c.y - 0.03, ez + 0.03)),
                                     Vector((side * 0.19 * sx, head_c.y - 0.05, ez + 0.08))], [0.03, 0.018, 0.003], skin, segs=8)
                ear.scale = (1, 0.5, 1)
        parts.append((ear, "head", None))

    # ---- kind specific gear
    sh_l, el_l = B("upper_arm.L")
    sh_r, el_r = B("upper_arm.R")
    _, wr_l = B("forearm.L")
    _, wr_r = B("forearm.R")
    hip_l, kn_l = B("thigh.L")
    hip_r, kn_r = B("thigh.R")
    _, an_l = B("shin.L")
    _, an_r = B("shin.R")

    for side, wr, nm in ((-1, wr_l, "L"), (1, wr_r, "R")):
        for h in hand("hand" + nm, wr + Vector((0.015 * side, 0.01, -0.06 * sz)), side, sx, skin if kind != "demon_lord" else armor):
            parts.append((h, "hand." + nm, None))
    for an, nm in ((an_l, "L"), (an_r, "R")):
        for f in foot("foot" + nm, an, sx, skin, boot_m):
            parts.append((f, "foot." + nm, None))

    if kind == "demon_lord":
        # armour torso shell
        shell = L.skin_body("shell", [S((0, 0, 0.98), sx, sz), S((0, 0.01, 1.14), sx, sz), S((0, 0.01, 1.34), sx, sz), S((0, 0, 1.5), sx, sz)],
                            [(0, 1), (1, 2), (2, 3)], [(0.19 * sx, 0.14 * sx), (0.165 * sx, 0.13 * sx), (0.205 * sx, 0.145 * sx), (0.215 * sx, 0.12 * sx)], armor)
        parts.append((shell, None, ["hips", "spine", "chest"]))
        parts.append((L.torus("belt", 0.19 * sx, 0.025 * sx, (0, 0.005, 1.0 * sz), trim, scale=(1, 0.78, 1)), "hips", None))
        parts.append((L.torus("collar", 0.13 * sx, 0.03 * sx, (0, 0, 1.53 * sz), trim, scale=(1.1, 0.85, 1)), "chest", None))
        g = L.sphere("gem", 0.04 * sx, (0, 0.15 * sx, 1.36 * sz), gem, scale=(1, 0.5, 1.3))
        parts.append((g, "chest", None))
        # chest plate ridges
        for zz in (1.24, 1.42):
            parts.append((L.torus("ridge", 0.18 * sx, 0.012, (0, 0.012, zz * sz), trim, scale=(1.08, 0.78, 1)), "chest" if zz > 1.3 else "spine", None))
        # pauldrons with spikes
        for side, sh, nm in ((-1, sh_l, "L"), (1, sh_r, "R")):
            p = L.sphere("pauldron" + nm, 0.12 * sx, sh + Vector((side * 0.035, 0, 0.04)), armor, scale=(1.15, 1.05, 0.75), segs=18, rings=10)
            parts.append((p, "upper_arm." + nm, None))
            rim = L.torus("prim" + nm, 0.115 * sx, 0.015, sh + Vector((side * 0.035, 0, 0.0)), trim, scale=(1.15, 1.05, 1))
            parts.append((rim, "upper_arm." + nm, None))
            for i, (dy, ln) in enumerate(((-0.04, 0.16), (0.04, 0.12))):
                base = sh + Vector((side * 0.09, dy, 0.1))
                sp = L.tube("spike", [base, base + Vector((side * 0.06, 0, 0.06)), base + Vector((side * 0.09, 0, ln))], [0.035, 0.02, 0.002], armor, segs=8)
                parts.append((sp, "upper_arm." + nm, None))
        # gauntlets + greaves
        for nm, a, b in (("L", el_l, wr_l), ("R", el_r, wr_r)):
            parts.append((limb_wrap("gaunt" + nm, a.lerp(b, 0.3), b, 0.056 * sx, 0.05 * sx, armor), None, ["forearm." + nm]))
            parts.append((L.torus("cuff" + nm, 0.05 * sx, 0.012, a.lerp(b, 0.3), trim), "forearm." + nm, None))
        for nm, a, b in (("L", kn_l, an_l), ("R", kn_r, an_r)):
            parts.append((limb_wrap("greave" + nm, a, b + Vector((0, 0, 0.04)), 0.07 * sx, 0.055 * sx, armor), None, ["shin." + nm]))
            kp = L.sphere("knee" + nm, 0.06 * sx, a + Vector((0, 0.04, 0)), trim, scale=(1, 0.8, 1))
            parts.append((kp, "shin." + nm, None))
        for nm, a, b in (("L", hip_l, kn_l), ("R", hip_r, kn_r)):
            parts.append((limb_wrap("tasset" + nm, a + Vector((0, 0, 0.05)), a.lerp(b, 0.55), 0.1 * sx, 0.085 * sx, armor), None, ["thigh." + nm, "hips"]))
        # armoured fauld (skirt plates) hiding the hip joint
        fauld = L.tube("fauld", [Vector((0, 0.005, 1.02 * sz)), Vector((0, 0.005, 0.9 * sz)), Vector((0, 0.005, 0.8 * sz))],
                       [0.19 * sx, 0.205 * sx, 0.215 * sx], armor, segs=16)
        fauld.scale = (1, 0.8, 1)
        parts.append((fauld, None, ["hips", "thigh.L", "thigh.R"]))
        parts.append((L.torus("fauldrim", 0.215 * sx, 0.012, (0, 0.005, 0.8 * sz), trim, scale=(1, 0.8, 1)), None, ["hips", "thigh.L", "thigh.R"]))
        # long hair down the back
        hb = L.tube("hair", [head_c + Vector((0, -0.02, 0.1)), head_c + Vector((0, -0.1, 0.0)), head_c + Vector((0, -0.12, -0.2)),
                             head_c + Vector((0, -0.13, -0.42))], [0.115 * sx, 0.12 * sx, 0.1 * sx, 0.03], hair, segs=14)
        hb.scale = (1.0, 0.6, 1)
        parts.append((hb, None, ["head", "neck", "chest"]))
        cap = L.sphere("haircap", 0.135 * sx, head_c + Vector((0, -0.012, 0.03)), hair, scale=(0.95, 1.02, 1.0), segs=20, rings=12)
        parts.append((cap, "head", None))
        # horns: big sweeping ram-like, glowing tips
        for side in (-1, 1):
            pts, rad = [], []
            n = 9
            for i in range(n):
                t = i / (n - 1)
                a = t * math.radians(200)
                x = side * (0.08 + 0.1 * t + 0.05 * math.sin(a))
                y = -0.02 - 0.16 * math.sin(a * 0.7) + 0.05 * t
                z = 0.08 + 0.17 * math.sin(a * 0.55) + 0.12 * t
                pts.append(head_c + Vector((x * sx, y * sx, z * sz)))
                rad.append((0.042 * (1 - t) + 0.004) * sx)
            h1 = L.tube("horn", pts[:7], rad[:7], horn, segs=10, cap_end=True)
            h2 = L.tube("horntip", pts[6:], rad[6:], horn_tip, segs=10)
            parts.append((h1, "head", None))
            parts.append((h2, "head", None))
            # ridges on horns
            for i in range(1, 6):
                parts.append((L.torus("hr", rad[i] * 1.02, 0.006, pts[i], horn, segs=12, ring=6), "head", None))
                parts[-1][0].rotation_euler = (pts[i + 1] - pts[i - 1]).to_track_quat("Z", "Y").to_euler()
        # cape: curved sheet from shoulders to calves, double-sided by thickness
        import bmesh
        bm = bmesh.new()
        cols, rows = 9, 10
        grid = []
        for j in range(rows + 1):
            v_ = j / rows
            z = (1.52 - 1.27 * v_) * sz
            row = []
            for i in range(cols + 1):
                u = i / cols - 0.5
                w = (0.26 + 0.2 * v_) * sx
                x = u * 2 * w
                y = (-0.14 - 0.08 * v_ - 0.05 * math.cos(u * math.pi) * (0.5 + v_)) * sx
                wave = 0.025 * math.sin(i * 1.3 + j * 0.7) * v_
                row.append(bm.verts.new((x, y + wave, z)))
            grid.append(row)
        for j in range(rows):
            for i in range(cols):
                bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.015)
        cape = L.obj_from_bm("cape", bm, cloth, smooth=True)
        cape.data.materials.append(cloth_in)
        for p in cape.data.polygons:
            if p.normal.y > 0.3:
                p.material_index = 1
        parts.append((cape, None, ["chest", "spine", "hips"]))
        # sword-less: demon lord fights with claws/magic; add a clawed gauntlet tip
        for side, wr, nm in ((-1, wr_l, "L"), (1, wr_r, "R")):
            for k in range(3):
                base = wr + Vector((side * 0.01 + (k - 1) * 0.022 * side, 0.03, -0.1 * sz))
                c = L.tube("claw", [base, base + Vector((0, 0.03, -0.04)), base + Vector((0, 0.05, -0.06))], [0.012, 0.008, 0.001], trim, segs=6)
                parts.append((c, "hand." + nm, None))

    elif kind == "adventurer":
        tun = L.skin_body("tunic", [S((0, 0, 0.72), sx, sz), S((0, 0, 0.9), sx, sz), S((0, 0.005, 1.12), sx, sz), S((0, 0, 1.34), sx, sz), S((0, 0, 1.5), sx, sz)],
                          [(0, 1), (1, 2), (2, 3), (3, 4)],
                          [(0.2 * sx, 0.16 * sx), (0.17 * sx, 0.13 * sx), (0.145 * sx, 0.11 * sx), (0.18 * sx, 0.125 * sx), (0.2 * sx, 0.11 * sx)], tunic)
        parts.append((tun, None, ["hips", "spine", "chest", "thigh.L", "thigh.R"]))
        parts.append((L.torus("belt", 0.155 * sx, 0.022, (0, 0.004, 0.97 * sz), leather, scale=(1.05, 0.82, 1)), "hips", None))
        parts.append((L.box("buckle", (0.06, 0.02, 0.045), (0, 0.13, 0.97 * sz), steel, bevel=0.006), "hips", None))
        # strap across chest
        strap = L.tube("strap", [Vector((0.17, 0.08, 1.48)), Vector((0.0, 0.135, 1.27)), Vector((-0.16, 0.1, 1.05))], [0.018, 0.018, 0.018], leather, segs=6)
        strap.scale = (1, 1, 1)
        parts.append((strap, None, ["chest", "spine"]))
        # sleeves
        for nm, a, b in (("L", sh_l, el_l), ("R", sh_r, el_r)):
            parts.append((limb_wrap("sleeve" + nm, a, a.lerp(b, 0.8), 0.072, 0.056, tunic), None, ["upper_arm." + nm, "chest"]))
        for nm, a, b in (("L", el_l, wr_l), ("R", el_r, wr_r)):
            parts.append((limb_wrap("bracer" + nm, a.lerp(b, 0.4), b, 0.05, 0.043, leather), None, ["forearm." + nm]))
        for nm, a, b in (("L", hip_l, kn_l), ("R", hip_r, kn_r)):
            parts.append((limb_wrap("pant" + nm, a, b, 0.095, 0.066, pants), None, ["thigh." + nm, "hips"]))
        for nm, a, b in (("L", kn_l, an_l), ("R", kn_r, an_r)):
            parts.append((limb_wrap("boot" + nm, a.lerp(b, 0.35), b + Vector((0, 0, 0.02)), 0.066, 0.052, leather), None, ["shin." + nm]))
            parts.append((L.torus("bootcuff" + nm, 0.07, 0.016, a.lerp(b, 0.35), leather), "shin." + nm, None))
        # hair: cap + fringe tufts
        cap = L.sphere("hair", 0.135, head_c + Vector((0, -0.015, 0.035)), hair, scale=(0.97, 1.03, 0.95), segs=20, rings=12)
        parts.append((cap, "head", None))
        for i, (x, z, ln) in enumerate(((-0.07, 0.07, 0.07), (-0.025, 0.09, 0.09), (0.025, 0.09, 0.08), (0.07, 0.07, 0.065))):
            base = head_c + Vector((x, 0.09, z))
            tuft = L.tube("tuft", [base, base + Vector((x * 0.3, 0.035, -ln * 0.5)), base + Vector((x * 0.5, 0.04, -ln))], [0.03, 0.02, 0.003], hair, segs=6)
            parts.append((tuft, "head", None))
        for side in (-1, 1):
            base = head_c + Vector((side * 0.11, -0.01, 0.02))
            parts.append((L.tube("side", [base, base + Vector((side * 0.02, 0, -0.06)), base + Vector((side * 0.01, -0.01, -0.12))], [0.035, 0.025, 0.004], hair, segs=6), "head", None))
        # sword in right hand
        hp = wr_r + Vector((0.02, 0.02, -0.07))
        grip = L.cylinder("grip", 0.016, 0.016, 0.14, hp, leather, segs=8)
        guard = L.box("guard", (0.03, 0.16, 0.025), hp + Vector((0, 0.0, 0.0)) + Vector((0, 0.09, 0)), steel, bevel=0.008)
        grip.rotation_euler = (math.radians(90), 0, 0)
        grip.location = hp + Vector((0, 0.03, 0))
        blade = L.box("blade", (0.012, 0.7, 0.05), hp + Vector((0, 0.45, 0)), steel, bevel=0.005)
        tip = L.cylinder("tip", 0.035, 0.001, 0.08, hp + Vector((0, 0.84, 0)), steel, segs=4, rot=(-90, 0, 0))
        tip.scale = (0.35, 1, 1)
        pommel = L.sphere("pommel", 0.026, hp + Vector((0, -0.05, 0)), steel)
        guard.location = hp + Vector((0, 0.1, 0))
        for o in (grip, guard, blade, tip, pommel):
            pivot_rotate(o, hp, -40)
            parts.append((o, "hand.R", None))
        # small round shield on left forearm
        sh = L.cylinder("shield", 0.2, 0.2, 0.03, el_l.lerp(wr_l, 0.5) + Vector((-0.06, 0.02, 0)), L.mat("AV_ShieldWood", (0.42, 0.26, 0.12), 0.8), segs=20, rot=(0, 90, 0))
        boss = L.sphere("boss", 0.05, el_l.lerp(wr_l, 0.5) + Vector((-0.085, 0.02, 0)), steel, scale=(0.6, 1, 1))
        rim = L.torus("srim", 0.2, 0.014, el_l.lerp(wr_l, 0.5) + Vector((-0.07, 0.02, 0)), steel, segs=28)
        rim.rotation_euler = (0, math.radians(90), 0)
        for o in (sh, boss, rim):
            parts.append((o, "forearm.L", None))

    else:  # goblin
        loin = L.skin_body("loin", [S((0, 0, 0.7), sx, sz), S((0, 0, 0.92), sx, sz)], [(0, 1)], [(0.17 * sx, 0.14 * sx), (0.165 * sx, 0.14 * sx)], cloth)
        parts.append((loin, None, ["hips", "thigh.L", "thigh.R"]))
        parts.append((L.torus("rope", 0.16 * sx, 0.015, (0, 0, 0.9 * sz), leather, scale=(1.05, 0.9, 1)), "hips", None))
        for nm, a, b in (("L", el_l, wr_l), ("R", el_r, wr_r)):
            parts.append((limb_wrap("wrap" + nm, a.lerp(b, 0.5), b, 0.04, 0.036, leather), None, ["forearm." + nm]))
        # shoulder pad
        parts.append((L.sphere("pad", 0.09, sh_l + Vector((-0.02, 0, 0.03)), leather, scale=(1.1, 1, 0.7)), "upper_arm.L", None))
        # teeth
        for side in (-1, 1):
            tooth = L.cylinder("tooth", 0.012, 0.001, 0.035, head_c + Vector((side * 0.04, 0.12, -0.1)), L.mat("GB_Tooth", (0.9, 0.85, 0.7), 0.4), segs=6, rot=(180, 0, 0))
            parts.append((tooth, "head", None))
        # spiked club in right hand
        hp = wr_r + Vector((0.02, 0.02, -0.07))
        club = L.cylinder("club", 0.025, 0.06, 0.55, hp + Vector((0, 0.3, 0)), wood, segs=10, rot=(-90, 0, 0))
        pivot_rotate(club, hp, -50)
        parts.append((club, "hand.R", None))
        for i in range(6):
            a = i * math.pi / 3
            base = hp + Vector((math.cos(a) * 0.05, 0.45 + (i % 2) * 0.08, math.sin(a) * 0.05))
            sp = L.tube("spk", [base, base + Vector((math.cos(a) * 0.04, 0, math.sin(a) * 0.04))], [0.012, 0.001], spike, segs=5)
            pivot_rotate(sp, hp, -50)
            parts.append((sp, "hand.R", None))

    # ---- weights + merge
    objs = []
    for ob, rigid, only in parts:
        L.bake_transform(ob)
        L.auto_weight(ob, bones, only=only, rigid=rigid)
        objs.append(ob)
    mesh = L.merge(kind, objs)
    L.bind(mesh, arm)
    L.humanoid_actions(arm, {"demon_lord": "heavy", "goblin": "goblin"}.get(kind, "normal"))
    print(kind, "tris:", sum(len(p.vertices) - 2 for p in mesh.data.polygons))
    L.export_glb(kind)
    if PREVIEW:
        tz = 1.0 * sz
        L.preview(kind + "_front", target=(0, 0, tz), dist=3.2 * sz + 0.6, azim=25, elev=8)
        L.preview(kind + "_walk", target=(0, 0, tz), dist=3.2 * sz + 0.6, azim=-60, elev=8, pose=(arm, "walk", 6))
        L.preview(kind + "_attack", target=(0, 0, tz), dist=3.2 * sz + 0.6, azim=40, elev=8, pose=(arm, "attack", 6))


if __name__ == "__main__":
    kinds = [a for a in sys.argv[1:] if not a.startswith("--")] or ["demon_lord", "adventurer", "goblin"]
    for k in kinds:
        build_humanoid(k)
