"""Shared helpers for building Demon Lord art with Blender's Python module (bpy).

Run scripts with the bpy venv:  /opt/bpyenv/bin/python art/blender/<script>.py
Conventions:
  * Blender is Z-up. Characters face +Y so they face -Z (Godot forward) after glTF export.
  * Character's left side is -X.
  * Units are metres.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(HERE)
MODELS = os.path.join(ART, "models")
TEXTURES = os.path.join(ART, "textures")
PREVIEWS = os.environ.get("DL_PREVIEW_DIR", os.path.join(ART, "previews"))


# --------------------------------------------------------------------------- scene
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


# --------------------------------------------------------------------------- materials
def mat(name, color, rough=0.6, metal=0.0, emit=None, emit_strength=0.0,
        tex=None, normal=None, normal_strength=1.0):
    """Principled material. `tex`/`normal` are file names inside art/textures."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit is not None:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    if tex:
        img = bpy.data.images.load(os.path.join(TEXTURES, tex), check_existing=True)
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    if normal:
        img = bpy.data.images.load(os.path.join(TEXTURES, normal), check_existing=True)
        img.colorspace_settings.name = "Non-Color"
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(node.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return m


# --------------------------------------------------------------------------- mesh building
def obj_from_bm(name, bm, material=None, smooth=False, sharp_angle=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    link(ob)
    if material:
        me.materials.append(material)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
        if sharp_angle is not None:
            me.set_sharp_from_angle(angle=math.radians(sharp_angle))
    return ob


def box(name, size, loc=(0, 0, 0), material=None, bevel=0.0, rot=None, segments=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bevel,
                        segments=segments, affect="EDGES", profile=0.5)
    ob = obj_from_bm(name, bm, material, smooth=bevel > 0, sharp_angle=40)
    ob.location = loc
    if rot:
        ob.rotation_euler = [math.radians(a) for a in rot]
    return ob


def sphere(name, radius, loc=(0, 0, 0), material=None, scale=(1, 1, 1), segs=16, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    ob = obj_from_bm(name, bm, material, smooth=True)
    ob.location = loc
    return ob


def cylinder(name, r1, r2, depth, loc=(0, 0, 0), material=None, segs=12, rot=None,
             smooth=True, cap=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs,
                          radius1=r1, radius2=r2, depth=depth)
    ob = obj_from_bm(name, bm, material, smooth=smooth, sharp_angle=50)
    ob.location = loc
    if rot:
        ob.rotation_euler = [math.radians(a) for a in rot]
    return ob


def torus(name, major, minor, loc=(0, 0, 0), material=None, segs=24, ring=8, scale=(1, 1, 1)):
    bm = bmesh.new()
    for i in range(segs):
        a = 2 * math.pi * i / segs
        c = Vector((math.cos(a), math.sin(a), 0))
        for j in range(ring):
            b = 2 * math.pi * j / ring
            p = c * (major + minor * math.cos(b)) + Vector((0, 0, minor * math.sin(b)))
            bm.verts.new(Vector((p.x * scale[0], p.y * scale[1], p.z * scale[2])))
    bm.verts.ensure_lookup_table()
    for i in range(segs):
        for j in range(ring):
            a = i * ring + j
            b = ((i + 1) % segs) * ring + j
            c = ((i + 1) % segs) * ring + (j + 1) % ring
            d = i * ring + (j + 1) % ring
            bm.faces.new((bm.verts[a], bm.verts[b], bm.verts[c], bm.verts[d]))
    ob = obj_from_bm(name, bm, material, smooth=True)
    ob.location = loc
    return ob


def tube(name, points, radii, material=None, segs=10, cap_end=True):
    """Sweep a circle along `points` (list of Vector) with per-point radius. Tapered end = horn."""
    bm = bmesh.new()
    rings = []
    n = len(points)
    for i, p in enumerate(points):
        if i == 0:
            d = (points[1] - points[0])
        elif i == n - 1:
            d = (points[-1] - points[-2])
        else:
            d = (points[i + 1] - points[i - 1])
        d.normalize()
        up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
        x = d.cross(up).normalized()
        y = d.cross(x).normalized()
        ring = []
        for s in range(segs):
            a = 2 * math.pi * s / segs
            ring.append(bm.verts.new(p + (x * math.cos(a) + y * math.sin(a)) * radii[i]))
        rings.append(ring)
    for i in range(n - 1):
        for s in range(segs):
            bm.faces.new((rings[i][s], rings[i][(s + 1) % segs],
                          rings[i + 1][(s + 1) % segs], rings[i + 1][s]))
    bm.faces.new(list(reversed(rings[0])))
    if cap_end:
        bm.faces.new(rings[-1])
    return obj_from_bm(name, bm, material, smooth=True)


def skin_body(name, verts, edges, radii, material, subsurf=1):
    """Organic limbs from a vertex skeleton using the Skin modifier (+ Subdivision)."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([Vector(v) for v in verts], edges, [])
    ob = bpy.data.objects.new(name, me)
    link(ob)
    ob.modifiers.new("skin", "SKIN")
    for i, r in enumerate(radii):
        rv = r if isinstance(r, (tuple, list)) else (r, r)
        me.skin_vertices[0].data[i].radius = rv
    me.skin_vertices[0].data[0].use_root = True
    if subsurf:
        sub = ob.modifiers.new("sub", "SUBSURF")
        sub.levels = subsurf
        sub.render_levels = subsurf
    apply_all(ob)
    ob.data.materials.clear()
    ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def apply_all(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)


def bake_transform(ob):
    """Apply loc/rot/scale into the mesh."""
    ob.data.transform(ob.matrix_basis)
    ob.matrix_basis = Matrix.Identity(4)


def merge(name, objs):
    """Join meshes (keeps materials and vertex groups)."""
    for o in objs:
        bake_transform(o)
    target = objs[0]
    with bpy.context.temp_override(active_object=target, object=target,
                                   selected_objects=objs, selected_editable_objects=objs):
        bpy.ops.object.join()
    target.name = name
    target.data.name = name
    return target


def box_uv(ob, world_size=1.0):
    """Planar UV per face along its dominant axis (seamless tiling across kit pieces)."""
    me = ob.data
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active.data
    mw = ob.matrix_world
    for poly in me.polygons:
        n = (mw.to_3x3() @ poly.normal)
        ax = max(range(3), key=lambda k: abs(n[k]))
        for li in poly.loop_indices:
            co = mw @ me.vertices[me.loops[li].vertex_index].co
            if ax == 0:
                u, v = co.y * (1 if n.x > 0 else -1), co.z
            elif ax == 1:
                u, v = co.x * (-1 if n.y > 0 else 1), co.z
            else:
                u, v = co.x, co.y
            uv[li].uv = (u / world_size, v / world_size)


# --------------------------------------------------------------------------- rigging
HUMANOID_BONES = [
    # name, head, tail, parent
    ("hips", (0, 0, 0.95), (0, 0, 1.1), None),
    ("spine", (0, 0, 1.1), (0, 0, 1.32), "hips"),
    ("chest", (0, 0, 1.32), (0, 0, 1.55), "spine"),
    ("neck", (0, 0, 1.55), (0, 0, 1.65), "chest"),
    ("head", (0, 0, 1.65), (0, 0, 1.97), "neck"),
    ("upper_arm.L", (-0.19, 0, 1.5), (-0.31, 0, 1.25), "chest"),
    ("forearm.L", (-0.31, 0, 1.25), (-0.4, 0.02, 1.02), "upper_arm.L"),
    ("hand.L", (-0.4, 0.02, 1.02), (-0.43, 0.03, 0.92), "forearm.L"),
    ("upper_arm.R", (0.19, 0, 1.5), (0.31, 0, 1.25), "chest"),
    ("forearm.R", (0.31, 0, 1.25), (0.4, 0.02, 1.02), "upper_arm.R"),
    ("hand.R", (0.4, 0.02, 1.02), (0.43, 0.03, 0.92), "forearm.R"),
    ("thigh.L", (-0.1, 0, 0.93), (-0.11, 0.01, 0.52), "hips"),
    ("shin.L", (-0.11, 0.01, 0.52), (-0.11, -0.01, 0.1), "thigh.L"),
    ("foot.L", (-0.11, -0.01, 0.1), (-0.11, 0.14, 0.03), "shin.L"),
    ("thigh.R", (0.1, 0, 0.93), (0.11, 0.01, 0.52), "hips"),
    ("shin.R", (0.11, 0.01, 0.52), (0.11, -0.01, 0.1), "thigh.R"),
    ("foot.R", (0.11, -0.01, 0.1), (0.11, 0.14, 0.03), "shin.R"),
]


def scaled_bones(sx=1.0, sz=1.0):
    out = []
    for n, h, t, p in HUMANOID_BONES:
        out.append((n, (h[0] * sx, h[1] * sx, h[2] * sz), (t[0] * sx, t[1] * sx, t[2] * sz), p))
    return out


def armature(name, bones):
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    link(ob)
    bpy.context.view_layer.objects.active = ob
    with bpy.context.temp_override(active_object=ob, object=ob):
        bpy.ops.object.mode_set(mode="EDIT")
        for n, h, t, p in bones:
            b = arm.edit_bones.new(n)
            b.head = h
            b.tail = t
            b.roll = 0.0
            if p:
                b.parent = arm.edit_bones[p]
                b.use_connect = (Vector(arm.edit_bones[p].tail) - Vector(h)).length < 1e-4
        bpy.ops.object.mode_set(mode="OBJECT")
    return ob


def _seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (a + ab * t - p).length


def auto_weight(ob, bones, only=None, rigid=None, power=6.0, keep=3):
    """Distance-to-bone weights. `rigid` binds the whole mesh to one bone.
    `only` limits candidate bones (avoids e.g. thigh grabbing hand verts)."""
    if rigid:
        vg = ob.vertex_groups.get(rigid) or ob.vertex_groups.new(name=rigid)
        vg.add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
        return
    cand = [(n, Vector(h), Vector(t)) for n, h, t, _ in bones if (only is None or n in only)]
    groups = {n: (ob.vertex_groups.get(n) or ob.vertex_groups.new(name=n)) for n, _, _ in cand}
    mw = ob.matrix_world
    for v in ob.data.vertices:
        p = mw @ v.co
        ws = []
        for n, a, b in cand:
            d = _seg_dist(p, a, b)
            ws.append((1.0 / (d ** power + 1e-7), n))
        ws.sort(reverse=True)
        ws = ws[:keep]
        tot = sum(w for w, _ in ws)
        for w, n in ws:
            if w / tot > 0.02:
                groups[n].add([v.index], w / tot, "REPLACE")


def bind(mesh_ob, arm_ob):
    mesh_ob.parent = arm_ob
    mod = mesh_ob.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_ob


# --------------------------------------------------------------------------- animation
def _bone_rest3(arm_ob, bone):
    return arm_ob.data.bones[bone].matrix_local.to_3x3()


def pose_quat(arm_ob, bone, rots):
    """rots: list of (axis 'X'|'Y'|'Z', degrees) in ARMATURE space, applied in order."""
    R = Matrix.Identity(3)
    for axis, deg in rots:
        R = Matrix.Rotation(math.radians(deg), 3, axis) @ R
    M = _bone_rest3(arm_ob, bone)
    return (M.inverted() @ R @ M).to_quaternion()


def make_action(arm_ob, name, keys, loop=True):
    """keys: {frame: {bone: [(axis,deg),...] or ('loc', (x,y,z)) via '@loc' key}}"""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    if arm_ob.animation_data is None:
        arm_ob.animation_data_create()
    arm_ob.animation_data.action = act
    for pb in arm_ob.pose.bones:
        pb.rotation_mode = "QUATERNION"
    used = set()
    for f in keys:
        used.update(k for k in keys[f] if not k.startswith("@"))
    frames = sorted(keys)
    for f in frames:
        for pb in arm_ob.pose.bones:
            if pb.name not in used:
                continue
            pb.rotation_quaternion = pose_quat(arm_ob, pb.name, keys[f].get(pb.name, []))
            pb.keyframe_insert("rotation_quaternion", frame=f)
        if "@loc" in keys[f] or any("@loc" in keys[g] for g in frames):
            pb = arm_ob.pose.bones["hips"]
            loc = Vector(keys[f].get("@loc", (0, 0, 0)))
            M = _bone_rest3(arm_ob, "hips")
            pb.location = M.inverted() @ loc
            pb.keyframe_insert("location", frame=f)
    act.frame_range = (frames[0], frames[-1])
    arm_ob.animation_data.action = None
    for pb in arm_ob.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector()
    return act


def humanoid_actions(arm, style="normal"):
    """Shared humanoid animation set. style: normal | heavy (demon lord) | goblin."""
    s = {"normal": 1.0, "heavy": 0.85, "goblin": 1.15}[style]
    hunch = {"normal": 0, "heavy": 0, "goblin": -12}[style]

    def base(extra=None):
        d = {"chest": [("X", hunch)]} if hunch else {}
        if extra:
            d.update(extra)
        return d

    # idle (60 frames)
    k = {}
    for f, br in ((0, 0), (30, 1), (60, 0)):
        k[f] = base({
            "chest": [("X", hunch - 2 * br)],
            "upper_arm.L": [("Y", 0), ("X", 3 * br)], "upper_arm.R": [("X", -3 * br)],
            "forearm.L": [("X", 10)], "forearm.R": [("X", 10)],
            "head": [("X", 1.5 * br)],
            "@loc": (0, 0, -0.006 * br),
        })
    make_action(arm, "idle", k)

    # walk (24 frames)
    def gait(name, length, th, sh_back, sh_swing, arm_sw, fore, bob, lean):
        k = {}
        q = length // 4
        phases = [
            (0, th, -5, -th, -sh_back),
            (q, 0, -sh_back * 0.4, 0, -sh_swing),
            (2 * q, -th, -sh_back, th, -5),
            (3 * q, 0, -sh_swing, 0, -sh_back * 0.4),
            (length, th, -5, -th, -sh_back),
        ]
        for f, tl, sl, tr, sr in phases:
            up = bob if f in (q, 3 * q) else 0.0
            k[f] = {
                "thigh.L": [("X", tl * s)], "shin.L": [("X", sl * s)],
                "thigh.R": [("X", tr * s)], "shin.R": [("X", sr * s)],
                "foot.L": [("X", -tl * 0.3)], "foot.R": [("X", -tr * 0.3)],
                "upper_arm.L": [("X", -tl * arm_sw)], "upper_arm.R": [("X", -tr * arm_sw)],
                "forearm.L": [("X", fore)], "forearm.R": [("X", fore)],
                "chest": [("X", hunch + lean), ("Z", tl * 0.25)],
                "hips": [("Z", -tl * 0.15)],
                "@loc": (0, 0, up),
            }
        make_action(arm, name, k)

    gait("walk", 24, 26, 12, 45, 0.8, 14, 0.03, 0)
    gait("run", 16, 42, 25, 85, 1.1, 70, 0.06, -12)

    # attack (one-shot, 20 frames). Right-hand overhead slash.
    k = {
        0: base({"upper_arm.R": [], "forearm.R": [("X", 10)]}),
        6: base({"upper_arm.R": [("X", 160), ("Y", -20)], "forearm.R": [("X", 40)],
                 "chest": [("X", hunch + 8), ("Z", 18)], "upper_arm.L": [("X", 25)]}),
        11: base({"upper_arm.R": [("X", 45), ("Z", -10)], "forearm.R": [("X", 5)],
                  "chest": [("X", hunch - 18), ("Z", -20)], "upper_arm.L": [("X", -20)],
                  "thigh.R": [("X", 20)], "shin.R": [("X", -20)]}),
        20: base({"upper_arm.R": [], "forearm.R": [("X", 10)]}),
    }
    make_action(arm, "attack", k)

    # work: two-handed chop loop (36 frames)
    up = {"upper_arm.R": [("X", 150), ("Z", 15)], "upper_arm.L": [("X", 150), ("Z", -15)],
          "forearm.R": [("X", 30)], "forearm.L": [("X", 30)], "chest": [("X", hunch + 6)]}
    down = {"upper_arm.R": [("X", 60), ("Z", 15)], "upper_arm.L": [("X", 60), ("Z", -15)],
            "forearm.R": [("X", 5)], "forearm.L": [("X", 5)], "chest": [("X", hunch - 20)],
            "thigh.L": [("X", 10)], "thigh.R": [("X", -8)]}
    make_action(arm, "work", {0: base(up), 14: base(up), 20: base(down), 30: base(down), 36: base(up)})

    # jump (pose, 12 frames)
    tuck = {"thigh.L": [("X", 45)], "shin.L": [("X", -80)], "thigh.R": [("X", 20)],
            "shin.R": [("X", -60)], "upper_arm.L": [("X", 40), ("Z", 30)],
            "upper_arm.R": [("X", 40), ("Z", -30)], "forearm.L": [("X", 40)], "forearm.R": [("X", 40)]}
    make_action(arm, "jump", {0: base(tuck), 12: base(tuck)})

    # hit reaction (one-shot)
    make_action(arm, "hit", {0: base(), 3: base({"chest": [("X", hunch + 15)], "head": [("X", 15)]}), 10: base()})

    # death (one-shot, falls on its back)
    k = {
        0: base(),
        10: base({"hips": [("X", 25)], "shin.L": [("X", -60)], "shin.R": [("X", -40)],
                  "thigh.L": [("X", 30)], "thigh.R": [("X", 20)], "@loc": (0, -0.1, -0.35)}),
        24: base({"hips": [("X", 88)], "thigh.L": [("X", -80)], "thigh.R": [("X", -90)],
                  "shin.L": [("X", -15)], "upper_arm.L": [("X", 40), ("Z", 60)],
                  "upper_arm.R": [("X", 40), ("Z", -60)], "head": [("X", -10)],
                  "@loc": (0, -0.25, -0.8)}),
        30: base({"hips": [("X", 90)], "thigh.L": [("X", -88)], "thigh.R": [("X", -92)],
                  "shin.L": [("X", -8)], "upper_arm.L": [("X", 30), ("Z", 70)],
                  "upper_arm.R": [("X", 30), ("Z", -70)], "head": [("X", -12)],
                  "@loc": (0, -0.25, -0.83)}),
    }
    make_action(arm, "death", k)

    # sit (throne)
    sit = {"thigh.L": [("X", 88), ("Z", 6)], "thigh.R": [("X", 88), ("Z", -6)],
           "shin.L": [("X", -88)], "shin.R": [("X", -88)],
           "upper_arm.L": [("X", 35), ("Z", 8)], "upper_arm.R": [("X", 35), ("Z", -8)],
           "forearm.L": [("X", 40)], "forearm.R": [("X", 40)], "@loc": (0, 0, -0.42)}
    make_action(arm, "sit", {0: base(sit), 60: base(dict(sit, head=[("X", 4)])), 120: base(sit)})


# --------------------------------------------------------------------------- export / preview
def export_glb(name, objects=None):
    os.makedirs(MODELS, exist_ok=True)
    path = os.path.join(MODELS, name + ".glb")
    if objects is not None:
        for o in bpy.context.scene.objects:
            o.select_set(o in objects)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=objects is not None,
        export_animation_mode="ACTIONS", export_yup=True, export_apply=True,
        export_force_sampling=True, export_optimize_animation_size=True,
    )
    print("exported", path)
    return path


def preview(name, target=(0, 0, 1.0), dist=4.0, elev=12.0, azim=-30.0, size=640,
            samples=24, lens=50, pose=None):
    """Cycles CPU render for visual QA. Optional pose=(armature, action_name, frame)."""
    sc = bpy.context.scene
    os.makedirs(PREVIEWS, exist_ok=True)
    if pose:
        arm, act, frame = pose
        arm.animation_data.action = bpy.data.actions[act]
        sc.frame_set(frame)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.08, 0.07, 0.1, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
    sc.world = world
    t = Vector(target)
    az, el = math.radians(azim), math.radians(elev)
    pos = t + Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))) * dist
    cam_d = bpy.data.cameras.new("cam")
    cam_d.lens = lens
    cam = bpy.data.objects.new("cam", cam_d)
    link(cam)
    cam.location = pos
    cam.rotation_euler = (t - pos).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    for nm, loc, energy, col in (("key", (3, 4, 5), 900, (1, 0.95, 0.9)),
                                ("fill", (-4, 2, 2), 300, (0.6, 0.7, 1.0)),
                                ("rim", (0, -4, 4), 600, (1, 0.6, 0.5))):
        ld = bpy.data.lights.new(nm, "AREA")
        ld.energy = energy
        ld.color = col
        ld.size = 3
        lo = bpy.data.objects.new(nm, ld)
        link(lo)
        lo.location = t + Vector(loc)
        lo.rotation_euler = (t - lo.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x = size
    sc.render.resolution_y = size
    sc.render.filepath = os.path.join(PREVIEWS, name + ".png")
    bpy.ops.render.render(write_still=True)
    for o in list(sc.objects):
        if o.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(o)
    print("preview", sc.render.filepath)
