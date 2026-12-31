#!/usr/bin/env python3
"""
AR-NetRack - Blender 5.2 asset generator (headless).

Menghasilkan 7 aset low-poly rack jaringan, ekspor .glb/.fbx/.blend,
render gambar untuk aplikasi/artikel, dan laporan validasi aset.

Jalankan:
  blender --background --factory-startup --python build_assets.py
"""
import bpy
import json
import math
import os
import sys
from mathutils import Vector

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR_BLEND = os.path.join(BASE, "blend")
DIR_EXPORT = os.path.join(BASE, "exports")
DIR_RENDER = os.path.join(BASE, "renders")
DIR_APP_MODEL = os.path.normpath(os.path.join(BASE, "..", "aplikasi", "models"))
DIR_APP_RENDER = os.path.normpath(os.path.join(BASE, "..", "aplikasi", "assets", "renders"))
for d in (DIR_BLEND, DIR_EXPORT, DIR_RENDER, DIR_APP_MODEL, DIR_APP_RENDER):
    os.makedirs(d, exist_ok=True)

U = 0.04445                 # 1U dalam meter
W_EQ = 0.4826               # lebar perangkat 19 inci
RACK_W = 0.544
RACK_D = 0.404
Z0 = 0.072                  # dasar opening 12U
Z1 = Z0 + 12 * U            # 0.6054
TOP_Z = 0.630               # permukaan atas rack
FRONT_Y = -0.205            # muka depan perangkat
MATS = {}


# --------------------------------------------------------------------------
# material & utility
# --------------------------------------------------------------------------
def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexcol(h, a=1.0):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4)) + (a,)


