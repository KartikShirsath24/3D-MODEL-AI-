"""
Atelier Plan — Premium Botanical Vegetation & Landscape Engine for Blender.

Generates organic, multi-species trees with curved tapered trunks, branching limbs,
secondary twigs, and hundreds of individual diamond/lanceolate leaf blades (NEVER
spherical or icosahedral low-poly blobs). Uses mesh datablock sharing (instancing)
for lightweight memory footprint on laptops and fast Cycles BVH construction.
"""

from __future__ import annotations

import math
import random
import bpy
import bmesh
from mathutils import Matrix, Vector
from typing import Dict, List


def _link_obj(name: str, mesh: bpy.types.Mesh, col: bpy.types.Collection, loc=(0, 0, 0), rot_z=0.0, scale=1.0):
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = (0.0, 0.0, rot_z)
    obj.scale = (scale, scale, scale)
    col.objects.link(obj)
    return obj


def _add_branch_tube(bm: bmesh.types.BMesh, points: List[Vector], radii: List[float], segs: int = 7, mat_index: int = 0):
    rings = []
    for i, pt in enumerate(points):
        if i == 0:
            tangent = (points[1] - points[0]).normalized()
        elif i == len(points) - 1:
            tangent = (points[-1] - points[-2]).normalized()
        else:
            tangent = (points[i + 1] - points[i - 1]).normalized()
        if tangent.length < 1e-6:
            tangent = Vector((0, 0, 1))
        up = Vector((0, 0, 1)) if abs(tangent.z) < 0.9 else Vector((1, 0, 0))
        side_a = tangent.cross(up).normalized()
        side_b = tangent.cross(side_a).normalized()
        r = radii[i]
        ring = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            v_pos = pt + (side_a * math.cos(ang) + side_b * math.sin(ang)) * r
            ring.append(bm.verts.new(v_pos))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = mat_index
            f.smooth = True

    if len(rings[-1]) >= 3:
        cap = bm.faces.new(rings[-1])
        cap.material_index = mat_index
        cap.smooth = True


def _add_leaf_blade(bm: bmesh.types.BMesh, origin: Vector, direction: Vector, length: float, width: float, mat_index: int = 1, droop: float = 0.25):
    d = direction.normalized()
    up = Vector((0, 0, 1)) if abs(d.z) < 0.92 else Vector((1, 0, 0))
    side = d.cross(up).normalized()
    normal = side.cross(d).normalized()
    p0 = origin
    p1 = origin + d * (length * 0.42) + side * (width * 0.5) + normal * (length * 0.08)
    p2 = origin + d * length - normal * (length * droop)
    p3 = origin + d * (length * 0.42) - side * (width * 0.5) + normal * (length * 0.08)
    v0 = bm.verts.new(p0)
    v1 = bm.verts.new(p1)
    v2 = bm.verts.new(p2)
    v3 = bm.verts.new(p3)
    f = bm.faces.new((v0, v1, v2, v3))
    f.material_index = mat_index
    f.smooth = True


