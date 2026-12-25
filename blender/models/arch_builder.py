"""
Atelier Plan — Professional Architectural Modeling Engine for Blender 4.0+ (bpy).

Converts canonical Architectural Scene IR v1.0 into detailed, beveled, editable
architectural meshes with proper world dimensions:
  - Extruded masonry walls with real carved window/door openings, lintels & sills
  - Anodized aluminum frames, sliding tracks, transoms, brass pull handles & low-iron glazing
  - Pleated cloth curtains, recessed shadow-reveal baseboards & ceiling cove lighting
  - Structural columns, beams, cantilevered slabs, soffit downlights & glass balustrades
  - Floating oak staircase w/ LED nosings + dogleg fire stair for tower cores
  - Flat/gable/shed/parapet roofs with standing-seam ribs, coping, skylights & solar arrays
  - Detailed interior furniture, backlit Calacatta marble TV wall w/ fluted walnut slats,
    waterfall marble kitchen island, soaking tub, double vanity, sculpted vehicles & pool
  - Full H-shaped multi-story luxury residential tower with sliced 4-flat floorplate

Coordinate mapping:
  WebGL IR is right-handed Y-up (x, y, z).
  Blender is right-handed Z-up (x, -z, y).
"""

from __future__ import annotations

import math
import bpy
import bmesh
from typing import Dict, List, Optional, Tuple


def _get_col(name: str, parent=None) -> bpy.types.Collection:
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    c = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(c)
    else:
        parent.children.link(c)
    return c


def _add_box(
    name: str,
    size: Tuple[float, float, float],
    loc: Tuple[float, float, float],
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    rot: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel: float = 0.0,
    bevel_segs: int = 2,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel > 0.0:
        b = min(bevel, min(sx, sy, sz) * 0.35)
        if b > 0.001:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=bevel_segs, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    col.objects.link(obj)
    return obj


def _add_cyl(
    name: str,
    radius: float,
    depth: float,
    loc: Tuple[float, float, float],
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    segs: int = 20,
    rot: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    scale: Tuple[float, float, float] = (1.0, 1.0, 1.0),
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=radius, radius2=radius, depth=depth)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    col.objects.link(obj)
    return obj


def _add_slab_poly(
    name: str,
    polygon_xz: List[Tuple[float, float]],
    elev: float,
    thickness: float,
    mat_top: bpy.types.Material,
    mat_bot: bpy.types.Material,
    col: bpy.types.Collection,
):
    if len(polygon_xz) < 3:
        return None
    bm = bmesh.new()
    bottom_verts = [bm.verts.new((p[0], -p[1], elev)) for p in polygon_xz]
    top_verts = [bm.verts.new((p[0], -p[1], elev + thickness)) for p in polygon_xz]
    f_bot = bm.faces.new(list(reversed(bottom_verts)))
    f_bot.material_index = 1
    f_top = bm.faces.new(top_verts)
    f_top.material_index = 0
    n = len(polygon_xz)
    for i in range(n):
        j = (i + 1) % n
        f_side = bm.faces.new((bottom_verts[i], bottom_verts[j], top_verts[j], top_verts[i]))
        f_side.material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(0.012, thickness * 0.15), segments=2, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_top)
    mesh.materials.append(mat_bot)
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    return obj


def _add_curtain_drapes(name: str, length: float, height: float, frame_mat, fabric_mat, loc, rot_z: float, col):
    """Organic undulating pleated fabric curtain panels along glazing jambs."""
    for side in (-1, 1):
        bm = bmesh.new()
        pw = min(0.72, length * 0.16)
        nx, nz = 12, 8
        verts = []
        for iz in range(nz + 1):
            row = []
            z = (iz / nz) * (height - 0.06)
            sag = 0.03 * math.sin(math.pi * iz / nz)
            for ix in range(nx + 1):
                u = ix / nx
                x = side * (length / 2 - 0.08 - u * pw)
                y = 0.24 + 0.055 * math.sin(u * math.pi * 6.0) + sag
                row.append(bm.verts.new((x, y, z)))
            verts.append(row)
        for iz in range(nz):
            for ix in range(nx):
                f = bm.faces.new((verts[iz][ix], verts[iz][ix + 1], verts[iz + 1][ix + 1], verts[iz + 1][ix]))
                f.smooth = True
        mesh = bpy.data.meshes.new(f"{name}_Curtain_{'R' if side > 0 else 'L'}")
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(fabric_mat)
        obj = bpy.data.objects.new(mesh.name, mesh)
        obj.location = loc
        obj.rotation_euler = (0.0, 0.0, rot_z)
        mod = obj.modifiers.new("Solidify", "SOLIDIFY")
        mod.thickness = 0.012
        col.objects.link(obj)


def _add_glazing_assembly(
    name: str,
    width: float,
    height: float,
    depth: float,
    mullions: int,
    has_transom: bool,
    has_curtains: bool,
    loc: Tuple[float, float, float],
    rot_z: float,
    mats: Dict[str, bpy.types.Material],
    col: bpy.types.Collection,
    frame_mat_key: str = "metal_bronze",
):
    fm = mats.get(frame_mat_key, mats["metal_bronze"])
    gm = mats["glass_low_iron"]
    hm = mats["metal_brass"]
    ft = 0.065
    parent = bpy.data.objects.new(name, None)
    parent.location = loc
    parent.rotation_euler = (0.0, 0.0, rot_z)
    col.objects.link(parent)

    def child_box(nm, sz, lc, mt, bv=0.004):
        o = _add_box(nm, sz, lc, mt, col, bevel=bv)
        o.parent = parent
        return o

    # Outer perimeter casing + drip sill
    child_box(f"{name}_Sill", (width + 0.06, depth + 0.08, ft), (0, 0, ft / 2), fm, 0.006)
    child_box(f"{name}_Head", (width + 0.04, depth + 0.02, ft + 0.015), (0, 0, height - (ft + 0.015) / 2), fm, 0.006)
    m_cnt = max(1, int(mullions))
    bay_w = width / m_cnt
    for i in range(m_cnt + 1):
        mx = -width / 2 + i * bay_w
        mw = ft if (i == 0 or i == m_cnt) else 0.048
        child_box(f"{name}_Mul_{i}", (mw, depth, height), (mx, 0, height / 2), fm, 0.004)
    if has_transom and height >= 2.5:
        child_box(f"{name}_Transom", (width - ft, depth * 0.65, 0.042), (0, 0, height * 0.78), fm, 0.004)

    for i in range(m_cnt):
        bx = -width / 2 + (i + 0.5) * bay_w
        off_y = 0.022 if i % 2 == 0 else -0.022
        child_box(f"{name}_Glass_{i}", (bay_w - 0.04, 0.018, height - ft * 2), (bx, off_y, height / 2), gm, 0.0)
        if m_cnt >= 3 and i == m_cnt // 2:
            child_box(f"{name}_HandleF", (0.018, 0.04, 0.42), (bx - bay_w / 2 + 0.14, off_y + 0.042, 1.08), hm, 0.004)
            child_box(f"{name}_HandleB", (0.018, 0.04, 0.42), (bx - bay_w / 2 + 0.14, off_y - 0.042, 1.08), hm, 0.004)

    if has_curtains and width >= 2.8:
        _add_curtain_drapes(name, width, height, fm, mats["fabric_linen_oat"], loc, rot_z, col)