def make_mat(name, color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = hexcol(color)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = roughness
    if emission:
        for key in ("Emission Color", "Emission"):
            if key in b.inputs:
                b.inputs[key].default_value = hexcol(emission)
                break
        if "Emission Strength" in b.inputs:
            b.inputs["Emission Strength"].default_value = emission_strength
    m.diffuse_color = hexcol(color)
    return m


def init_materials():
    MATS.clear()
    MATS.update({
        "body_dark": make_mat("M_BodyDark", "#172233", 0.25, 0.48),
        "body_mid": make_mat("M_BodyMid", "#334155", 0.35, 0.42),
        "body_black": make_mat("M_PanelBlack", "#070C14", 0.30, 0.48),
        "body_deep": make_mat("M_BodyDeep", "#0B1420", 0.20, 0.55),
        "metal": make_mat("M_Metal", "#A8B6C8", 0.85, 0.28),
        "metal_dark": make_mat("M_MetalDark", "#475569", 0.75, 0.36),
        "teal": make_mat("M_Teal", "#14B8A6", 0.25, 0.35, "#14B8A6", 0.6),
        "blue": make_mat("M_Blue", "#38BDF8", 0.20, 0.35, "#38BDF8", 0.4),
        "port": make_mat("M_PortDark", "#03060A", 0.10, 0.60),
        "gold": make_mat("M_Gold", "#E2B45A", 0.90, 0.25),
        "white": make_mat("M_Label", "#DDE7F0", 0.00, 0.55),
        "led_green": make_mat("M_LedGreen", "#22C55E", 0.0, 0.30, "#22C55E", 3.0),
        "led_amber": make_mat("M_LedAmber", "#F59E0B", 0.0, 0.30, "#F59E0B", 2.5),
        "ap_white": make_mat("M_ApWhite", "#DCE6EF", 0.05, 0.32),
        "cable_blue": make_mat("M_CableBlue", "#2563EB", 0.05, 0.42),
        "cable_teal": make_mat("M_CableTeal", "#0D9488", 0.05, 0.42),
        "cable_amber": make_mat("M_CableAmber", "#F59E0B", 0.05, 0.42),
        "floor": make_mat("M_StudioFloor", "#081320", 0.05, 0.66),
    })


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    init_materials()


def add_box(name, size, loc, mat, bevel=0.0, segments=1, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = o.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(35)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=mod.name)
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = False
    return o


def add_cyl(name, radius, depth, loc, mat, vertices=12, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    if bevel > 0:
        mod = o.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 1
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(35)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=mod.name)
    o.data.materials.append(mat)
    return o


def bezier(p0, p1, p2, p3, n=24):
    pts = []
    p0, p1, p2, p3 = Vector(p0), Vector(p1), Vector(p2), Vector(p3)
    for i in range(n + 1):
        t = i / n
        mt = 1 - t
        pts.append(mt ** 3 * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t ** 3 * p3)
    return pts


def add_tube(name, points, radius, mat, bevel_res=1):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.resolution_u = 1
    cu.bevel_depth = radius
    cu.bevel_resolution = bevel_res
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(len(points) - 1)
    for i, p in enumerate(points):
        sp.points[i].co = (p[0], p[1], p[2], 1.0)
    o = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.object
    o.data.materials.clear()
    o.data.materials.append(mat)
    return o


def join_objects(objs, name, origin_world=(0, 0, 0)):
    objs = [o for o in objs if o is not None]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    o.data.name = name
    bpy.context.scene.cursor.location = origin_world
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return o


def z_u(u):
    """Pusat vertikal unit U ke-u (1 = paling bawah)."""
    return Z0 + (u - 0.5) * U


def add_screw(objs, prefix, x, z, y=-0.2075, r=0.0038, mat=None):
    objs.append(add_cyl(prefix, r, 0.004, (x, y, z), mat or MATS["metal"], vertices=10, rot=(math.pi / 2, 0, 0)))


def add_port(objs, prefix, x, z, y_front, w=0.020, h=0.013, mat_out=None, mat_in=None, mat_pin=None):
    """Port menghadap -Y dengan rongga gelap dan (opsional) pin emas."""
    dy = 0.003
    objs.append(add_box(prefix + "_frame", (w, dy, h), (x, y_front - dy / 2, z), mat_out or MATS["metal_dark"]))
    objs.append(add_box(prefix + "_hole", (w * 0.72, dy + 0.001, h * 0.62),
                        (x, y_front - dy - 0.0005, z), mat_in or MATS["port"]))
    if mat_pin is not None:
        objs.append(add_box(prefix + "_pin", (w * 0.46, 0.0015, h * 0.16),
                            (x, y_front - dy - 0.0015, z - h * 0.16), mat_pin))


# --------------------------------------------------------------------------
# 1. RACK 12U (frame + blanking panel + rail + feet)
# --------------------------------------------------------------------------
def build_rack_frame(ox=0.0, oy=0.0, oz=0.0):
    o = []
    def P(x, y, z):
        return (x + ox, y + oy, z + oz)

    # side panels
    for sx, tag in ((-1, "L"), (1, "R")):
        o.append(add_box(f"side_{tag}", (0.018, RACK_D - 0.03, 0.578), P(sx * 0.264, 0, 0.333),
                         MATS["body_dark"], bevel=0.007, segments=2))
        # ventilation slots on the outside face
        for i in range(7):
            z = 0.472 + i * 0.016
            o.append(add_box(f"vent_{tag}_{i}", (0.0025, 0.20, 0.006), P(sx * 0.274, 0.0, z),
                             MATS["body_black"]))
        # a teal accent strip near the top
        o.append(add_box(f"side_accent_{tag}", (0.003, 0.012, 0.090), P(sx * 0.2745, -0.176, 0.50),
                         MATS["teal"]))
    # base and top cap
    o.append(add_box("base_plate", (RACK_W, RACK_D, 0.026), P(0, 0, 0.042), MATS["body_dark"], bevel=0.006, segments=2))
    o.append(add_box("top_cap", (RACK_W, RACK_D, 0.024), P(0, 0, 0.618), MATS["body_deep"], bevel=0.007, segments=2))
    o.append(add_box("top_edge", (RACK_W, 0.006, 0.006), P(0, -RACK_D / 2 - 0.001, 0.618),
                     MATS["body_mid"]))
    o.append(add_box("top_accent", (0.17, 0.006, 0.007), P(0, -RACK_D / 2 - 0.003, 0.618 + 0.008),
                     MATS["teal"]))
    # back panel
    o.append(add_box("back_panel", (0.500, 0.008, 0.522), P(0, RACK_D / 2 - 0.025, 0.334), MATS["body_black"]))
    # four feet
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        o.append(add_cyl(f"foot_{i}", 0.022, 0.030, P(sx * 0.215, sy * 0.155, 0.015),
                         MATS["body_mid"], vertices=14, bevel=0.004))
    # mounting rails
    for sx, tag in ((-1, "L"), (1, "R")):
        o.append(add_box(f"rail_{tag}", (0.020, 0.014, 0.548), P(sx * 0.230, -0.195, (Z0 + Z1) / 2),
                         MATS["metal_dark"], bevel=0.002))
        for i in range(12):
            o.append(add_box(f"rail_hole_{tag}_{i}", (0.0075, 0.002, 0.0075),
                             P(sx * 0.230, -0.2025, z_u(i + 1)), MATS["port"]))
    # blanking panels U1..U7
    for u in range(1, 8):
        z = z_u(u)
        o.append(add_box(f"blank_{u}", (0.456, 0.010, U - 0.005), P(0, -0.198, z),
                         MATS["body_deep"], bevel=0.0018))
        for j in range(3):
            zz = z + (j - 1) * 0.007
            o.append(add_box(f"blank_vent_{u}_{j}", (0.265, 0.002, 0.0032), P(0, -0.2042, zz),
                             MATS["port"]))
        # short accent on the blanking panel
        o.append(add_box(f"blank_accent_{u}", (0.045, 0.002, 0.003), P(-0.185, -0.2042, z), MATS["teal"]))
        for sx in (-1, 1):
            for sz in (-1, 1):
                add_screw(o, f"blank_screw_{u}_{sx}_{sz}", sx * 0.226 + ox, z + sz * 0.013, y=-0.2055 + oy, r=0.0032)
    return o


# --------------------------------------------------------------------------
# 2. PATCH PANEL 24 PORT (1U)
# --------------------------------------------------------------------------
def build_patch_panel(ox=0.0, oy=0.0, oz=0.0):
    o = []
    d, h = 0.055, U
    fy = -d / 2

    def P(x, y, z):
        return (x + ox, y + oy, z + oz)

    o.append(add_box("pp_body", (W_EQ, d - 0.004, h - 0.002), P(0, 0.002, 0), MATS["body_dark"], bevel=0.002))
    o.append(add_box("pp_plate", (W_EQ, 0.004, h), P(0, -d / 2 + 0.002, 0), MATS["body_black"], bevel=0.0015))
    # 24 ports, 2 rows x 12
    for row, rz in enumerate((-0.0105, 0.0105)):
        for col in range(12):
            x = -0.190 + col * (0.380 / 11)
            add_port(o, f"pp_port_{row}_{col}", x + ox, rz + oz, fy + oy, w=0.021, h=0.0145,
                     mat_out=MATS["body_mid"], mat_in=MATS["port"], mat_pin=MATS["gold"])
    # numbering / label strips
    o.append(add_box("pp_label", (0.350, 0.0015, 0.0038), P(0, fy - 0.0012, 0.0195), MATS["white"]))
    o.append(add_box("pp_label2", (0.350, 0.0015, 0.0032), P(0, fy - 0.0012, -0.0195), MATS["body_mid"]))
    for sx in (-1, 1):
        o.append(add_box(f"pp_group_{sx}", (0.0045, 0.002, 0.030), P(sx * 0.213, fy - 0.001, 0), MATS["teal"]))
        for sz in (-1, 1):
            add_screw(o, f"pp_screw_{sx}_{sz}", sx * 0.232 + ox, sz * 0.0125 + oz, y=fy - 0.002 + oy)
    return o


# --------------------------------------------------------------------------
# 3. SWITCH 24 PORT (1U, 2 baris port + 2 SFP)
# --------------------------------------------------------------------------
def build_switch24(ox=0.0, oy=0.0, oz=0.0):
    o = []
    d, h = 0.160, U
    fy = -d / 2

    def P(x, y, z):
        return (x + ox, y + oy, z + oz)

    o.append(add_box("sw_body", (W_EQ, d, h - 0.002), P(0, 0.003, 0), MATS["body_dark"], bevel=0.003))
    o.append(add_box("sw_plate", (W_EQ, 0.006, h), P(0, -d / 2 + 0.003, 0), MATS["body_black"], bevel=0.0015))
    # top vent slots
    for j in range(5):
        o.append(add_box(f"sw_topvent_{j}", (0.25, 0.004, 0.0015), P(-0.04, 0.045 + j * 0.012, h / 2 - 0.001),
                         MATS["port"]))
    # 24 RJ45 ports
    for row, rz in enumerate((-0.0095, 0.0095)):
        for col in range(12):
            x = -0.204 + col * 0.0270
            add_port(o, f"sw_port_{row}_{col}", x + ox, rz + oz, fy + oy, w=0.0205, h=0.0128,
                     mat_out=MATS["metal_dark"], mat_in=MATS["port"], mat_pin=MATS["gold"])
    # 2 SFP cages
    for k, rz in enumerate((-0.0095, 0.0095)):
        add_port(o, f"sw_sfp_{k}", 0.150 + ox, rz + oz, fy + oy, w=0.032, h=0.0165,
                 mat_out=MATS["metal"], mat_in=MATS["port"], mat_pin=None)
    # status LEDs
    for i in range(8):
        o.append(add_box(f"sw_led_{i}", (0.0032, 0.002, 0.0032),
                         P(0.190 + (i % 2) * 0.009, fy - 0.001, 0.011 - (i // 2) * 0.0075),
                         MATS["led_green"] if i not in (2, 5) else MATS["led_amber"]))
    o.append(add_box("sw_label", (0.095, 0.0015, 0.0035), P(-0.155, fy - 0.001, 0.0185), MATS["teal"]))
    for sx in (-1, 1):
        for sz in (-1, 1):
            add_screw(o, f"sw_screw_{sx}_{sz}", sx * 0.232 + ox, sz * 0.0125 + oz, y=fy - 0.002 + oy)
    return o


# --------------------------------------------------------------------------
# 4. ROUTER (1U, WAN + 4 LAN + ventilasi)
# --------------------------------------------------------------------------
def build_router(ox=0.0, oy=0.0, oz=0.0):
    o = []
    d, h = 0.160, U
    fy = -d / 2

    def P(x, y, z):
        return (x + ox, y + oy, z + oz)

    o.append(add_box("rt_body", (W_EQ, d, h - 0.002), P(0, 0.003, 0), MATS["body_dark"], bevel=0.003))
    o.append(add_box("rt_plate", (W_EQ, 0.006, h), P(0, -d / 2 + 0.003, 0), MATS["body_mid"], bevel=0.0015))
    # front grille
    for j in range(9):
        o.append(add_box(f"rt_grille_{j}", (0.105, 0.0025, 0.0022), P(-0.185, fy - 0.001, -0.016 + j * 0.004),
                         MATS["port"]))
    # WAN + 4 LAN
    add_port(o, "rt_wan", -0.102 + ox, 0.0 + oz, fy + oy, w=0.024, h=0.0145,
             mat_out=MATS["blue"], mat_in=MATS["port"], mat_pin=MATS["gold"])
    for i in range(4):
        x = -0.056 + i * 0.030
        add_port(o, f"rt_lan_{i}", x + ox, 0.0 + oz, fy + oy, w=0.022, h=0.014,
                 mat_out=MATS["metal_dark"], mat_in=MATS["port"], mat_pin=MATS["gold"])
    # USB + reset
    o.append(add_box("rt_usb", (0.012, 0.003, 0.006), P(0.090, fy - 0.0012, -0.004), MATS["port"]))
    o.append(add_box("rt_usb_in", (0.008, 0.0015, 0.0028), P(0.090, fy - 0.0025, -0.004), MATS["metal"]))
    o.append(add_cyl("rt_reset", 0.0022, 0.003, (0.112 + ox, fy - 0.001 + oy, -0.004 + oz), MATS["port"], vertices=8,
                     rot=(math.pi / 2, 0, 0)))
    # LEDs
    for i in range(5):
        mat = MATS["led_green"] if i < 4 else MATS["led_amber"]
        o.append(add_box(f"rt_led_{i}", (0.0045, 0.002, 0.0032), P(0.145 + i * 0.012, fy - 0.001, 0.0095),
                         mat))
    o.append(add_box("rt_label", (0.075, 0.0015, 0.0035), P(0.155, fy - 0.001, -0.0115), MATS["white"]))
    o.append(add_box("rt_accent", (0.048, 0.002, 0.004), P(-0.188, fy - 0.001, 0.0185), MATS["blue"]))
    for sx in (-1, 1):
        for sz in (-1, 1):
            add_screw(o, f"rt_screw_{sx}_{sz}", sx * 0.232 + ox, sz * 0.0125 + oz, y=fy - 0.002 + oy)
    return o


# --------------------------------------------------------------------------
# 5. SERVER 1U (4 hot-swap bay + panel kontrol)
# --------------------------------------------------------------------------
def build_server1u(ox=0.0, oy=0.0, oz=0.0):
    o = []
    d, h = 0.260, U
    fy = -d / 2

    def P(x, y, z):
        return (x + ox, y + oy, z + oz)

    o.append(add_box("sv_body", (W_EQ, d, h - 0.002), P(0, 0.003, 0), MATS["body_dark"], bevel=0.003))
    o.append(add_box("sv_plate", (W_EQ, 0.006, h), P(0, -d / 2 + 0.003, 0), MATS["body_black"], bevel=0.0015))
    # top cover lines / vents
    for j in range(4):
        o.append(add_box(f"sv_topvent_{j}", (0.26, 0.035, 0.0015), P(0.0, 0.010 + j * 0.045, h / 2 - 0.001),
                         MATS["port"]))
    # 4 drive bays
    bays = (-0.188, -0.082, 0.024, 0.130)
    for i, cx in enumerate(bays):
        o.append(add_box(f"sv_bay_{i}", (0.100, 0.005, 0.032), P(cx, fy - 0.0025, 0), MATS["body_mid"], bevel=0.0015))
        o.append(add_box(f"sv_bay_face_{i}", (0.079, 0.003, 0.025), P(cx - 0.006, fy - 0.006, 0), MATS["body_deep"]))
        o.append(add_box(f"sv_bay_tab_{i}", (0.006, 0.004, 0.027), P(cx + 0.041, fy - 0.006, 0), MATS["teal"]))
        o.append(add_box(f"sv_bay_label_{i}", (0.040, 0.0015, 0.005), P(cx - 0.006, fy - 0.008, 0.004), MATS["white"]))
        o.append(add_box(f"sv_bay_led_{i}", (0.004, 0.0015, 0.003), P(cx - 0.032, fy - 0.008, -0.007),
                         MATS["led_green"] if i != 1 else MATS["led_amber"]))
    # control strip on the right
    o.append(add_box("sv_ctrl_plate", (0.056, 0.003, 0.034), P(0.202, fy - 0.0015, 0), MATS["body_deep"]))
    o.append(add_box("sv_ctrl_led0", (0.004, 0.002, 0.0032), P(0.184, fy - 0.004, 0.010), MATS["led_green"]))
    o.append(add_box("sv_ctrl_led1", (0.004, 0.002, 0.0032), P(0.193, fy - 0.004, 0.010), MATS["blue"]))
    o.append(add_box("sv_ctrl_led2", (0.004, 0.002, 0.0032), P(0.202, fy - 0.004, 0.010), MATS["led_amber"]))
    o.append(add_box("sv_ctrl_usb", (0.012, 0.003, 0.005), P(0.197, fy - 0.004, -0.005), MATS["port"]))
    o.append(add_cyl("sv_ctrl_power", 0.007, 0.005, (0.222 + ox, fy - 0.005 + oy, -0.002 + oz), MATS["metal"],
                     vertices=14, rot=(math.pi / 2, 0, 0)))
    o.append(add_cyl("sv_ctrl_power_ring", 0.0085, 0.0025, (0.222 + ox, fy - 0.003 + oy, -0.002 + oz),
                     MATS["blue"], vertices=14, rot=(math.pi / 2, 0, 0)))
    for sx in (-1, 1):
        for sz in (-1, 1):
            add_screw(o, f"sv_screw_{sx}_{sz}", sx * 0.237 + ox, sz * 0.0125 + oz, y=fy - 0.002 + oy, r=0.0033)
    return o


# --------------------------------------------------------------------------
# 6. ACCESS POINT (WiFi 6, 2 antena)
# --------------------------------------------------------------------------
def build_access_point(ox=0.0, oy=0.0, oz=0.0):
    o = []
    def P(x, y, z):
        return (x + ox, y + oy, z + oz)

    o.append(add_box("ap_body", (0.200, 0.132, 0.022), P(0, 0, 0), MATS["ap_white"], bevel=0.009, segments=2))
    o.append(add_box("ap_top_inlay", (0.168, 0.100, 0.004), P(0, 0, 0.011), MATS["body_mid"], bevel=0.002, segments=1))
    # status ring + logo line
    o.append(add_cyl("ap_ring", 0.028, 0.0025, P(0, 0.006, 0.0135), MATS["teal"], vertices=24))
    o.append(add_cyl("ap_ring_in", 0.019, 0.0028, P(0, 0.006, 0.0138), MATS["body_mid"], vertices=24))
    o.append(add_box("ap_logo", (0.058, 0.005, 0.002), P(0, -0.034, 0.0135), MATS["blue"]))
    # 6 vents on top
    for j in range(6):
        o.append(add_box(f"ap_vent_{j}", (0.036, 0.0026, 0.0015), P(-0.058, -0.018 + j * 0.010, 0.0135),
                         MATS["port"]))
    # mounting plate under the body
    o.append(add_box("ap_mount", (0.120, 0.078, 0.008), P(0, 0, -0.013), MATS["body_dark"], bevel=0.003))
    # antennas + hinges
    for sx, tag in ((-1, "L"), (1, "R")):
        o.append(add_cyl(f"ap_hinge_{tag}", 0.008, 0.022, P(sx * 0.062, 0.052, 0.010), MATS["body_mid"],
                         vertices=12, rot=(math.pi / 2, 0, 0)))
        ang_y = sx * 0.16
        ang_x = 0.10
        h_ant = 0.135
        # antenna oriented mostly upward, leaning slightly outward
        axis = Vector((math.sin(ang_y), -math.sin(ang_x), math.cos(ang_y) * math.cos(ang_x)))
        center = Vector(P(sx * 0.062, 0.052, 0.010)) + axis * (h_ant / 2)
        rot = axis.to_track_quat("Z", "Y").to_euler()
        o.append(add_cyl(f"ap_antenna_{tag}", 0.0058, h_ant, center, MATS["body_mid"], vertices=10, rot=rot))
    return o


# --------------------------------------------------------------------------
# 7. KABEL UTP (patch cable dengan dua konektor RJ45)
# --------------------------------------------------------------------------
def build_kabel_utp(ox=0.0, oy=0.0, oz=0.0):
    o = []
    def P(x, y, z):
        return (x + ox, y + oy, z + oz)

    # S-curve on the XY plane
    pts = bezier(P(-0.235, 0.020, 0.012), P(-0.090, 0.190, 0.022), P(0.090, -0.155, 0.022),
                 P(0.235, 0.020, 0.012), n=36)
    o.append(add_tube("utp_cable", pts, 0.0050, MATS["cable_blue"], bevel_res=2))
    for sx, tag in ((-1, "L"), (1, "R")):
        x_conn = sx * 0.255
        # boot (strain relief)
        o.append(add_box(f"utp_boot_{tag}", (0.022, 0.013, 0.013), P(sx * 0.238, 0.020, 0.012),
                         MATS["body_mid"], bevel=0.002))
        # connector body (clear-ish gray)
        o.append(add_box(f"utp_plug_{tag}", (0.032, 0.017, 0.014), P(x_conn, 0.020, 0.012),
                         MATS["ap_white"], bevel=0.0015))
        # latch
        o.append(add_box(f"utp_latch_{tag}", (0.020, 0.008, 0.003), P(x_conn - sx * 0.004, 0.025, 0.0205),
                         MATS["ap_white"]))
        # gold contacts at the far edge
        for j in range(4):
            o.append(add_box(f"utp_pin_{tag}_{j}", (0.004, 0.003, 0.010),
                             P(x_conn + sx * 0.015, 0.0135 + j * 0.0036, 0.012), MATS["gold"]))
    return o


# --------------------------------------------------------------------------
# combined assembly (rack + devices + patch cords + AP)
# --------------------------------------------------------------------------
def build_combined_parts():
    """Kembalikan list objek mesh (belum di-join) untuk rak lengkap."""
    parts = []
    parts.append(join_objects(build_rack_frame(), "Rack_12U", origin_world=(0, 0, 0)))

    # device specs: (name, builder, depth, U position, offset_y formula)
    devs = [
        ("Patch_Panel", build_patch_panel, 0.055, 12),
        ("Switch_24_A", build_switch24, 0.160, 11),
        ("Router", build_router, 0.160, 10),
        ("Server_1U_A", build_server1u, 0.260, 9),
        ("Server_1U_B", build_server1u, 0.260, 8),
    ]
    for name, fn, depth, u in devs:
        objs = fn(0.0, FRONT_Y + depth / 2, z_u(u))
        parts.append(join_objects(objs, name, origin_world=(0, FRONT_Y + depth / 2, z_u(u))))

    # Access point on top, toward the right-rear
    ap = build_access_point(0.125, 0.050, TOP_Z + 0.012)
    parts.append(join_objects(ap, "Access_Point", origin_world=(0.125, 0.050, TOP_Z + 0.012)))

    # Patch cords between patch panel (U12) and switch (U11)
    cable_mats = [MATS["cable_blue"], MATS["cable_teal"], MATS["cable_amber"],
                  MATS["cable_blue"], MATS["cable_teal"]]
    cable_objs = []
    z12, z11 = z_u(12), z_u(11)
    # (patch col, patch row, switch col, switch row)
    pairs = [(1, 0, 0, 0), (4, 0, 3, 0), (7, 0, 6, 0), (2, 1, 1, 1), (9, 1, 8, 1)]
    for i, (pc, pr, sc, sr) in enumerate(pairs):
        px = -0.190 + pc * (0.380 / 11)
        pz = z12 + (-0.0105 if pr == 0 else 0.0105)
        sx = -0.204 + sc * 0.0270
        sz = z11 + (-0.0095 if sr == 0 else 0.0095)
        bulge = 0.070 + 0.012 * (i % 3)
        pts = bezier((px, FRONT_Y - 0.004, pz),
                     (px - 0.010, FRONT_Y - bulge, pz - 0.010),
                     (sx + 0.006, FRONT_Y - bulge, sz + 0.014),
                     (sx, FRONT_Y - 0.004, sz), n=20)
        cable_objs.append(add_tube(f"patchcord_{i}", pts, 0.0042, cable_mats[i], bevel_res=1))
        # small strain-relief boots at both ends
        cable_objs.append(add_box(f"boot_a_{i}", (0.011, 0.014, 0.011), (px, FRONT_Y - 0.013, pz),
                                  MATS["body_mid"], bevel=0.0015))
        cable_objs.append(add_box(f"boot_b_{i}", (0.011, 0.014, 0.011), (sx, FRONT_Y - 0.013, sz),
                                  MATS["body_mid"], bevel=0.0015))
    parts.append(join_objects(cable_objs, "Cables", origin_world=(0, FRONT_Y - 0.08, (z12 + z11) / 2)))
    return parts


# --------------------------------------------------------------------------
# studio: lights, camera, render
# --------------------------------------------------------------------------
def setup_render(res=(1000, 1000), transparent=True, samples=48):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0
    try:
        scene.eevee.taa_render_samples = samples
    except Exception:
        pass
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.012, 0.024, 0.045, 1.0) if not transparent else (0.035, 0.050, 0.075, 1.0)
    bg.inputs[1].default_value = 0.55


def add_area(name, loc, target, energy, color=(1, 1, 1), size=2.0):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = energy
    data.color = color
    data.shape = "DISK"
    data.size = size
    ob = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(ob)
    ob.location = loc
    look_at(ob, target)
    return ob


def add_studio_lights(center, scale=1.0):
    c = Vector(center)
    s = scale
    add_area("Key", c + Vector((1.5, -2.0, 1.8)) * s, c, 420 * s * s, (0.90, 0.96, 1.0), 2.2 * s)
    add_area("Fill", c + Vector((-2.0, -1.1, 0.6)) * s, c, 170 * s * s, (0.72, 0.85, 1.0), 2.8 * s)
    add_area("Rim", c + Vector((0.4, 2.0, 1.9)) * s, c, 520 * s * s, (0.55, 0.90, 1.0), 1.8 * s)


def look_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def world_bbox(objs):
    pts = []
    for o in objs:
        if o.type == "MESH":
            for c in o.bound_box:
                pts.append(o.matrix_world @ Vector(c))
    xs, ys, zs = zip(*[(p.x, p.y, p.z) for p in pts])
    mn, mx = Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))
    return mn, mx