def _build_broadleaf_tree_mesh(species: str, seed: int, bark_mat, leaf_mat, detail_scale: float = 1.0) -> bpy.types.Mesh:
    rng = random.Random(seed)
    bm = bmesh.new()

    if species == "olive":
        trunk_h, spread, leaf_len, leaf_w, main_branches = 2.1, 2.3, 0.24, 0.085, 5
        curve_amt = 0.36
    elif species == "maple":
        trunk_h, spread, leaf_len, leaf_w, main_branches = 2.6, 2.7, 0.30, 0.22, 6
        curve_amt = 0.18
    elif species == "birch":
        trunk_h, spread, leaf_len, leaf_w, main_branches = 3.2, 1.5, 0.20, 0.12, 6
        curve_amt = 0.14
    else:  # oak
        trunk_h, spread, leaf_len, leaf_w, main_branches = 2.5, 2.9, 0.28, 0.14, 6
        curve_amt = 0.22

    # Slightly flared & organically curving main trunk
    trunk_pts = [
        Vector((0, 0, -0.08)),
        Vector((rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), trunk_h * 0.32)),
        Vector((rng.uniform(-curve_amt, curve_amt), rng.uniform(-curve_amt, curve_amt), trunk_h * 0.68)),
        Vector((rng.uniform(-curve_amt * 0.7, curve_amt * 0.7), rng.uniform(-curve_amt * 0.7, curve_amt * 0.7), trunk_h)),
    ]
    base_r = 0.28 if species == "oak" else 0.20 if species == "birch" else 0.24
    trunk_r = [base_r * 1.25, base_r * 0.88, base_r * 0.72, base_r * 0.56]
    _add_branch_tube(bm, trunk_pts, trunk_r, segs=9, mat_index=0)

    leaf_per_twig = max(65, int(95 * detail_scale))
    crown_top = trunk_pts[-1]

    for b in range(main_branches):
        ang = (2.0 * math.pi * b) / main_branches + rng.uniform(-0.28, 0.28)
        elev = rng.uniform(0.55, 1.05) if species != "birch" else rng.uniform(0.75, 1.25)
        b_len = spread * rng.uniform(0.62, 0.95)
        start = trunk_pts[2].lerp(crown_top, rng.uniform(0.35, 1.0))
        d_vec = Vector((math.cos(ang), math.sin(ang), elev)).normalized()
        mid = start + d_vec * (b_len * 0.55) + Vector((0, 0, rng.uniform(0.1, 0.35)))
        end = start + d_vec * b_len + Vector((rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), rng.uniform(0.15, 0.65)))
        _add_branch_tube(bm, [start, mid, end], [base_r * 0.42, base_r * 0.24, base_r * 0.11], segs=6, mat_index=0)

        # Secondary limbs & twigs carrying dense angled leaf clusters
        sub_count = 3 if detail_scale >= 0.8 else 2
        for sb in range(sub_count):
            sa = ang + rng.uniform(-0.9, 0.9)
            se = rng.uniform(0.25, 1.15)
            s_origin = mid.lerp(end, rng.uniform(0.35, 1.0))
            s_dir = Vector((math.cos(sa), math.sin(sa), se)).normalized()
            s_len = rng.uniform(0.75, 1.45)
            s_end = s_origin + s_dir * s_len
            _add_branch_tube(bm, [s_origin, s_origin.lerp(s_end, 0.55), s_end], [base_r * 0.14, base_r * 0.08, base_r * 0.035], segs=5, mat_index=0)

            for _ in range(leaf_per_twig):
                t_pos = s_origin.lerp(s_end, rng.uniform(0.05, 1.15)) + Vector((
                    rng.uniform(-0.95, 0.95),
                    rng.uniform(-0.95, 0.95),
                    rng.uniform(-0.55, 0.82),
                ))
                l_dir = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.35, 0.95))).normalized()
                _add_leaf_blade(
                    bm, t_pos, l_dir,
                    length=leaf_len * rng.uniform(1.15, 1.85),
                    width=leaf_w * rng.uniform(1.2, 1.85),
                    mat_index=1,
                    droop=rng.uniform(0.15, 0.45),
                )

    # Central leader branch for tall organic crown silhouette
    leader_end = crown_top + Vector((rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35), spread * 0.72))
    _add_branch_tube(bm, [crown_top, crown_top.lerp(leader_end, 0.55), leader_end], [base_r * 0.40, base_r * 0.22, base_r * 0.08], segs=6, mat_index=0)
    for _ in range(leaf_per_twig * 4):
        t_pos = crown_top.lerp(leader_end, rng.uniform(0.15, 1.18)) + Vector((
            rng.uniform(-1.55, 1.55),
            rng.uniform(-1.55, 1.55),
            rng.uniform(-0.55, 0.95),
        ))
        l_dir = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.25, 0.95))).normalized()
        _add_leaf_blade(bm, t_pos, l_dir, leaf_len * rng.uniform(1.15, 1.85), leaf_w * rng.uniform(1.2, 1.85), 1, 0.28)

    mesh = bpy.data.meshes.new(f"AP_Tree_{species}_{seed}")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(bark_mat)
    mesh.materials.append(leaf_mat)
    return mesh