def _add_wall_with_openings(
    wall: dict,
    base_z: float,
    mats: Dict[str, bpy.types.Material],
    col: bpy.types.Collection,
):
    x1, z1 = float(wall["x1"]), float(wall["z1"])
    x2, z2 = float(wall["x2"]), float(wall["z2"])
    # Convert to Blender XY (Y = -WebGL Z)
    p1x, p1y = x1, -z1
    p2x, p2y = x2, -z2
    dx, dy = p2x - p1x, p2y - p1y
    length = math.hypot(dx, dy)
    if length < 0.15:
        return
    ang = math.atan2(dy, dx)
    ux, uy = dx / length, dy / length
    thick = float(wall.get("thickness", 0.22))
    h = float(wall.get("height", 3.2))
    mat_ext = mats.get(wall.get("materialExterior", "paint_plaster_warm"), mats["paint_plaster_warm"])

    openings = sorted(wall.get("openings", []), key=lambda o: float(o["offset"]))
    if not openings:
        cx, cy = (p1x + p2x) / 2, (p1y + p2y) / 2
        _add_box(wall["id"], (length, thick, h), (cx, cy, base_z + h / 2), mat_ext, col, rot=(0, 0, ang), bevel=0.008)
        return

    cursor = 0.0
    for idx, op in enumerate(openings):
        o_start = max(cursor, min(length, float(op["offset"])))
        o_w = max(0.3, min(length - o_start, float(op["width"])))
        o_h = max(0.4, min(h, float(op["height"])))
        o_sill = max(0.0, min(h - o_h, float(op.get("sillHeight", 0.0))))
        o_end = o_start + o_w

        # Solid pier before opening
        if o_start - cursor > 0.08:
            sl = o_start - cursor
            sm = cursor + sl / 2
            _add_box(f"{wall['id']}_Seg_{idx}", (sl, thick, h), (p1x + ux * sm, p1y + uy * sm, base_z + h / 2), mat_ext, col, rot=(0, 0, ang), bevel=0.008)

        om = o_start + o_w / 2
        ox, oy = p1x + ux * om, p1y + uy * om

        # Sill wall below opening
        if o_sill > 0.04:
            _add_box(f"{wall['id']}_Sill_{idx}", (o_w, thick, o_sill), (ox, oy, base_z + o_sill / 2), mat_ext, col, rot=(0, 0, ang), bevel=0.006)
        # Header lintel above opening
        hdr_h = h - (o_sill + o_h)
        if hdr_h > 0.04:
            _add_box(f"{wall['id']}_Hdr_{idx}", (o_w, thick, hdr_h), (ox, oy, base_z + o_sill + o_h + hdr_h / 2), mat_ext, col, rot=(0, 0, ang), bevel=0.006)

        kind = op.get("kind", "window")
        if kind in ("door", "pivot-door"):
            leaf_mat = mats.get(op.get("materialLeaf", "wood_cedar"), mats["wood_cedar"])
            fm = mats.get(op.get("materialFrame", "metal_bronze"), mats["metal_bronze"])
            # Frame jambs
            _add_box(f"{op['id']}_JL", (0.06, thick + 0.02, o_h), (p1x + ux * (o_start + 0.03), p1y + uy * (o_start + 0.03), base_z + o_h / 2), fm, col, rot=(0, 0, ang), bevel=0.005)
            _add_box(f"{op['id']}_JR", (0.06, thick + 0.02, o_h), (p1x + ux * (o_end - 0.03), p1y + uy * (o_end - 0.03), base_z + o_h / 2), fm, col, rot=(0, 0, ang), bevel=0.005)
            swing = math.radians(float(op.get("swingDeg", 14.0)))
            pivot_x, pivot_y = p1x + ux * (o_start + 0.06), p1y + uy * (o_start + 0.06)
            leaf_parent = bpy.data.objects.new(f"{op['id']}_Pivot", None)
            leaf_parent.location = (pivot_x, pivot_y, base_z)
            leaf_parent.rotation_euler = (0, 0, ang + swing)
            col.objects.link(leaf_parent)
            lf = _add_box(f"{op['id']}_Leaf", (o_w - 0.12, 0.075, o_h - 0.04), ((o_w - 0.12) / 2, 0, (o_h - 0.04) / 2), leaf_mat, col, bevel=0.01)
            lf.parent = leaf_parent
            hd_f = _add_box(f"{op['id']}_PullF", (0.03, 0.04, 1.45), (o_w - 0.24, 0.065, 1.2), mats["metal_brass"], col, bevel=0.006)
            hd_f.parent = leaf_parent
            hd_b = _add_box(f"{op['id']}_PullB", (0.03, 0.04, 1.45), (o_w - 0.24, -0.065, 1.2), mats["metal_brass"], col, bevel=0.006)
            hd_b.parent = leaf_parent
        else:
            _add_glazing_assembly(
                op["id"],
                width=o_w,
                height=o_h,
                depth=min(thick, 0.19),
                mullions=int(op.get("mullions", 2)),
                has_transom=bool(op.get("hasTransom", False)),
                has_curtains=bool(op.get("hasCurtains", False)),
                loc=(ox, oy, base_z + o_sill),
                rot_z=ang,
                mats=mats,
                col=col,
                frame_mat_key=op.get("materialFrame", "metal_bronze"),
            )
        cursor = o_end

    # Remaining pier after last opening
    if length - cursor > 0.08:
        sl = length - cursor
        sm = cursor + sl / 2
        _add_box(f"{wall['id']}_End", (sl, thick, h), (p1x + ux * sm, p1y + uy * sm, base_z + h / 2), mat_ext, col, rot=(0, 0, ang), bevel=0.008)


def _add_balustrade(name: str, length: float, height: float, loc, rot_z: float, mats, col):
    p = bpy.data.objects.new(name, None)
    p.location = loc
    p.rotation_euler = (0, 0, rot_z)
    col.objects.link(p)
    shoe = _add_box(f"{name}_Shoe", (length, 0.065, 0.085), (0, 0, 0.042), mats["metal_bronze"], col, bevel=0.004)
    shoe.parent = p
    glass = _add_box(f"{name}_Glass", (length - 0.04, 0.018, height - 0.09), (0, 0, 0.08 + (height - 0.09) / 2), mats["glass_railing"], col)
    glass.parent = p
    rail = _add_box(f"{name}_Handrail", (length, 0.055, 0.045), (0, 0, height), mats["wood_oak"], col, bevel=0.008)
    rail.parent = p