def add_camera_ortho(center, diag, direction=(0.95, -1.55, 0.72), scale=1.16):
    data = bpy.data.cameras.new("Camera")
    data.type = "ORTHO"
    data.ortho_scale = diag * scale
    data.clip_start = 0.01
    data.clip_end = 100
    cam = bpy.data.objects.new("Camera", data)
    bpy.context.collection.objects.link(cam)
    cam.location = Vector(center) + Vector(direction).normalized() * 4.0
    look_at(cam, center)
    bpy.context.scene.camera = cam
    return cam


def add_camera_persp(center, direction, distance, lens=58):
    data = bpy.data.cameras.new("Camera")
    data.lens = lens
    data.clip_start = 0.01
    data.clip_end = 100
    cam = bpy.data.objects.new("Camera", data)
    bpy.context.collection.objects.link(cam)
    cam.location = Vector(center) + Vector(direction).normalized() * distance
    look_at(cam, center)
    bpy.context.scene.camera = cam
    return cam


def add_floor(z=-0.001):
    o = add_box("Studio_Floor", (8, 8, 0.004), (0, 0, z - 0.002), MATS["floor"])
    return o


def render_still(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def export_asset(objs, slug):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    glb = os.path.join(DIR_EXPORT, slug + ".glb")
    fbx = os.path.join(DIR_EXPORT, slug + ".fbx")
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_apply=True,
                              export_yup=True, export_cameras=False, export_lights=False, export_animations=False)
    bpy.ops.export_scene.fbx(filepath=fbx, use_selection=True, apply_scale_options="FBX_SCALE_ALL",
                             axis_forward="-Z", axis_up="Y", path_mode="AUTO")
    return glb, fbx