def _build_palm_mesh(seed: int, bark_mat, palm_mat) -> bpy.types.Mesh:
    rng = random.Random(seed)
    bm = bmesh.new()
    lean_x = rng.uniform(-0.45, 0.45)
    lean_y = rng.uniform(-0.45, 0.45)
    h = 5.2
    pts = [Vector((lean_x * (t ** 1.6), lean_y * (t ** 1.6), -0.05 + t * h)) for t in (0, 0.22, 0.48, 0.75, 1.0)]
    radii = [0.24, 0.19, 0.16, 0.14, 0.12]
    _add_branch_tube(bm, pts, radii, segs=9, mat_index=0)

    crown = pts[-1]
    frond_count = 13
    for i in range(frond_count):
        ang = (2.0 * math.pi * i) / frond_count + rng.uniform(-0.12, 0.12)
        pitch = rng.uniform(0.18, 0.85)
        f_len = rng.uniform(2.1, 2.75)
        dir_xy = Vector((math.cos(ang), math.sin(ang), 0))
        side = Vector((-math.sin(ang), math.cos(ang), 0))
        # Curved rachis stem
        r_pts = []
        for s in range(6):
            t = s / 5.0
            z = math.sin(pitch) * f_len * t - 1.05 * (t ** 2.2)
            r_pts.append(crown + dir_xy * (f_len * t) + Vector((0, 0, z)))
        _add_branch_tube(bm, r_pts, [0.032, 0.025, 0.02, 0.015, 0.01, 0.005], segs=4, mat_index=0)
        # Paired feathery leaflets along rachis
        for s in range(1, 13):
            t = s / 13.0
            seg_i = min(4, int(t * 5))
            lt = (t * 5) - seg_i
            pos = r_pts[seg_i].lerp(r_pts[seg_i + 1], lt)
            llen = 0.58 * math.sin(math.pi * max(0.1, min(0.95, t)))
            for sgn in (-1, 1):
                ldir = (side * sgn * 0.88 + dir_xy * 0.35 + Vector((0, 0, -0.35))).normalized()
                _add_leaf_blade(bm, pos, ldir, length=llen, width=0.075, mat_index=1, droop=0.38)

    mesh = bpy.data.meshes.new(f"AP_Tree_palm_{seed}")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(bark_mat)
    mesh.materials.append(palm_mat)
    return mesh


def _build_cypress_mesh(seed: int, bark_mat, leaf_mat) -> bpy.types.Mesh:
    rng = random.Random(seed)
    bm = bmesh.new()
    h = 5.4
    _add_branch_tube(bm, [Vector((0, 0, -0.05)), Vector((0, 0, h * 0.5)), Vector((0, 0, h * 0.94))], [0.14, 0.09, 0.025], segs=7, mat_index=0)

    # Dense ascending needle sprays forming authentic Italian cypress taper
    rings = 18
    for r in range(rings):
        t = r / (rings - 1)
        z = 0.72 + t * (h - 0.85)
        env = math.sin(math.pi * (0.14 + 0.84 * t)) * (1.0 - t * 0.42)
        rad = 0.56 * env + 0.08
        sprays = max(6, int(13 * env) + 4)
        for s in range(sprays):
            ang = (2.0 * math.pi * s) / sprays + r * 0.45 + rng.uniform(-0.2, 0.2)
            base = Vector((math.cos(ang) * rad * 0.35, math.sin(ang) * rad * 0.35, z))
            ldir = Vector((math.cos(ang) * 0.62, math.sin(ang) * 0.62, rng.uniform(0.62, 1.0))).normalized()
            _add_leaf_blade(bm, base, ldir, length=0.34 + 0.26 * env, width=0.14 + 0.08 * env, mat_index=1, droop=0.05)

    mesh = bpy.data.meshes.new(f"AP_Tree_cypress_{seed}")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(bark_mat)
    mesh.materials.append(leaf_mat)
    return mesh


