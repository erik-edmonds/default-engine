"""Santa's sleigh team for Christmas mode, built from the source scene.

The source is a Blender scene of 3D-printing meshes: a sleigh, a seated Santa
cut from a "Santa riding a reindeer" print, and nine copies of one reindeer
(eight in pairs and one leading, who becomes Rudolph). They arrive unpainted,
unrigged, at 25k to 134k vertices each, with no harness or reins.

This script makes them web-ready, and writes two files:

  reindeer.glb  one reindeer: painted, harnessed, rigged, with a looping
                "Fly" clip. The page makes the nine copies, so they all fly in
                step. The nose has its own material ("Nose") so Rudolph's can
                be swapped for a glowing one. Empties on the rig mark where the
                reins attach: ring_L / ring_R on the girth band, collar at the
                bell.
  sleigh.glb    the sleigh with Santa in it, one painted mesh, plus empties:
                hitch_L / hitch_R at the front of the runners (where the traces
                start), hand_L / hand_R at Santa's gloves, trail_L / trail_R at
                the runners' rear tips (where the sparkle trail streams from).

Every face is painted by where it is, using vertex colours, so each model is a
single material and one draw call. The region bounds were measured on these
meshes, in the canonical frames below, and checked against renders.

Canonical frames (Blender axes, Z up, the team facing -Y, which glTF turns
into +Z):
  reindeer  hooves at z 0, centred in x and y
  sleigh    runners at z 0, centred in x and y; Santa shares the frame

Run (Blender 5.1), then pack each file for the web:
  Blender -b ~/Downloads/Santa.blend --python scripts/blender/santa_team.py -- \
      <out_dir> [preview_dir] [out.blend]
  node scripts/blender/pack-glb.mjs <out_dir>/reindeer.glb public/models/holidays/christmas/reindeer.glb
  node scripts/blender/pack-glb.mjs <out_dir>/sleigh.glb public/models/holidays/christmas/sleigh.glb
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix, kdtree

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = ARGS[0] if ARGS else 'santa-team-export'
PREVIEW = ARGS[1] if len(ARGS) > 1 else None
BLEND_OUT = ARGS[2] if len(ARGS) > 2 else None

SLEIGH_SRC = '127143bb863934c223d2e00002fa39ac'
SANTA_SRC = 'santa-reindeer'
DEER_SRC = 'aa011ed20c1d3025d33a6fbd7ed0d000.003'   # the lead, any copy would do


# ---------------------------------------------------------------- utilities

def sstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def srgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)) + (1.0,)


def world_bounds(o):
    ws = [o.matrix_world @ v.co for v in o.data.vertices]
    mn = Vector((min(w.x for w in ws), min(w.y for w in ws), min(w.z for w in ws)))
    mx = Vector((max(w.x for w in ws), max(w.y for w in ws), max(w.z for w in ws)))
    return mn, mx


def deselect():
    for s in bpy.context.selected_objects:
        s.select_set(False)


def bake(src, origin, ratio, name, symmetric=False):
    """A copy of `src` in its canonical frame, decimated, flat shaded."""
    me = src.data.copy()
    me.transform(Matrix.Translation(-origin) @ src.matrix_world)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new('decimate', 'DECIMATE')
    m.ratio = ratio
    m.use_symmetry = symmetric
    m.symmetry_axis = 'X'
    deselect()
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.modifier_apply(modifier='decimate')
    for p in o.data.polygons:
        p.use_smooth = False
    return o


def paint(o, classify, palette, slots=None):
    """Colour each face by its region; `slots` maps a region to a material
    index for the faces that need their own material."""
    me = o.data
    if 'Col' in me.color_attributes:
        me.color_attributes.remove(me.color_attributes['Col'])
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    counts = {}
    for p in me.polygons:
        c = sum((me.vertices[i].co for i in p.vertices), Vector()) / len(p.vertices)
        k = classify(c, p.normal)
        counts[k] = counts.get(k, 0) + 1
        for li in p.loop_indices:
            ca.data[li].color_srgb = palette[k]
        p.material_index = (slots or {}).get(k, 0)
    me.color_attributes.active_color = ca
    print('painted', o.name, counts)


def vc_material(name, roughness=0.8):
    """Base colour from the painted vertex colours."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    attr = nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = 0.0
    return mat