def stats_for(obj_or_objs, slug, label, glb=None, fbx=None, blend=None, render=None):
    objs = obj_or_objs if isinstance(obj_or_objs, (list, tuple)) else [obj_or_objs]
    tri = 0
    mats = set()
    for o in objs:
        if o.type != "MESH":
            continue
        o.data.calc_loop_triangles()
        tri += len(o.data.loop_triangles)
        for m in o.data.materials:
            if m:
                mats.add(m.name)
    mn, mx = world_bbox(objs)
    dims = mx - mn
    st = {
        "slug": slug, "nama": label,
        "triangles": tri,
        "material_count": len(mats),
        "materials": sorted(mats),
        "dimensi_m": [round(dims.x, 4), round(dims.y, 4), round(dims.z, 4)],
        "tinggi_m": round(dims.z, 4),
        "lebar_m": round(dims.x, 4),
        "glb_kb": round(os.path.getsize(glb) / 1024, 1) if glb else None,
        "fbx_kb": round(os.path.getsize(fbx) / 1024, 1) if fbx else None,
        "blend_kb": round(os.path.getsize(blend) / 1024, 1) if blend else None,
        "render": os.path.basename(render) if render else None,
    }
    return st


def render_asset_cycle(slug, label, builder, camera_direction=(0.95, -1.55, 0.72), res=(1000, 1000)):
    reset_scene()
    objs = builder()
    if not isinstance(objs, (list, tuple)):
        objs = [objs]
    joined = join_objects(objs, slug, origin_world=(0, 0, 0))
    mn, mx = world_bbox([joined])
    center = (mn + mx) / 2
    diag = (mx - mn).length
    # export first (clean scene for selection)
    glb, fbx = export_asset([joined], slug)

    # studio
    setup_render(res=res, transparent=True, samples=56)
    add_studio_lights(center, scale=max(1.0, diag / 0.62))
    add_camera_ortho(center, diag, camera_direction, scale=1.18)
    blend_path = os.path.join(DIR_BLEND, slug + ".blend")
    # save blend before render so relative output paths are harmless
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    render_path = os.path.join(DIR_RENDER, "aset_" + slug + ".png")
    render_still(render_path)
    st = stats_for([joined], slug, label, glb=glb, fbx=fbx, blend=blend_path, render=render_path)
    st["scene"] = "aset"
    print(f"[ASSET] {slug}: {st['triangles']} tris, {st['material_count']} mats, {st['glb_kb']} KB GLB")
    return st