def _build_shrub_mesh(species: str, seed: int, leaf_mat, flower_mat=None) -> bpy.types.Mesh:
    rng = random.Random(seed)
    bm = bmesh.new()

    if species == "ornamental_grass":
        blades = 44
        for _ in range(blades):
            ang = rng.uniform(0, 2 * math.pi)
            r = rng.uniform(0.0, 0.22)
            origin = Vector((math.cos(ang) * r, math.sin(ang) * r, 0.0))
            ldir = Vector((math.cos(ang) * rng.uniform(0.35, 0.78), math.sin(ang) * rng.uniform(0.35, 0.78), rng.uniform(0.55, 1.0))).normalized()
            _add_leaf_blade(bm, origin, ldir, length=rng.uniform(0.48, 0.88), width=0.055, mat_index=0, droop=0.65)
    elif species == "agave":
        for i in range(18):
            ang = (2.0 * math.pi * i) / 18 + rng.uniform(-0.1, 0.1)
            tier = i % 3
            elev = 0.28 + tier * 0.26
            ldir = Vector((math.cos(ang), math.sin(ang), elev)).normalized()
            _add_leaf_blade(bm, Vector((0, 0, 0.04)), ldir, length=0.52 - tier * 0.08, width=0.13, mat_index=0, droop=0.14)
    elif species == "fern":
        for i in range(14):
            ang = (2.0 * math.pi * i) / 14 + rng.uniform(-0.15, 0.15)
            ldir = Vector((math.cos(ang), math.sin(ang), rng.uniform(0.35, 0.7))).normalized()
            _add_leaf_blade(bm, Vector((0, 0, 0.05)), ldir, length=rng.uniform(0.42, 0.65), width=0.18, mat_index=0, droop=0.45)
    else:
        # boxwood / lavender / bougainvillea leafy mound with flower sprays
        count = 68 if species == "boxwood" else 52
        for i in range(count):
            phi = rng.uniform(0, 2 * math.pi)
            costheta = rng.uniform(0.0, 0.96)
            sintheta = math.sqrt(max(0.0, 1.0 - costheta * costheta))
            rad = rng.uniform(0.18, 0.56)
            pos = Vector((math.cos(phi) * sintheta * rad, math.sin(phi) * sintheta * rad, costheta * rad * 0.72 + 0.05))
            ldir = Vector((math.cos(phi) * sintheta, math.sin(phi) * sintheta, costheta + 0.2)).normalized()
            use_flower = flower_mat is not None and i % 3 == 0 and costheta > 0.32
            _add_leaf_blade(
                bm, pos, ldir,
                length=rng.uniform(0.16, 0.26) if not use_flower else rng.uniform(0.12, 0.20),
                width=rng.uniform(0.08, 0.13) if not use_flower else rng.uniform(0.07, 0.11),
                mat_index=1 if use_flower else 0,
                droop=0.15,
            )

    mesh = bpy.data.meshes.new(f"AP_Shrub_{species}_{seed}")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(leaf_mat)
    if flower_mat is not None:
        mesh.materials.append(flower_mat)
    return mesh


def _build_grass_tuft_mesh(grass_mat) -> bpy.types.Mesh:
    rng = random.Random(777)
    bm = bmesh.new()
    for i in range(12):
        ang = (2.0 * math.pi * i) / 12 + rng.uniform(-0.25, 0.25)
        ox = rng.uniform(-0.08, 0.08)
        oy = rng.uniform(-0.08, 0.08)
        d = Vector((math.cos(ang) * 0.32, math.sin(ang) * 0.32, 0.95)).normalized()
        _add_leaf_blade(bm, Vector((ox, oy, 0.0)), d, length=rng.uniform(0.09, 0.17), width=0.022, mat_index=0, droop=0.35)
    mesh = bpy.data.meshes.new("AP_GrassTuft")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(grass_mat)
    return mesh