def empty(name, at, parent=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.15
    bpy.context.scene.collection.objects.link(e)
    if parent:
        e.parent = parent
    e.location = at
    return e


# ---------------------------------------------------------------- reindeer

DEER = {
    'coat': '8a5a3b', 'leg': '7a4e33', 'cream': 'e8d6b5', 'hoof': '2b211c',
    'antler': 'd9c29a', 'nose': '1c1614', 'eye': '0d0b0b', 'ear': 'e3c3a6',
    'tail': 'f1e6d2', 'muzzle': 'a9774f', 'strap': 'a3161c', 'gold': 'e0a93a',
}
DEER_PAL = {k: srgb(v) for k, v in DEER.items()}


def deer_region(c, n):
    x, y, z = c
    if z < 0.17:
        return 'hoof'
    if z > 2.97 and not (abs(x) > 0.6 and z < 3.0):
        return 'antler'
    if y < -1.27 and 1.95 < z < 2.5:
        return 'nose'
    if abs(x) > 0.24 and -1.07 < y < -0.87 and 2.42 < z < 2.62 and abs(n.x) > 0.4:
        return 'eye'
    if abs(x) > 0.55 and z > 2.45 and y > -1.0:
        return 'ear' if n.y < -0.3 else 'coat'
    if y < -1.0 and z > 1.95:
        return 'muzzle'
    if y > 1.18 and z > 1.55:
        return 'tail'
    if z < 0.9:
        return 'leg'
    if 0.85 < z < 1.3 and n.z < -0.55:
        return 'cream'          # belly
    if y < -0.75 and 0.95 < z < 1.95 and n.y < -0.45:
        return 'cream'          # chest
    return 'coat'


# Leg columns (x, y) and joint heights, measured by slicing the mesh.
LEGS = {'FL': (0.39, -0.46), 'FR': (-0.39, -0.46), 'HL': (0.39, 0.92), 'HR': (-0.39, 0.92)}
KNEE = 0.5
HIP_Z = 1.2


def knee_rings(o):
    """Edge rings across the legs, so they bend at the knee instead of
    shearing: decimation left the legs as long prisms. The planes are all
    below the belly, so only the legs are cut."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for zc in (0.3, 0.42, KNEE, 0.6, 0.75):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                               plane_co=(0, 0, zc), plane_no=(0, 0, 1))
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()


def section(o, co, no, keep):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                               plane_co=co, plane_no=no)
    pts = [v.co.copy() for v in r['geom_cut'] if isinstance(v, bmesh.types.BMVert)]
    bm.free()
    return [p for p in pts if keep(p)]


def ring_from(pts, co, no, n, offset):
    """The outer outline of a cross-section as `n` points around its centre,
    pushed `offset` out so the strap sits on the coat, not in it."""
    no = Vector(no).normalized()
    u = no.orthogonal().normalized()
    v = no.cross(u)
    c = sum(pts, Vector()) / len(pts)
    c = c - no * no.dot(c - Vector(co))
    bins = [None] * n
    for p in pts:
        d = p - c
        a = math.atan2(d.dot(v), d.dot(u))
        r = math.hypot(d.dot(u), d.dot(v))
        i = int((a + math.pi) / (2 * math.pi) * n) % n
        if bins[i] is None or r > bins[i]:
            bins[i] = r
    for i in range(n):
        if bins[i] is None:
            j = 1
            while bins[(i - j) % n] is None and bins[(i + j) % n] is None:
                j += 1
            bins[i] = bins[(i - j) % n] or bins[(i + j) % n]
    rs = [(bins[i - 1] + 2 * bins[i] + bins[(i + 1) % n]) / 4 for i in range(n)]
    ring = []
    for i in range(n):
        a = -math.pi + (i + 0.5) * 2 * math.pi / n
        ring.append(c + (u * math.cos(a) + v * math.sin(a)) * (rs[i] + offset))
    return ring, c, no


def band(bm, ring, c, no, width, thick):
    vs = []
    for p in ring:
        r = p - c
        r = (r - no * no.dot(r)).normalized()
        vs.append([bm.verts.new(q) for q in (
            p + no * width / 2, p + no * width / 2 + r * thick,
            p - no * width / 2 + r * thick, p - no * width / 2)])
    out = []
    for i in range(len(ring)):
        a, b = vs[i], vs[(i + 1) % len(ring)]
        for k in range(4):
            out.append(bm.faces.new((a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k])))
    return out


def harness(o):
    """A collar with a bell and a girth band with a gold rein ring on each
    side, fitted to the body's own cross-sections. Joined into the deer mesh;
    returns where the reins attach."""
    bm = bmesh.new()
    straps = []
    # Collar: a plane tilted forward, where the head meets the chest.
    cco, cno = (0, -0.55, 1.98), (0, -0.38, 1)
    collar, cc, cn = ring_from(section(o, cco, cno, lambda p: -1.25 < p.y < 0.05 and p.z > 1.6),
                               cco, cno, 18, 0.015)
    straps += band(bm, collar, cc, cn, 0.12, 0.05)
    # Girth: just behind the front legs; kept below the antlers, which the
    # same plane would otherwise slice through.
    gco, gno = (0, -0.12, 1.4), (0, 1, 0.12)
    girth, gc, gn = ring_from(section(o, gco, gno, lambda p: 0.85 < p.z < 2.1), gco, gno, 20, 0.015)
    straps += band(bm, girth, gc, gn, 0.16, 0.05)
    front = min(collar, key=lambda p: p.z + 0.5 * p.y)
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.11,
                               matrix=Matrix.Translation(front + Vector((0, -0.09, -0.08))))
    sockets = {'collar': front.copy()}
    for side, sx in (('L', 1), ('R', -1)):
        best = max(girth, key=lambda p: sx * p.x - abs(p.z - 1.5) * 0.5)
        rc = best + Vector((sx * 0.07, 0, 0))
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.07, radius2=0.07, depth=0.05,
                              matrix=Matrix.Translation(rc) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
        sockets['ring_' + side] = rc + Vector((sx * 0.04, 0, 0))
    strap_set = set(straps)
    tags = ['strap' if f in strap_set else 'gold' for f in bm.faces]
    me = bpy.data.meshes.new('harness')
    bm.to_mesh(me)
    bm.free()
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for p, t in zip(me.polygons, tags):
        p.use_smooth = False
        for li in p.loop_indices:
            ca.data[li].color_srgb = DEER_PAL[t]
    me.materials.append(o.data.materials[0])   # the coat's material, or the join leaves it bare
    ho = bpy.data.objects.new('Harness', me)
    bpy.context.scene.collection.objects.link(ho)
    first = len(o.data.vertices)
    deselect()
    ho.select_set(True)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.join()
    return first, sockets


BONES = [  # name, head, tail, parent, deforms
    ('root', (0, 0.2, 1.45), (0, 0.2, 1.95), None, False),
    ('spine', (0, 1.0, 1.5), (0, 0.1, 1.5), 'root', True),
    ('chest', (0, 0.1, 1.5), (0, -0.75, 1.62), 'spine', True),
    ('neck', (0, -0.62, 1.72), (0, -0.7, 2.08), 'chest', True),
    ('head', (0, -0.7, 2.08), (0, -0.7, 2.85), 'neck', True),
    ('tail', (0, 1.1, 1.75), (0, 1.38, 2.05), 'spine', True),
]
for _leg, (_x, _y) in LEGS.items():
    BONES.append((_leg + '_up', (_x, _y, HIP_Z), (_x, _y, KNEE), 'chest' if _leg[0] == 'F' else 'spine', True))
    BONES.append((_leg + '_lo', (_x, _y, KNEE), (_x, _y - 0.03, 0.04), _leg + '_up', True))


def deer_weights(p):
    """Skin weights by position. Blender's automatic weights tend to fail on
    printed meshes, and the body plan here is simple enough to write down:
    legs blend into the body over the shoulder or hip and split at the knee;
    head, neck, tail and the two spine bones blend along the body."""
    x, y, z = p
    w = {}
    leg = None
    for k, (cx, cy) in LEGS.items():
        if x * cx > 0 and abs(x - cx) < 0.24 and abs(y - cy) < 0.34:
            leg = k
    wl = 0.0
    if leg and z < 1.15:
        wl = 1 - sstep(0.78, 1.08, z)
        lo = 1 - sstep(KNEE - 0.07, KNEE + 0.07, z)
        w[leg + '_lo'] = wl * lo
        w[leg + '_up'] = wl * (1 - lo)
    rest = 1 - wl
    h = sstep(1.92, 2.1, z) * (1 - sstep(-0.3, 0.0, y))
    n = sstep(1.62, 1.85, z) * (1 - h) * (1 - sstep(-0.45, -0.1, y))
    t = sstep(1.1, 1.24, y) * sstep(1.45, 1.62, z)
    body = max(0.0, 1 - h - n - t)
    c = 1 - sstep(-0.25, 0.45, y)
    for k, v in (('head', h), ('neck', n), ('tail', t), ('chest', body * c), ('spine', body * (1 - c))):
        if v * rest > 1e-4:
            w[k] = w.get(k, 0) + v * rest
    s = sum(w.values())
    return {k: v / s for k, v in w.items()}


FLY_FRAMES = 20   # at 24 fps: one stride every 0.83 s

# bone: (base, swing, phase), degrees about the bone's own x axis. A flying
# gallop: front knees come up with the hooves tucked, the hind legs stretch
# back, and the body rocks between the two. Left trails right by a hair so the
# pair doesn't move like one cut-out.
FLY = {
    'FL_up': (-62, 24, 0.0), 'FR_up': (-62, 24, 0.3),
    'FL_lo': (95, 38, 0.5), 'FR_lo': (95, 38, 0.8),
    'HL_up': (48, 24, 0.0), 'HR_up': (48, 24, 0.3),
    'HL_lo': (-18, 26, math.pi * 0.6), 'HR_lo': (-18, 26, math.pi * 0.6 + 0.3),
    'spine': (0, 4, 0.0), 'chest': (0, 4, 0.6),
    'neck': (-4, 6, math.pi + 0.5), 'head': (0, 5, math.pi + 1.0),
    'tail': (15, 18, 1.2),
}


def rig(o, harness_from, sockets):
    arm = bpy.data.armatures.new('DeerRig')
    ao = bpy.data.objects.new('DeerRig', arm)
    bpy.context.scene.collection.objects.link(ao)
    deselect()
    bpy.context.view_layer.objects.active = ao
    ao.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for name, h, t, parent, deform in BONES:
        b = arm.edit_bones.new(name)
        b.head, b.tail, b.roll, b.use_deform = h, t, 0, deform
        if parent:
            b.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')

    groups = {n: o.vertex_groups.new(name=n) for n, _, _, _, d in BONES if d}
    kd = kdtree.KDTree(harness_from)
    for v in o.data.vertices[:harness_from]:
        kd.insert(v.co, v.index)
    kd.balance()
    weights = [None] * len(o.data.vertices)
    for v in o.data.vertices[:harness_from]:
        weights[v.index] = deer_weights(v.co)
    for v in o.data.vertices[harness_from:]:
        # harness pieces move with the coat right under them
        weights[v.index] = weights[kd.find(v.co)[1]]
    for i, w in enumerate(weights):
        for k, val in w.items():
            groups[k].add([i], val, 'REPLACE')
    o.parent = ao
    o.modifiers.new('Armature', 'ARMATURE').object = ao

    for key, bone_name in (('ring_L', 'chest'), ('ring_R', 'chest'), ('collar', 'neck')):
        bone = arm.bones[bone_name]
        e = empty(key, (0, 0, 0))
        e.parent = ao
        e.parent_type = 'BONE'
        e.parent_bone = bone_name
        # a bone child sits at the bone's tail, in the bone's rest frame
        at = ao.matrix_world @ bone.matrix_local @ Matrix.Translation((0, bone.length, 0))
        e.matrix_parent_inverse = Matrix.Identity(4)
        e.location = at.inverted() @ sockets[key]

    sc = bpy.context.scene
    sc.render.fps = 24
    sc.frame_start, sc.frame_end = 0, FLY_FRAMES
    ao.animation_data_create()
    ao.animation_data.action = bpy.data.actions.new('Fly')
    for f in range(FLY_FRAMES + 1):
        ph = 2 * math.pi * f / FLY_FRAMES
        for bn, (base, swing, phase) in FLY.items():
            pb = ao.pose.bones[bn]
            pb.rotation_mode = 'XYZ'
            pb.rotation_euler = (math.radians(base + swing * math.sin(ph + phase)), 0, 0)
            pb.keyframe_insert('rotation_euler', frame=f)
        rb = ao.pose.bones['root']
        rb.rotation_mode = 'XYZ'
        rb.location = (0, 0.13 * math.sin(ph - 0.6), 0)   # the root bone's y is up
        rb.rotation_euler = (math.radians(6 * math.sin(ph + 0.4)), 0, 0)
        rb.keyframe_insert('location', frame=f)
        rb.keyframe_insert('rotation_euler', frame=f)
    sc.frame_set(0)
    return ao


def build_deer(src):
    mn, mx = world_bounds(src)
    o = bake(src, Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z)), 0.035, 'Reindeer', symmetric=True)
    knee_rings(o)
    o.data.materials.append(vc_material('Coat'))
    o.data.materials.append(vc_material('Nose', roughness=0.5))
    paint(o, deer_region, DEER_PAL, slots={'nose': 1})
    first, sockets = harness(o)
    return rig(o, first, sockets), o


# ---------------------------------------------------------------- Santa and sleigh

SANTA_PAL = {k: srgb(v) for k, v in {
    'red': 'b3121b', 'fur': 'f4f1ea', 'skin': 'e9b48f', 'black': '1d1a1a',
    'gold': 'e0a93a', 'glove': '2a2424', 'boot': '1b1717'}.items()}


def santa_region(c, n):
    x, y, z = c
    ax = abs(x)
    # the brim drops toward the back, where the cone droops down over it
    top = 4.41 - 0.45 * max(0.0, y - 0.65)
    bot = 4.18 - 0.45 * max(0.0, y - 0.65)
    if z > 4.70 and y > 1.45:
        return 'fur'                      # bobble
    if z > top:
        return 'red'                      # hat
    if z > bot:
        return 'fur'                      # brim
    if z > 3.0:
        if ax < 0.34 and z > 3.93 and y < 0.9 and n.y < -0.2:
            return 'skin'
        if ax < 0.62 and z > 3.24 + 0.62 * ax and y < 0.95:
            return 'fur'                  # beard and moustache
        if z > 3.85 and y > 0.95 and ax < 0.55:
            return 'fur'                  # hair under the hat
    if ax > 0.52 and 2.55 < z < 3.1 and y < 0.2:
        return 'glove'
    if ax > 0.5 and 2.55 < z < 3.15 and 0.2 <= y < 0.45:
        return 'fur'                      # cuffs
    if 2.50 < z < 2.68:
        return 'gold' if ax < 0.14 and n.y < -0.5 else 'black'   # belt, buckle
    if 2.20 < z < 2.36:
        return 'fur'                      # coat hem
    if ax < 0.07 and 2.36 < z < 3.3 and n.y < -0.5:
        return 'fur'                      # placket
    if z < 1.47:
        return 'boot'
    return 'red'


SLEIGH_PAL = {k: srgb(v) for k, v in {
    'red': 'a5121a', 'velvet': '5c0c14', 'gold': 'e0a93a', 'under': '6e0c12'}.items()}


def sleigh_region(c, n):
    x, y, z = c
    ax = abs(x)
    if z < 0.92 or (y < -2.33 and z < 1.62 and ax > 1.0):
        return 'gold'                     # runners, struts and the front curls
    if n.z < -0.7:
        return 'under'
    if n.z > 0.55 and ax > 1.2:
        return 'gold'                     # top rim of the side panels
    inward = n.x * (1 if x > 0 else -1) < -0.5
    if ax < 1.38 and inward:
        return 'velvet'
    if ax < 1.3 and n.z > 0.5:
        return 'velvet'                   # seat
    if ax < 1.3 and abs(n.y) > 0.7 and n.y * y < 0:
        return 'velvet'                   # inside of the front and back
    return 'red'


def build_sleigh(sleigh_src, santa_src):
    mn, mx = world_bounds(sleigh_src)
    origin = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
    sl = bake(sleigh_src, origin, 0.05, 'Sleigh')
    sa = bake(santa_src, origin, 0.02, 'Santa')
    paint(sl, sleigh_region, SLEIGH_PAL)
    paint(sa, santa_region, SANTA_PAL)

    # Anchors, measured before the join.
    anchors = {}
    vs = [v.co for v in sl.data.vertices]
    for side, sx in (('L', 1), ('R', -1)):
        mine = [v for v in vs if v.x * sx > 0.9]
        ymin = min(v.y for v in mine)
        tip = [v for v in mine if v.y < ymin + 0.08]
        anchors['hitch_' + side] = sum(tip, Vector()) / len(tip)
        low = [v for v in mine if v.z < 0.35]
        ymax = max(v.y for v in low)
        tail = [v for v in low if v.y > ymax - 0.08]
        anchors['trail_' + side] = sum(tail, Vector()) / len(tail)
        gl = [sum((sa.data.vertices[i].co for i in p.vertices), Vector()) / len(p.vertices)
              for p in sa.data.polygons
              if santa_region(sum((sa.data.vertices[i].co for i in p.vertices), Vector()) / len(p.vertices), p.normal) == 'glove'
              and p.center.x * sx > 0]
        anchors['hand_' + side] = sum(gl, Vector()) / len(gl)

    deselect()
    sa.select_set(True)
    sl.select_set(True)
    bpy.context.view_layer.objects.active = sl
    bpy.ops.object.join()
    sl.data.materials.clear()
    sl.data.materials.append(vc_material('Sleigh', roughness=0.7))
    for k, at in anchors.items():
        empty(k, at, parent=sl)
    print('anchors', {k: tuple(round(a, 3) for a in v) for k, v in anchors.items()})
    return sl


# ---------------------------------------------------------------- export

def export(objs, path, animations):
    deselect()
    for o in objs:
        o.select_set(True)
        for c in o.children_recursive:
            c.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True,
        export_apply=False, export_yup=True, export_normals=True,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_animations=animations, export_animation_mode='ACTIONS',
        export_force_sampling=True, export_optimize_animation_size=False,
        export_skins=True, export_def_bones=False, export_leaf_bone=False,
        export_rest_position_armature=True, export_image_format='NONE',
        export_morph=False, export_extras=False)
    print('wrote', path, os.path.getsize(path), 'bytes')


def preview(objs, path_prefix):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.render.resolution_x = sc.render.resolution_y = 700
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'VERTEX'
    sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('PreviewCam', bpy.data.cameras.new('PreviewCam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    for o in bpy.data.objects:
        if o.type in ('MESH',):
            o.hide_render = o not in objs
    mn = Vector((min(min((o.matrix_world @ v.co)[i] for v in o.data.vertices) for o in objs) for i in range(3)))
    mx = Vector((max(max((o.matrix_world @ v.co)[i] for v in o.data.vertices) for o in objs) for i in range(3)))
    c = (mn + mx) / 2
    cam.data.ortho_scale = max(mx - mn) * 1.25
    for name, d in (('front', (0, -1, 0.15)), ('side', (1, 0, 0.1)), ('q', (0.8, -0.9, 0.45)), ('back', (-0.6, 0.9, 0.35))):
        d = Vector(d).normalized()
        cam.location = c + d * 20
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{path_prefix}_{name}.png'
        bpy.ops.render.render(write_still=True)


def main():
    objs = bpy.data.objects
    deer_rig, deer = build_deer(objs[DEER_SRC])
    sleigh = build_sleigh(objs[SLEIGH_SRC], objs[SANTA_SRC])
    keep = {deer_rig, deer, sleigh} | set(deer_rig.children) | set(sleigh.children)
    for o in list(objs):
        if o not in keep:
            objs.remove(o)
    # The sleigh sits behind the team for the saved scene; the export keeps
    # each model at its own origin.
    os.makedirs(OUT, exist_ok=True)
    export([deer_rig], os.path.join(OUT, 'reindeer.glb'), True)
    export([sleigh], os.path.join(OUT, 'sleigh.glb'), False)
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        preview([deer], os.path.join(PREVIEW, 'reindeer'))
        preview([sleigh], os.path.join(PREVIEW, 'sleigh'))
    if BLEND_OUT:
        bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)


main()