def main():
    # ---------- 1) seven standalone assets ----------
    assets = [
        ("rack_12u", "Rack 12U", lambda: build_rack_frame(), (0.95, -1.55, 0.72)),
        ("patch_panel", "Patch Panel 24 Port", lambda: build_patch_panel(), (0.80, -1.60, 0.62)),
        ("switch_24", "Switch 24 Port", lambda: build_switch24(), (0.80, -1.60, 0.62)),
        ("router", "Router", lambda: build_router(), (0.80, -1.60, 0.62)),
        ("server_1u", "Server 1U", lambda: build_server1u(), (0.85, -1.55, 0.66)),
        ("access_point", "Access Point WiFi 6", lambda: build_access_point(), (0.95, -1.55, 0.82)),
        ("kabel_utp", "Kabel UTP", lambda: build_kabel_utp(), (0.55, -0.95, 1.10)),
    ]
    report = {"generator": "Blender " + bpy.app.version_string, "satuan": "meter", "aset": [], "rak_lengkap": None}
    for slug, label, fn, camdir in assets:
        st = render_asset_cycle(slug, label, fn, camera_direction=camdir)
        report["aset"].append(st)
        # copy glb untuk web (hanya model rak lengkap yang dipakai di AR, aset lain tetap disalin untuk dokumentasi)
        copy_path = os.path.join(DIR_APP_MODEL, slug + ".glb")
        with open(os.path.join(DIR_EXPORT, slug + ".glb"), "rb") as src, open(copy_path, "wb") as dst:
            dst.write(src.read())
        # copy render for web
        with open(os.path.join(DIR_RENDER, "aset_" + slug + ".png"), "rb") as src, \
                open(os.path.join(DIR_APP_RENDER, slug + ".png"), "wb") as dst:
            dst.write(src.read())

    # ---------- 2) combined rack ----------
    reset_scene()
    parts = build_combined_parts()
    # export combined GLB/FBX
    glb, fbx = export_asset(parts, "rack_12u_lengkap")
    with open(glb, "rb") as src, open(os.path.join(DIR_APP_MODEL, "rack.glb"), "wb") as dst:
        dst.write(src.read())
    mn, mx = world_bbox(parts)
    center = (mn + mx) / 2
    diag = (mx - mn).length
    total_tris = sum((p.data.calc_loop_triangles() or len(p.data.loop_triangles)) for p in parts if p.type == "MESH")
    # export & render hero (dark studio with floor)
    setup_render(res=(1600, 1200), transparent=False, samples=96)
    add_floor()
    add_studio_lights(Vector((0, 0, 0.38)), scale=1.28)
    add_camera_persp(Vector((0.0, 0.0, 0.385)), (0.92, -1.75, 0.66), distance=2.12, lens=58)
    blend_path = os.path.join(DIR_BLEND, "AR-NetRack_Rack12U_Lengkap.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    hero_path = os.path.join(DIR_RENDER, "rak_lengkap_hero.png")
    render_still(hero_path)
    with open(hero_path, "rb") as src, open(os.path.join(DIR_APP_RENDER, "rak_lengkap_hero.png"), "wb") as dst:
        dst.write(src.read())
    # front view (portrait)
    bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = 1200, 1400
    cam = add_camera_persp(Vector((0.0, 0.0, 0.385)), (0.0, -1.0, 0.08), distance=2.0, lens=62)
    front_path = os.path.join(DIR_RENDER, "rak_lengkap_depan.png")
    render_still(front_path)
    with open(front_path, "rb") as src, open(os.path.join(DIR_APP_RENDER, "rak_lengkap_depan.png"), "wb") as dst:
        dst.write(src.read())

    st_comb = stats_for(parts, "rack_12u_lengkap", "Rak 12U Lengkap (rak + 5 perangkat + AP + kabel)",
                        glb=glb, fbx=fbx, blend=blend_path, render=hero_path)
    st_comb["scene"] = "rak_lengkap"
    st_comb["komponen"] = [p.name for p in parts]
    st_comb["jumlah_objek"] = len(parts)
    st_comb["triangles"] = total_tris
    st_comb["dimensi_m"] = [round(v, 4) for v in (mx - mn)]
    st_comb["tinggi_m"] = round((mx - mn).z, 4)
    st_comb["lebar_m"] = round((mx - mn).x, 4)
    report["rak_lengkap"] = st_comb
    report["total_triangles_tujuh_aset"] = sum(a["triangles"] for a in report["aset"])
    report["total_glb_aset_kb"] = round(sum(a["glb_kb"] for a in report["aset"]), 1)
    print(f"[COMBINED] {st_comb['triangles']} tris, {st_comb['material_count']} mats, {st_comb['glb_kb']} KB GLB, "
          f"dimensi {st_comb['dimensi_m']}")

    # ---------- 3) wireframe render ----------
    reset_scene()
    wparts = build_combined_parts()
    wire_mat = make_mat("M_Wire", "#38BDF8", 0.0, 0.4, "#22D3EE", 2.5)
    # only keep wireframe copies
    for p in wparts:
        dup = p.copy()
        dup.data = p.data.copy()
        bpy.context.collection.objects.link(dup)
        dup.name = p.name + "_wire"
        dup.data.materials.clear()
        dup.data.materials.append(wire_mat)
        mod = dup.modifiers.new("Wire", "WIREFRAME")
        mod.thickness = 0.0028
        mod.use_even_offset = True
        p.hide_render = True
        p.hide_viewport = True
    setup_render(res=(1400, 1050), transparent=False, samples=48)
    bpy.context.scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.004, 0.010, 0.020, 1.0)
    add_floor(z=-0.005)
    add_studio_lights(Vector((0, 0, 0.38)), scale=1.15)
    add_camera_persp(Vector((0.0, 0.0, 0.38)), (0.92, -1.75, 0.62), distance=2.85, lens=58)
    wire_path = os.path.join(DIR_RENDER, "rak_lengkap_wireframe.png")
    render_still(wire_path)
    with open(wire_path, "rb") as src, open(os.path.join(DIR_APP_RENDER, "rak_lengkap_wireframe.png"), "wb") as dst:
        dst.write(src.read())

    report["target_triangles_rak"] = "8000-12000"
    report["catatan"] = ("Semua angka dihitung dari mesh final di Blender setelah modifier diterapkan. "
                         "Dimensi dalam meter; sumbu X lebar, Y kedalaman, Z tinggi.")
    out_json = os.path.join(BASE, "laporan_aset.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print("[REPORT] saved", out_json)


if __name__ == "__main__":
    main()