def build_landscape_and_nature(
    ir: dict,
    mats: Dict[str, bpy.types.Material],
    col: bpy.types.Collection,
    detail_scale: float = 1.0,
):
    """Builds undulating organic terrain, lawn grass instancing, pathways, planter beds, multi-species trees & flowering shrubs."""
    ls = ir.get("landscape", {})
    tw = float(ls.get("terrainWidth", 160.0))
    td = float(ls.get("terrainDepth", 160.0))
    relief = float(ls.get("terrainRelief", 1.2))
    include_hills = bool(ls.get("includeDistantHills", True))

    # 1. Undulating subdivided terrain (flat around building pad, gentle natural hills beyond 26m)
    bm = bmesh.new()
    nx, ny = 42, 42
    verts = []
    for iy in range(ny + 1):
        row = []
        wy = -td / 2 + (iy / ny) * td
        for ix in range(nx + 1):
            wx = -tw / 2 + (ix / nx) * tw
            dist = math.hypot(wx, wy)
            wz = -0.02
            if include_hills and dist > 28.0:
                t = min(1.0, (dist - 28.0) / 48.0)
                wz = -0.02 + (t * t) * relief * (
                    1.0 + 0.65 * math.sin(wx * 0.075) * math.cos(wy * 0.065)
                    + 0.4 * math.sin((wx + wy) * 0.05)
                ) * 4.2
            row.append(bm.verts.new((wx, wy, wz)))
        verts.append(row)
    for iy in range(ny):
        for ix in range(nx):
            f = bm.faces.new((verts[iy][ix], verts[iy][ix + 1], verts[iy + 1][ix + 1], verts[iy + 1][ix]))
            f.smooth = True
    t_mesh = bpy.data.meshes.new("AP_Terrain")
    bm.to_mesh(t_mesh)
    bm.free()
    t_mesh.materials.append(mats["grass_meadow"])
    _link_obj("Terrain_Ground", t_mesh, col)

    # 2. Instanced grass tufts around the lawn foreground (excluding building footprint & pool)
    if ls.get("hasLawnGrassScatter", True):
        tuft_mesh = _build_grass_tuft_mesh(mats["grass_meadow"])
        density = ls.get("grassDensity", "medium")
        count = 65 if density == "low" else 140 if density == "medium" else 280
        rng = random.Random(901)
        fp_w = float(ir["metadata"].get("footprintWidth", 15.0)) / 2 + 2.2
        fp_d = float(ir["metadata"].get("footprintDepth", 9.2)) / 2 + 3.0
        pool = ls.get("pool")
        placed = 0
        for _ in range(count * 3):
            if placed >= count:
                break
            gx = rng.uniform(-19.5, 19.5)
            gy = rng.uniform(-16.5, 17.0)  # Blender Y = -WebGL Z
            if abs(gx) < fp_w and abs(gy) < fp_d:
                continue
            if pool and abs(gx - pool["x"]) < pool["width"] / 2 + 2.2 and abs(gy + pool["z"]) < pool["depth"] / 2 + 2.2:
                continue
            _link_obj(
                f"GrassTuft_{placed}", tuft_mesh, col,
                loc=(gx, gy, -0.01),
                rot_z=rng.uniform(0, 6.28),
                scale=rng.uniform(0.85, 1.45),
            )
            placed += 1

    # 3. Natural stone planter beds with curbing + dark mulch soil
    for idx, bed in enumerate(ls.get("planterBeds", [])):
        bx, bz = float(bed["x"]), float(bed["z"])
        bw, bd, bh = float(bed["width"]), float(bed["depth"]), float(bed.get("height", 0.28))
        # Curb
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(bx, -bz, bh / 2))
        curb = bpy.context.active_object
        curb.name = f"PlanterCurb_{idx}"
        curb.scale = (bw, bd, bh)
        curb.data.materials.append(mats["concrete_boardformed"])
        bpy.ops.object.transform_apply(scale=True)
        mod = curb.modifiers.new("Bevel", "BEVEL")
        mod.width = 0.018
        mod.segments = 2
        for c in list(curb.users_collection):
            c.objects.unlink(curb)
        col.objects.link(curb)
        # Soil bed
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(bx, -bz, bh - 0.01))
        soil = bpy.context.active_object
        soil.name = f"PlanterSoil_{idx}"
        soil.scale = (max(0.2, bw - 0.16), max(0.2, bd - 0.16), 0.05)
        soil.data.materials.append(mats["soil_mulch"])
        for c in list(soil.users_collection):
            c.objects.unlink(soil)
        col.objects.link(soil)

    # 4. Natural stone stepping pathways
    for p_idx, path in enumerate(ls.get("pathways", [])):
        pts = path.get("points", [])
        pw = float(path.get("width", 1.8))
        p_mat = mats.get(path.get("material", "stone_travertine"), mats["stone_travertine"])
        if len(pts) >= 2:
            x0, z0 = pts[0]
            x1, z1 = pts[-1]
            dist = math.hypot(x1 - x0, z1 - z0)
            steps = max(2, int(dist / 1.12)) if path.get("steppingStones") else 1
            for s in range(steps):
                t = (s + 0.5) / steps
                sx = x0 + (x1 - x0) * t
                sz = z0 + (z1 - z0) * t
                bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sx, -sz, 0.032))
                st = bpy.context.active_object
                st.name = f"PathStone_{p_idx}_{s}"
                st.scale = (pw, 0.84 if path.get("steppingStones") else dist, 0.064)
                st.data.materials.append(p_mat)
                bpy.ops.object.transform_apply(scale=True)
                bm_mod = st.modifiers.new("Bevel", "BEVEL")
                bm_mod.width = 0.012
                bm_mod.segments = 2
                for c in list(st.users_collection):
                    c.objects.unlink(st)
                col.objects.link(st)

    # 5. Driveway apron
    drv = ls.get("driveway")
    if drv:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(drv["x"], -drv["z"], 0.025))
        d_obj = bpy.context.active_object
        d_obj.name = "Driveway_Apron"
        d_obj.scale = (drv["width"], drv["depth"], 0.05)
        d_obj.data.materials.append(mats.get(drv.get("material", "paver_granite"), mats["paver_granite"]))
        for c in list(d_obj.users_collection):
            c.objects.unlink(d_obj)
        col.objects.link(d_obj)

    # 6. Multi-species instanced tree prototypes (shared mesh datablocks per species/variant!)
    tree_cache: Dict[str, bpy.types.Mesh] = {}
    for t in ls.get("trees", []):
        species = t.get("species", "oak")
        variant = int(t.get("seed", 1)) % 2
        key = f"{species}_{variant}"
        if key not in tree_cache:
            if species == "palm":
                tree_cache[key] = _build_palm_mesh(t["seed"], mats["bark_oak"], mats["foliage_palm"])
            elif species == "cypress":
                tree_cache[key] = _build_cypress_mesh(t["seed"], mats["bark_oak"], mats["foliage_cypress"])
            else:
                tree_cache[key] = _build_broadleaf_tree_mesh(species, t["seed"], mats["bark_oak"], mats["foliage_broadleaf"], detail_scale)
        base_h = 5.4 if species in ("palm", "cypress") else 5.2
        sc = float(t.get("height", base_h)) / base_h
        _link_obj(
            f"Tree_{t['id']}_{species}",
            tree_cache[key],
            col,
            loc=(float(t["x"]), -float(t["z"]), float(t.get("y", 0.0))),
            rot_z=math.radians(float(t.get("rotationDeg", 0.0))),
            scale=sc,
        )

    # 7. Multi-species shrubs, ornamental grasses & flowering accents
    shrub_cache: Dict[str, bpy.types.Mesh] = {}
    for sh in ls.get("shrubs", []):
        sp = sh.get("species", "boxwood")
        if sp not in shrub_cache:
            f_mat = None
            if sp == "bougainvillea":
                f_mat = mats["flower_bougainvillea"]
            elif sp == "lavender":
                f_mat = mats["flower_lavender"]
            shrub_cache[sp] = _build_shrub_mesh(sp, int(sh.get("seed", 11)), mats["foliage_broadleaf"], f_mat)
        sc = float(sh.get("radius", 0.55)) / 0.55
        _link_obj(
            f"Shrub_{sh['id']}_{sp}",
            shrub_cache[sp],
            col,
            loc=(float(sh["x"]), -float(sh["z"]), float(sh.get("y", 0.0))),
            rot_z=float(sh.get("seed", 0)) * 0.7,
            scale=sc,
        )