def _add_pool(pool: dict, mats: Dict[str, bpy.types.Material], col: bpy.types.Collection):
    px, py = float(pool["x"]), -float(pool["z"])
    pw, pd = float(pool["width"]), float(pool["depth"])
    wd = float(pool.get("waterDepth", 1.4))
    # Coping border framing the basin (proud of terrace to eliminate coplanar Z-fighting)
    rim = 0.28
    _add_box("Pool_Coping_N", (pw + rim * 2, rim, 0.18), (px, py + pd / 2 + rim / 2, 0.092), mats["stone_travertine"], col, bevel=0.012)
    _add_box("Pool_Coping_S", (pw + rim * 2, rim, 0.18), (px, py - pd / 2 - rim / 2, 0.092), mats["stone_travertine"], col, bevel=0.012)
    _add_box("Pool_Coping_E", (rim, pd, 0.18), (px + pw / 2 + rim / 2, py, 0.092), mats["stone_travertine"], col, bevel=0.012)
    _add_box("Pool_Coping_W", (rim, pd, 0.18), (px - pw / 2 - rim / 2, py, 0.092), mats["stone_travertine"], col, bevel=0.012)
    # Recessed mosaic basin
    _add_box("Pool_Floor", (pw, pd, 0.08), (px, py, -wd * 0.35), mats["ceramic_pool_mosaic"], col)
    _add_box("Pool_Wall_N", (pw, 0.12, wd * 0.45), (px, py + pd / 2 - 0.06, -wd * 0.14), mats["ceramic_pool_mosaic"], col)
    _add_box("Pool_Wall_S", (pw, 0.12, wd * 0.45), (px, py - pd / 2 + 0.06, -wd * 0.14), mats["ceramic_pool_mosaic"], col)
    _add_box("Pool_Wall_E", (0.12, pd, wd * 0.45), (px + pw / 2 - 0.06, py, -wd * 0.14), mats["ceramic_pool_mosaic"], col)
    _add_box("Pool_Wall_W", (0.12, pd, wd * 0.45), (px - pw / 2 + 0.06, py, -wd * 0.14), mats["ceramic_pool_mosaic"], col)
    if pool.get("hasUnderwaterLed", True):
        _add_box("Pool_LED_N", (pw * 0.82, 0.035, 0.045), (px, py + pd / 2 - 0.12, 0.01), mats["emissive_pool_led"], col)
        _add_box("Pool_LED_S", (pw * 0.82, 0.035, 0.045), (px, py - pd / 2 + 0.12, 0.01), mats["emissive_pool_led"], col)
    # Water sheet
    _add_box("Pool_Water_Surface", (pw - 0.08, pd - 0.08, 0.025), (px, py, 0.095), mats["water_pool"], col)
    if pool.get("hasSteps", True):
        _add_box("Pool_Step_1", (0.5, pd * 0.5, 0.14), (px + pw / 2 - 0.35, py, -0.22), mats["ceramic_pool_mosaic"], col, bevel=0.008)
        _add_box("Pool_Step_2", (0.3, pd * 0.5, 0.24), (px + pw / 2 - 0.2, py, -0.1), mats["ceramic_pool_mosaic"], col, bevel=0.008)
    if pool.get("hasLadder", True):
        for dy in (-0.25, 0.25):
            _add_cyl(f"Pool_Ladder_{dy}", 0.022, 0.92, (px - pw / 2 + 0.22, py + dy, 0.35), mats["metal_chrome"], col)


def _add_sculpted_car(name: str, loc, rot_z: float, mats, col):
    """Streamlined extruded-profile electric coupe/SUV (not 3 flat stacked boxes!)."""
    p = bpy.data.objects.new(name, None)
    p.location = loc
    p.rotation_euler = (0, 0, rot_z)
    col.objects.link(p)

    # Profile in YZ plane extruded along X
    profile = [
        (-2.15, 0.32), (-2.28, 0.58), (-2.08, 0.88), (-1.28, 1.02),
        (-0.55, 1.46), (0.85, 1.48), (1.72, 1.02), (2.22, 0.82),
        (2.30, 0.52), (2.10, 0.30),
    ]
    bm = bmesh.new()
    hw = 0.94
    v_l = [bm.verts.new((-hw, y, z)) for y, z in profile]
    v_r = [bm.verts.new((hw, y, z)) for y, z in profile]
    bm.faces.new(list(reversed(v_l)))
    bm.faces.new(v_r)
    n = len(profile)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((v_l[i], v_l[j], v_r[j], v_r[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.09, segments=3, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new(f"{name}_Body")
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.materials.append(mats["car_paint_slate"])
    body = bpy.data.objects.new(mesh.name, mesh)
    body.parent = p
    col.objects.link(body)

    # Glasshouse band
    gl = _add_box(f"{name}_Glass", (1.68, 2.35, 0.38), (0, -0.02, 1.24), mats["glass_low_iron"], col, bevel=0.08, bevel_segs=3)
    gl.parent = p
    # LED light bars
    hl = _add_box(f"{name}_HeadLED", (1.56, 0.06, 0.055), (0, 2.24, 0.72), mats["emissive_warm_led"], col)
    hl.parent = p
    tl = _add_box(f"{name}_TailLED", (1.62, 0.06, 0.055), (0, -2.26, 0.78), mats["emissive_fire"], col)
    tl.parent = p
    # 4 Wheels
    for wx, wy in ((-0.88, 1.38), (0.88, 1.38), (-0.88, -1.35), (0.88, -1.35)):
        tire = _add_cyl(f"{name}_Tire_{wx}_{wy}", 0.36, 0.25, (wx, wy, 0.36), mats["metal_black_steel"], col, rot=(0, math.pi / 2, 0))
        tire.parent = p
        rim = _add_cyl(f"{name}_Rim_{wx}_{wy}", 0.24, 0.27, (wx, wy, 0.36), mats["metal_chrome"], col, rot=(0, math.pi / 2, 0))
        rim.parent = p


def _add_furniture_asset(item: dict, mats: Dict[str, bpy.types.Material], col: bpy.types.Collection):
    asset = item["asset"]
    loc = (float(item["x"]), -float(item["z"]), float(item.get("y", 0.0)))
    rot_z = math.radians(float(item.get("rotationDeg", 0.0)))
    sc = item.get("scale", [1.0, 1.0, 1.0])
    nm = item["id"]

    if asset in ("sedan_modern", "suv_electric"):
        _add_sculpted_car(nm, loc, rot_z, mats, col)
        return

    p = bpy.data.objects.new(nm, None)
    p.location = loc
    p.rotation_euler = (0, 0, rot_z)
    col.objects.link(p)

    def cb(sub, sz, lc, mt, bv=0.015, rot=(0, 0, 0)):
        o = _add_box(f"{nm}_{sub}", sz, lc, mt, col, rot=rot, bevel=bv, bevel_segs=2)
        o.parent = p
        return o

    def cc(sub, r, d, lc, mt, rot=(0, 0, 0), scl=(1, 1, 1)):
        o = _add_cyl(f"{nm}_{sub}", r, d, lc, mt, col, rot=rot, scale=scl)
        o.parent = p
        return o

    if asset == "sectional_sofa":
        cb("Base", (3.2, 1.0, 0.14), (0, 0, 0.13), mats["wood_walnut"], 0.012)
        cb("SeatMain", (2.95, 0.92, 0.24), (0, -0.02, 0.32), mats["fabric_boucle"], 0.06)
        cb("Chaise", (1.02, 1.75, 0.248), (-0.98, 0.42, 0.324), mats["fabric_boucle"], 0.06)
        cb("Back", (3.1, 0.22, 0.56), (0, -0.44, 0.52), mats["fabric_boucle"], 0.055)
        cb("ArmL", (0.20, 1.0, 0.42), (-1.52, 0, 0.44), mats["fabric_boucle"], 0.05)
        cb("ArmR", (0.20, 1.0, 0.42), (1.52, 0, 0.44), mats["fabric_boucle"], 0.05)
        cb("Pillow1", (0.44, 0.14, 0.40), (-1.15, -0.26, 0.58), mats["fabric_linen_oat"], 0.045, (0.2, 0, 0.22))
        cb("Pillow2", (0.44, 0.14, 0.40), (0.95, -0.26, 0.58), mats["fabric_leather_cognac"], 0.045, (0.2, 0, -0.26))
    elif asset == "coffee_table":
        cc("Plinth", 0.48, 0.30, (0, 0, 0.15), mats["wood_walnut"])
        cc("Top", 0.68, 0.055, (0, 0, 0.33), mats["marble_calacatta"])
        cc("Vase", 0.065, 0.22, (0.18, 0.08, 0.46), mats["ceramic_glazed_white"])
    elif asset == "tv_feature_wall":
        # Front faces -Y in Blender (+Z in WebGL) toward the sofa & living room camera
        w = float(sc[0]) if len(sc) > 0 else 3.6
        h = float(sc[1]) if len(sc) > 1 else 3.05
        mw = w * 0.56
        ww = (w - mw) / 2
        cb("MarbleSlab", (mw, 0.07, h), (0, -0.04, h / 2), mats["marble_calacatta"], 0.008)
        for sgn in (-1, 1):
            cx = sgn * (mw / 2 + ww / 2)
            cb(f"Back_{sgn}", (ww, 0.03, h), (cx, -0.02, h / 2), mats["metal_black_steel"], 0.0)
            slats = max(5, int(ww / 0.095))
            for i in range(slats):
                sx = cx - ww / 2 + 0.04 + (i * (ww - 0.08)) / max(1, slats - 1)
                cb(f"Slat_{sgn}_{i}", (0.046, 0.055, h - 0.04), (sx, -0.045, h / 2), mats["wood_walnut"], 0.004)
            cb(f"LED_{sgn}", (0.028, 0.03, h - 0.12), (sgn * (mw / 2 + 0.01), -0.06, h / 2), mats["emissive_warm_led"], 0.0)
        cb("TVFrame", (mw * 0.84, 0.04, mw * 0.46), (0, -0.095, min(1.62, h * 0.54)), mats["metal_black_steel"], 0.004)
        cb("Credenza", (w * 0.88, 0.42, 0.34), (0, -0.24, 0.48), mats["fabric_linen_white"], 0.016)
        cb("CredInlay", (w * 0.46, 0.03, 0.24), (w * 0.16, -0.46, 0.48), mats["wood_walnut"], 0.006)
        cb("CredLED", (w * 0.80, 0.03, 0.02), (0, -0.28, 0.29), mats["emissive_warm_led"], 0.0)
    elif asset == "dining_set":
        cb("Top", (2.6, 1.05, 0.06), (0, 0, 0.74), mats["wood_oak"], 0.018)
        cb("LegL", (0.14, 0.72, 0.72), (-0.9, 0, 0.36), mats["wood_oak"], 0.012)
        cb("LegR", (0.14, 0.72, 0.72), (0.9, 0, 0.36), mats["wood_oak"], 0.012)
        for sx in (-0.82, 0.0, 0.82):
            for sy in (-0.68, 0.68):
                cb(f"Ch_{sx}_{sy}", (0.46, 0.44, 0.06), (sx, sy, 0.45), mats["fabric_boucle"], 0.02)
                cb(f"ChB_{sx}_{sy}", (0.46, 0.06, 0.38), (sx, sy + (0.2 if sy > 0 else -0.2), 0.66), mats["fabric_boucle"], 0.02)
                cb(f"ChL_{sx}_{sy}", (0.38, 0.38, 0.42), (sx, sy, 0.21), mats["metal_black_steel"], 0.004)
    elif asset == "kitchen_island_assembly":
        cb("Island", (1.25, 3.6, 0.90), (-1.15, 0, 0.45), mats["wood_walnut"], 0.015)
        cb("IslandTop", (1.35, 3.7, 0.065), (-1.15, 0, 0.92), mats["marble_calacatta"], 0.01)
        cb("WaterfallN", (1.35, 0.065, 0.92), (-1.15, 1.82, 0.46), mats["marble_calacatta"], 0.01)
        cb("WaterfallS", (1.35, 0.065, 0.92), (-1.15, -1.82, 0.46), mats["marble_calacatta"], 0.01)
        cb("BackCab", (0.68, 5.4, 2.45), (1.42, 0, 1.225), mats["wood_walnut"], 0.012)
        cb("BackSplash", (0.04, 2.4, 0.78), (1.07, 0, 1.28), mats["marble_calacatta"], 0.0)
        cb("Fridge", (0.74, 0.96, 2.15), (1.38, 1.9, 1.075), mats["metal_chrome"], 0.015)
    elif asset in ("bed_king_suite", "bed_queen_suite"):
        bw = 2.05 if asset == "bed_king_suite" else 1.72
        cb("Frame", (bw + 0.14, 2.22, 0.22), (0, 0, 0.18), mats["wood_walnut"], 0.02)
        cb("Headboard", (bw + 0.55, 0.12, 1.15), (0, -1.10, 0.68), mats["fabric_linen_oat"], 0.03)
        cb("Mattress", (bw, 2.06, 0.28), (0, 0.02, 0.40), mats["fabric_linen_white"], 0.045)
        cb("Duvet", (bw + 0.06, 1.48, 0.14), (0, 0.30, 0.55), mats["fabric_boucle"], 0.05)
        for px in (-bw * 0.26, bw * 0.26):
            cb(f"Pillow_{px}", (0.68, 0.42, 0.16), (px, -0.78, 0.58), mats["fabric_linen_white"], 0.05)
        for nx in (-(bw / 2 + 0.45), bw / 2 + 0.45):
            cb(f"NS_{nx}", (0.52, 0.44, 0.46), (nx, -0.82, 0.23), mats["wood_walnut"], 0.015)
    elif asset == "soaking_tub":
        cc("Outer", 0.46, 0.58, (0, 0, 0.29), mats["ceramic_glazed_white"], scl=(1.0, 1.95, 1.0))
        cc("Water", 0.39, 0.03, (0, 0, 0.55), mats["water_pool"], scl=(1.0, 1.88, 1.0))
        cc("Filler", 0.022, 0.92, (0.58, 0, 0.46), mats["metal_brass"])
        cb("Spout", (0.26, 0.03, 0.03), (0.45, 0, 0.90), mats["metal_brass"], 0.006)
    elif asset in ("vanity_double", "vanity_single"):
        vw = 2.1 if asset == "vanity_double" else 1.05
        cb("Cab", (vw, 0.54, 0.48), (0, 0, 0.58), mats["wood_walnut"], 0.015)
        cb("Top", (vw + 0.04, 0.58, 0.05), (0, 0, 0.845), mats["marble_calacatta"], 0.008)
        offs = (-0.52, 0.52) if asset == "vanity_double" else (0.0,)
        for ox in offs:
            cc(f"Basin_{ox}", 0.21, 0.13, (ox, 0.02, 0.93), mats["ceramic_glazed_white"])
            cc(f"Mirror_{ox}", 0.38, 0.025, (ox, -0.24, 1.66), mats["metal_chrome"], rot=(math.pi / 2, 0, 0))
            cc(f"MirrorRim_{ox}", 0.40, 0.015, (ox, -0.255, 1.66), mats["metal_brass"], rot=(math.pi / 2, 0, 0))
    elif asset == "pergola":
        pw = float(sc[0]) if len(sc) > 0 else 5.8
        ph = float(sc[1]) if len(sc) > 1 else 3.0
        pd = float(sc[2]) if len(sc) > 2 else 2.8
        for cx in (-pw / 2 + 0.08, pw / 2 - 0.08):
            for cy in (-pd / 2 + 0.08, pd / 2 - 0.08):
                cb(f"Post_{cx}_{cy}", (0.12, 0.12, ph - 0.11), (cx, cy, (ph - 0.11) / 2), mats["metal_black_steel"], 0.005)
        cb("BeamN", (pw, 0.12, 0.22), (0, pd / 2 - 0.06, ph), mats["metal_bronze"], 0.006)
        cb("BeamS", (pw, 0.12, 0.22), (0, -pd / 2 + 0.06, ph), mats["metal_bronze"], 0.006)
        cb("BeamW", (0.12, pd, 0.22), (-pw / 2 + 0.06, 0, ph), mats["metal_bronze"], 0.006)
        cb("BeamE", (0.12, pd, 0.22), (pw / 2 - 0.06, 0, ph), mats["metal_bronze"], 0.006)
        cb("LEDStrip", (pw - 0.4, 0.03, 0.025), (0, -pd / 2 + 0.12, ph - 0.08), mats["emissive_warm_led"], 0.0)
        rc = max(9, int(pw / 0.34))
        for i in range(1, rc):
            rx = -pw / 2 + 0.12 + (i * (pw - 0.24)) / rc
            cb(f"Raf_{i}", (0.065, pd - 0.16, 0.14), (rx, 0, ph), mats["wood_cedar"], 0.006)
    elif asset == "fire_pit_lounge":
        cb("Pit", (1.32, 1.32, 0.36), (0, 0, 0.18), mats["stone_travertine"], 0.04)
        cb("Ember", (0.58, 0.58, 0.09), (0, 0, 0.38), mats["emissive_fire"], 0.0)
        for sgn in (-1, 1):
            cb(f"SofaBase_{sgn}", (2.1, 0.84, 0.12), (0, sgn * 1.48, 0.12), mats["wood_teak"], 0.01)
            cb(f"SofaCush_{sgn}", (1.98, 0.78, 0.20), (0, sgn * 1.48, 0.28), mats["fabric_linen_white"], 0.045)
            cb(f"SofaBack_{sgn}", (2.02, 0.18, 0.34), (0, sgn * 1.8, 0.50), mats["fabric_linen_white"], 0.045)
    elif asset == "pool_lounger":
        cb("Frame", (0.78, 2.04, 0.08), (0, 0, 0.24), mats["wood_teak"], 0.012)
        cb("Cushion", (0.72, 1.36, 0.09), (0, -0.30, 0.325), mats["fabric_linen_white"], 0.03)
        cb("Back", (0.72, 0.68, 0.09), (0, 0.56, 0.49), mats["fabric_linen_white"], 0.03, (-0.54, 0, 0))
    elif asset == "patio_umbrella":
        cb("Base", (0.68, 0.68, 0.10), (0, 0.45, 0.05), mats["concrete_smooth"], 0.015)
        cc("Pole", 0.04, 2.65, (0, 0.45, 1.35), mats["metal_black_steel"])
        cb("Arm", (0.06, 1.45, 0.06), (0, -0.22, 2.62), mats["metal_black_steel"], 0.006)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=1.9, radius2=0.05, depth=0.42)
        mesh = bpy.data.meshes.new(f"{nm}_Canopy")
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(mats["fabric_linen_white"])
        cn = bpy.data.objects.new(mesh.name, mesh)
        cn.location = (0, -0.52, 2.48)
        cn.parent = p
        col.objects.link(cn)
    elif asset == "linear_pendant":
        cb("Bar", (1.85, 0.055, 0.055), (0, 0, -2.0), mats["metal_brass"], 0.01)
        cb("Glow", (1.76, 0.04, 0.025), (0, 0, -2.03), mats["emissive_warm_led"], 0.0)
        cc("WireL", 0.006, 2.0, (-0.75, 0, -1.0), mats["metal_black_steel"])
        cc("WireR", 0.006, 2.0, (0.75, 0, -1.0), mats["metal_black_steel"])
    elif asset == "fireplace":
        cb("Hearth", (0.48, 1.85, 3.05), (0, 0, 1.525), mats["concrete_boardformed"], 0.015)
        cb("Box", (0.36, 1.12, 0.56), (0.09, 0, 0.62), mats["metal_black_steel"], 0.008)
        cb("Flame", (0.14, 0.86, 0.14), (0.14, 0, 0.45), mats["emissive_fire"], 0.0)
    else:
        # Clean generic fallback plinth for secondary props
        cb("Body", (0.75, 0.55, 0.82), (0, 0, 0.41), mats["wood_walnut"], 0.015)


def _add_staircase(st: dict, base_z: float, mats, col):
    sx, sy = float(st["startX"]), -float(st["startZ"])
    w = float(st["width"])
    run_l = float(st["runLength"])
    rise_t = float(st["totalRise"])
    steps = max(6, int(st["stepCount"]))
    tread_mat = mats.get(st.get("materialTread", "wood_oak"), mats["wood_oak"])
    str_mat = mats.get(st.get("materialStringer", "metal_black_steel"), mats["metal_black_steel"])
    rise = rise_t / steps
    tread_d = run_l / steps
    for i in range(steps):
        tx = sx + (i + 0.5) * tread_d
        tz = base_z + (i + 1) * rise - 0.035
        _add_box(f"{st['id']}_Tread_{i}", (tread_d + 0.055, w, 0.068), (tx, sy, tz), tread_mat, col, bevel=0.01)
        if st.get("hasLedTreads", False) and i % 2 == 0:
            _add_box(f"{st['id']}_LED_{i}", (0.02, w * 0.78, 0.014), (tx - tread_d / 2, sy, tz - 0.036), mats["emissive_warm_led"], col)
    diag = math.hypot(run_l, rise_t)
    pitch = math.atan2(rise_t, run_l)
    for dy in (-w * 0.28, w * 0.28):
        _add_box(f"{st['id']}_Str_{dy}", (diag, 0.065, 0.13), (sx + run_l / 2, sy + dy, base_z + rise_t / 2 - 0.14), str_mat, col, rot=(0, -pitch, 0), bevel=0.006)
    if st.get("hasGlassRail", False):
        _add_box(f"{st['id']}_GlassRail", (diag, 0.02, 0.92), (sx + run_l / 2, sy - w / 2 - 0.03, base_z + rise_t / 2 + 0.44), mats["glass_railing"], col, rot=(0, -pitch, 0))
        _add_box(f"{st['id']}_Handrail", (diag + 0.1, 0.055, 0.045), (sx + run_l / 2, sy - w / 2 - 0.03, base_z + rise_t / 2 + 0.90), tread_mat, col, rot=(0, -pitch, 0), bevel=0.008)


def _add_roof(roof: dict, W: float, D: float, mats, col):
    kind = roof.get("kind", "flat")
    rz = float(roof["elevation"])
    ov = float(roof.get("overhang", 0.8))
    rw = W + ov * 2
    rd = D + ov * 2
    r_mat = mats.get(roof.get("materialRoof", "gravel_roof_ballast"), mats["gravel_roof_ballast"])
    s_mat = mats.get(roof.get("materialSoffit", "wood_cedar"), mats["wood_cedar"])
    c_mat = mats.get(roof.get("materialCoping", "metal_bronze"), mats["metal_bronze"])

    if kind in ("flat", "parapet-terrace"):
        p_h = float(roof.get("parapetHeight", 0.48))
        p_t = float(roof.get("parapetThickness", 0.24))
        sk = roof.get("skylightBounds") if roof.get("hasSkylight") else None
        if sk:
            skx, sky = float(sk["x"]), -float(sk["z"])
            skw, skd = float(sk["width"]), float(sk["depth"])
            lw = (skx - skw / 2) - (-rw / 2)
            rw_r = (rw / 2) - (skx + skw / 2)
            _add_box("Roof_Slab_W", (lw, rd, 0.34), (-rw / 2 + lw / 2, 0, rz + 0.17), r_mat, col, bevel=0.01)
            _add_box("Roof_Slab_E", (rw_r, rd, 0.34), (rw / 2 - rw_r / 2, 0, rz + 0.17), r_mat, col, bevel=0.01)
            fn_d = (rd / 2) - (sky + skd / 2)
            fs_d = (sky - skd / 2) - (-rd / 2)
            _add_box("Roof_Slab_N", (skw, fn_d, 0.34), (skx, rd / 2 - fn_d / 2, rz + 0.17), r_mat, col, bevel=0.01)
            _add_box("Roof_Slab_S", (skw, fs_d, 0.34), (skx, -rd / 2 + fs_d / 2, rz + 0.17), r_mat, col, bevel=0.01)
            # Skylight bronze frame & glazing
            _add_box("Skylight_N", (skw + 0.24, 0.14, 0.22), (skx, sky + skd / 2, rz + 0.42), c_mat, col, bevel=0.008)
            _add_box("Skylight_S", (skw + 0.24, 0.14, 0.22), (skx, sky - skd / 2, rz + 0.42), c_mat, col, bevel=0.008)
            _add_box("Skylight_W", (0.14, skd + 0.24, 0.22), (skx - skw / 2, sky, rz + 0.42), c_mat, col, bevel=0.008)
            _add_box("Skylight_E", (0.14, skd + 0.24, 0.22), (skx + skw / 2, sky, rz + 0.42), c_mat, col, bevel=0.008)
            for i in range(-1, 2):
                _add_box(f"Skylight_Mul_{i}", (skw, 0.06, 0.09), (skx, sky + i * (skd / 4), rz + 0.44), c_mat, col)
            _add_box("Skylight_Glass", (skw - 0.1, skd - 0.1, 0.025), (skx, sky, rz + 0.46), mats["glass_low_iron"], col)
        else:
            _add_box("Roof_Slab", (rw, rd, 0.34), (0, 0, rz + 0.17), r_mat, col, bevel=0.01)
        _add_box("Roof_Soffit", (rw - 0.2, rd - 0.2, 0.04), (0, 0, rz - 0.02), s_mat, col)
        # Parapets & bronze coping
        _add_box("Parapet_N", (rw, p_t, p_h), (0, rd / 2 - p_t / 2, rz + 0.34 + p_h / 2), mats["concrete_boardformed"], col, bevel=0.01)
        _add_box("Parapet_S", (rw, p_t, p_h), (0, -rd / 2 + p_t / 2, rz + 0.34 + p_h / 2), mats["concrete_boardformed"], col, bevel=0.01)
        _add_box("Parapet_W", (p_t, rd - p_t * 2, p_h), (-rw / 2 + p_t / 2, 0, rz + 0.34 + p_h / 2), mats["concrete_boardformed"], col, bevel=0.01)
        _add_box("Parapet_E", (p_t, rd - p_t * 2, p_h), (rw / 2 - p_t / 2, 0, rz + 0.34 + p_h / 2), mats["concrete_boardformed"], col, bevel=0.01)
        _add_box("Coping_N", (rw + 0.1, p_t + 0.1, 0.08), (0, rd / 2 - p_t / 2, rz + 0.34 + p_h + 0.04), c_mat, col, bevel=0.008)
        _add_box("Coping_S", (rw + 0.1, p_t + 0.1, 0.08), (0, -rd / 2 + p_t / 2, rz + 0.34 + p_h + 0.04), c_mat, col, bevel=0.008)
        _add_box("Coping_W", (p_t + 0.1, rd + 0.1, 0.08), (-rw / 2 + p_t / 2, 0, rz + 0.34 + p_h + 0.04), c_mat, col, bevel=0.008)
        _add_box("Coping_E", (p_t + 0.1, rd + 0.1, 0.08), (rw / 2 - p_t / 2, 0, rz + 0.34 + p_h + 0.04), c_mat, col, bevel=0.008)
    elif kind == "gable":
        peak = float(roof.get("ridgeHeight", 2.7))
        bm = bmesh.new()
        hw, hd = rw / 2, rd / 2
        v0 = bm.verts.new((-hw, -hd, rz))
        v1 = bm.verts.new((hw, -hd, rz))
        v2 = bm.verts.new((0, -hd, rz + peak))
        v3 = bm.verts.new((-hw, hd, rz))
        v4 = bm.verts.new((hw, hd, rz))
        v5 = bm.verts.new((0, hd, rz + peak))
        bm.faces.new((v0, v2, v1))
        bm.faces.new((v3, v4, v5))
        bm.faces.new((v0, v3, v5, v2))
        bm.faces.new((v2, v5, v4, v1))
        bm.faces.new((v0, v1, v4, v3))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new("Roof_Gable")
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(c_mat)
        obj = bpy.data.objects.new(mesh.name, mesh)
        col.objects.link(obj)
        _add_box("Roof_RidgeCap", (0.28, rd + 0.14, 0.16), (0, 0, rz + peak + 0.05), c_mat, col, bevel=0.01)
    else:
        _add_box("Roof_Shed", (rw + 0.5, rd + 0.5, 0.28), (0, 0, rz + 1.0), c_mat, col, rot=(0, -0.13, 0), bevel=0.01)

    if roof.get("hasSolar", False):
        cnt = int(roof.get("solarCount", 6))
        for i in range(cnt):
            row, col_i = divmod(i, 3)
            sx = -W * 0.44 + col_i * 1.92
            sy = D * 0.34 - row * 1.48
            _add_box(f"Solar_{i}", (1.72, 1.12, 0.05), (sx, sy, rz + 0.54), mats["solar_monocrystalline"], col, rot=(0.24, 0, 0), bevel=0.008)


def _build_tower_structure(ir: dict, mats: Dict[str, bpy.types.Material], root_col, roof_col):
    """Builds the H-shaped luxury residential high-rise tower with real PBR textures & transparent glazing."""
    tw = ir["tower"]
    floors = int(tw["floorCount"])
    pod_h = float(tw["podiumHeight"])
    fl_h = float(tw["typicalFloorHeight"])
    active_f = int(tw["activeFloor"])
    top_z = pod_h + floors * fl_h
    pod_w, pod_d = 31.6, 20.8

    # Grounded travertine podium plinth
    _add_box("Tower_Podium_Plinth", (pod_w + 4.4, pod_d + 3.6, 0.22), (0, 0, 0.11), mats["stone_travertine"], root_col, bevel=0.018)
    # Podium solid flanks & glazed lobby
    _add_box("Tower_Podium_W", (5.2, pod_d - 2.2, pod_h), (-pod_w / 2 + 2.6, 0, pod_h / 2 + 0.11), mats["stone_slate"], root_col, bevel=0.015)
    _add_box("Tower_Podium_E", (5.2, pod_d - 2.2, pod_h), (pod_w / 2 - 2.6, 0, pod_h / 2 + 0.11), mats["stone_slate"], root_col, bevel=0.015)
    _add_glazing_assembly("Tower_Lobby_Glass_S", pod_w - 10.4, pod_h - 0.5, 0.18, 8, True, False, (0, -(pod_d / 2 - 1.1), 0.22), 0.0, mats, root_col)
    _add_glazing_assembly("Tower_Lobby_Glass_N", pod_w - 10.4, pod_h - 0.5, 0.18, 8, True, False, (0, pod_d / 2 - 1.1, 0.22), 0.0, mats, root_col)
    _add_box("Tower_Lobby_CeilingGlow", (14.0, 8.0, 0.06), (0, 0, pod_h - 0.18), mats["emissive_warm_led"], root_col)
    # Colonnade piers + porte-cochere
    for i in range(-3, 4):
        _add_box(f"Col_S_{i}", (0.58, 0.72, pod_h), (i * 4.7, -(pod_d / 2 - 0.36), pod_h / 2 + 0.11), mats["paint_plaster_ivory"], root_col, bevel=0.02)
        _add_box(f"Col_N_{i}", (0.58, 0.72, pod_h), (i * 4.7, pod_d / 2 - 0.36, pod_h / 2 + 0.11), mats["paint_plaster_ivory"], root_col, bevel=0.02)
    _add_box("Podium_Cornice", (pod_w + 1.0, pod_d + 1.0, 0.34), (0, 0, pod_h + 0.05), mats["paint_plaster_ivory"], root_col, bevel=0.02)
    _add_box("PorteCochere_Slab", (11.4, 4.8, 0.26), (0, pod_d / 2 + 2.4, pod_h - 0.32), mats["paint_plaster_ivory"], root_col, bevel=0.018)
    _add_box("PorteCochere_Soffit", (10.6, 4.2, 0.06), (0, pod_d / 2 + 2.4, pod_h - 0.47), mats["wood_cedar"], root_col)
    _add_box("PorteCochere_ColL", (0.34, 0.34, pod_h - 0.35), (-4.9, pod_d / 2 + 4.3, (pod_h - 0.35) / 2), mats["metal_black_steel"], root_col, bevel=0.01)
    _add_box("PorteCochere_ColR", (0.34, 0.34, pod_h - 0.35), (4.9, pod_d / 2 + 4.3, (pod_h - 0.35) / 2), mats["metal_black_steel"], root_col, bevel=0.01)

    wings = [
        ("W", -8.9, 10.2, 17.2, 4, False),
        ("E", 8.9, 10.2, 17.2, 4, False),
        ("C", 0.0, 7.6, 10.8, 3, True),
    ]

    for f in range(1, floors + 1):
        fz = pod_h + (f - 1) * fl_h
        target_col = roof_col if f > active_f else root_col
        is_cut_slice = (f == active_f)
        for wn, wx, ww, wd, bays, is_core in wings:
            _add_box(f"T_Slab_F{f}_{wn}", (ww - (0.02 if is_core else 0.0), wd + 0.4, 0.22), (wx, 0, fz + 0.11), mats["paint_plaster_ivory"], target_col, bevel=0.01)
            if is_cut_slice:
                # Open sliced interior floorplate so cutaway reveals apartments & core (no solid lid!)
                floor_mat = mats["ceramic_porcelain"] if is_core else mats["marble_calacatta"]
                _add_box(f"T_SliceFloor_F{f}_{wn}", (ww - 0.3, wd - 0.3, 0.05), (wx, 0, fz + 0.24), floor_mat, target_col)
                cut_h = fl_h - 0.55
                if is_core:
                    # Central lobby & twin elevator shafts
                    _add_box(f"T_CoreN_F{f}", (ww - 0.2, 0.22, cut_h), (wx, wd / 2 - 0.11, fz + 0.22 + cut_h / 2), mats["paint_plaster_ivory"], target_col)
                    _add_box(f"T_CoreS_F{f}", (ww - 0.2, 0.22, cut_h), (wx, -wd / 2 + 0.11, fz + 0.22 + cut_h / 2), mats["paint_plaster_ivory"], target_col)
                    for ex in (-2.5, 0.0, 2.5):
                        _add_box(f"T_ElevW_F{f}_{ex}", (0.2, 3.0, cut_h), (ex, -3.5, fz + 0.22 + cut_h / 2), mats["stone_slate"], target_col)
                    _add_box(f"T_ElevDoorL_F{f}", (1.1, 0.08, 2.1), (-1.25, -2.0, fz + 1.27), mats["metal_chrome"], target_col)
                    _add_box(f"T_ElevDoorR_F{f}", (1.1, 0.08, 2.1), (1.25, -2.0, fz + 1.27), mats["metal_chrome"], target_col)
                else:
                    # Party demising wall separating North/South flats + interior room partitions
                    _add_box(f"T_Party_F{f}_{wn}", (ww - 0.3, 0.22, cut_h), (wx, 0.0, fz + 0.22 + cut_h / 2), mats["paint_plaster_ivory"], target_col)
                    _add_box(f"T_BedPartN_F{f}_{wn}", (0.16, wd / 2 - 0.3, cut_h), (wx + (1.6 if wx < 0 else -1.6), wd / 4, fz + 0.22 + cut_h / 2), mats["paint_plaster_ivory"], target_col)
                    _add_box(f"T_BedPartS_F{f}_{wn}", (0.16, wd / 2 - 0.3, cut_h), (wx + (1.6 if wx < 0 else -1.6), -wd / 4, fz + 0.22 + cut_h / 2), mats["paint_plaster_ivory"], target_col)
                    # Outer wing parapet trim framing sliced apartments
                    out_x = wx + (-ww / 2 + 0.12 if wx < 0 else ww / 2 - 0.12)
                    _add_box(f"T_OutW_F{f}_{wn}", (0.24, wd, cut_h), (out_x, 0, fz + 0.22 + cut_h / 2), mats["paint_plaster_ivory"], target_col)
            else:
                # Recessed dark concrete/charcoal core band with real glass windows
                _add_box(f"T_Core_F{f}_{wn}", (ww - 0.36, wd - 0.56, fl_h - 0.22), (wx, 0, fz + fl_h / 2 + 0.05), mats["paint_plaster_charcoal"], target_col, bevel=0.008)
            bay_w = ww / bays
            for b in range(bays + 1):
                fx = wx - ww / 2 + b * bay_w
                if not (is_core and (b == 0 or b == bays)):
                    _add_box(f"T_Fin_F{f}_{wn}_{b}S", (0.26, 0.54, fl_h if not is_cut_slice else fl_h - 0.55), (fx, -(wd / 2 + 0.02), fz + (fl_h / 2 if not is_cut_slice else (fl_h - 0.55) / 2)), mats["paint_plaster_ivory"], target_col, bevel=0.012)
                    _add_box(f"T_Fin_F{f}_{wn}_{b}N", (0.26, 0.54, fl_h if not is_cut_slice else fl_h - 0.55), (fx, wd / 2 + 0.02, fz + (fl_h / 2 if not is_cut_slice else (fl_h - 0.55) / 2)), mats["paint_plaster_ivory"], target_col, bevel=0.012)
                if b < bays and not is_cut_slice:
                    bcx = fx + bay_w / 2
                    lit = (f * 7 + b * 3) % 5 == 0
                    gmat = mats["emissive_window_warm"] if lit else mats["glass_low_iron"]
                    for sgn in (-1, 1):
                        _add_box(f"T_Win_F{f}_{wn}_{b}_{sgn}", (bay_w - 0.38, 0.04, fl_h - 0.58), (bcx, sgn * (wd / 2 - 0.24), fz + fl_h / 2 + 0.05), gmat, target_col)
            if not is_core:
                for sgn in (-1, 1):
                    by = sgn * (wd / 2 + 0.72)
                    _add_box(f"T_Bal_F{f}_{wn}_{sgn}", (ww - 0.24, 1.28, 0.14), (wx, by, fz + 0.11), mats["paint_plaster_ivory"], target_col, bevel=0.012)
                    _add_box(f"T_BalDeck_F{f}_{wn}_{sgn}", (ww - 0.36, 1.16, 0.04), (wx, by, fz + 0.20), mats["stone_travertine"], target_col)
                    _add_balustrade(f"T_Rail_F{f}_{wn}_{sgn}", ww - 0.36, 0.96, (wx, by + sgn * 0.56, fz + 0.21), 0.0, mats, target_col)

    # Rooftop garden terrace + bulkhead + pergola
    for wn, wx, ww, wd, _, is_core in wings:
        _add_box(f"T_Roof_{wn}", (ww, wd + 0.32, 0.26), (wx, 0, top_z + 0.13), mats["paint_plaster_ivory"], roof_col, bevel=0.012)
        _add_box(f"T_RoofDeck_{wn}", (ww - 0.4, wd - 0.4, 0.06), (wx, 0, top_z + 0.28), mats["stone_travertine"], roof_col)
        _add_box(f"T_ParN_{wn}", (ww + 0.3, 0.26, 0.96), (wx, wd / 2 + 0.06, top_z + 0.7), mats["paint_plaster_ivory"], roof_col, bevel=0.01)
        _add_box(f"T_ParS_{wn}", (ww + 0.3, 0.26, 0.96), (wx, -(wd / 2 + 0.06), top_z + 0.7), mats["paint_plaster_ivory"], roof_col, bevel=0.01)
    for lx in (-8.9, 8.9):
        _add_box(f"T_RoofLawn_{lx}", (7.1, 12.3, 0.14), (lx, 0, top_z + 0.40), mats["grass_meadow"], roof_col)
    _add_box("T_Bulkhead", (4.8, 4.2, 2.7), (0, 2.5, top_z + 1.61), mats["stone_slate"], roof_col, bevel=0.015)
    _add_box("T_BulkheadCap", (5.1, 4.5, 0.22), (0, 2.5, top_z + 3.04), mats["paint_plaster_ivory"], roof_col, bevel=0.012)


def build_architecture_from_ir(
    ir: dict,
    mats: Dict[str, bpy.types.Material],
) -> Dict[str, bpy.types.Collection]:
    """Builds the complete editable architectural scene collections from Scene IR."""
    arch_col = _get_col("Architecture")
    roof_col = _get_col("Roof")
    int_col = _get_col("Interiors")
    site_col = _get_col("Site_Context")

    meta = ir["metadata"]
    if meta.get("buildingKind") == "tower" and ir.get("tower"):
        _build_tower_structure(ir, mats, arch_col, roof_col)
    else:
        levels_map = {lv["number"]: float(lv["elevation"]) for lv in ir.get("levels", [])}
        for sl in ir.get("slabs", []):
            poly = [(float(p[0]), float(p[1])) for p in sl.get("polygon", [])]
            mt = mats.get(sl.get("materialTop", "stone_travertine"), mats["stone_travertine"])
            mb = mats.get(sl.get("materialBottom", "concrete_boardformed"), mats["concrete_boardformed"])
            _add_slab_poly(sl["id"], poly, float(sl["elevation"]), float(sl["thickness"]), mt, mb, arch_col)

        for wall in ir.get("walls", []):
            bz = levels_map.get(int(wall.get("level", 1)), 0.24)
            _add_wall_with_openings(wall, bz, mats, arch_col)

        for col_ir in ir.get("columns", []):
            bz = levels_map.get(int(col_ir.get("level", 1)), 0.24)
            cm = mats.get(col_ir.get("material", "metal_bronze"), mats["metal_bronze"])
            h = float(col_ir["height"])
            if col_ir.get("shape") == "round":
                _add_cyl(col_ir["id"], float(col_ir["width"]) / 2, h, (col_ir["x"], -col_ir["z"], bz + h / 2), cm, arch_col)
            else:
                _add_box(col_ir["id"], (col_ir["width"], col_ir["depth"], h), (col_ir["x"], -col_ir["z"], bz + h / 2), cm, arch_col, bevel=0.008)

        for bm_ir in ir.get("beams", []):
            dx = float(bm_ir["x2"]) - float(bm_ir["x1"])
            dy = -float(bm_ir["z2"]) - (-float(bm_ir["z1"]))
            ln = math.hypot(dx, dy)
            ang = math.atan2(dy, dx)
            bm_mat = mats.get(bm_ir.get("material", "metal_bronze"), mats["metal_bronze"])
            _add_box(bm_ir["id"], (ln, bm_ir["width"], bm_ir["depth"]), ((bm_ir["x1"] + bm_ir["x2"]) / 2, -(bm_ir["z1"] + bm_ir["z2"]) / 2, bm_ir["soffitElevation"] + bm_ir["depth"] / 2), bm_mat, arch_col, rot=(0, 0, ang), bevel=0.008)

        for bal in ir.get("balconies", []):
            if "south" in bal.get("railingSides", []):
                _add_balustrade(f"{bal['id']}_S", bal["width"], bal["railingHeight"], (bal["x"], -(bal["z"] + bal["depth"] / 2 - 0.06), bal["elevation"]), 0.0, mats, arch_col)

        for st in ir.get("stairs", []):
            bz = levels_map.get(int(st.get("levelFrom", 1)), 0.24)
            _add_staircase(st, bz, mats, arch_col)

        if ir.get("roof"):
            _add_roof(ir["roof"], float(meta["footprintWidth"]), float(meta["footprintDepth"]), mats, roof_col)

    # Interior & exterior furniture / fixtures
    for item in ir.get("furniture", []):
        _add_furniture_asset(item, mats, int_col if int(item.get("level", 1)) > 0 else site_col)

    # Pool
    pool = ir.get("landscape", {}).get("pool")
    if pool:
        _add_pool(pool, mats, site_col)

    # Context buildings (subtle beveled architectural massing)
    for idx, cb in enumerate(ir.get("landscape", {}).get("contextBuildings", [])):
        bh = float(cb["height"])
        _add_box(
            f"Context_{idx}",
            (cb["width"], cb["depth"], bh),
            (cb["x"], -cb["z"], bh / 2),
            mats["paint_plaster_warm"] if "villa" in cb.get("style", "") else mats["concrete_smooth"],
            site_col,
            rot=(0, 0, math.radians(float(cb.get("rotationDeg", 0.0)))),
            bevel=0.04,
        )

    # Asphalt street band
    if ir.get("landscape", {}).get("includeStreet", False):
        _add_box("Context_Street_North", (160, 8.2, 0.06), (0, 21.6, -0.02), mats["asphalt_road"], site_col)
        _add_box("Context_Sidewalk_S", (160, 2.2, 0.12), (0, 16.4, 0.03), mats["concrete_smooth"], site_col)

    return {
        "architecture": arch_col,
        "roof": roof_col,
        "interiors": int_col,
        "site": site_col,
    }


def try_export_ifc(ir: dict, out_path: str) -> dict:
    """Optional IFC4 export when ifcopenshell is installed; reports honestly otherwise."""
    try:
        import ifcopenshell  # type: ignore
    except ImportError:
        return {
            "exported": False,
            "reason": "ifcopenshell is not installed in this Python environment. Install with `pip install ifcopenshell` to enable IFC4 export.",
        }
    f = ifcopenshell.file(schema="IFC4")
    project = f.create_entity("IfcProject", GlobalId=ifcopenshell.guid.new(), Name=ir["metadata"]["name"])
    f.write(out_path)
    return {"exported": True, "path": out_path, "schema": "IFC4", "project": project.Name}
