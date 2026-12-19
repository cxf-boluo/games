import bpy
import math
import os
import json
from mathutils import Vector, Euler

ROOT = "/Users/cxf/work-tern/games/assets/characters3d"
TARGET = os.environ.get("ZODIAC_TARGET", "all")
PREVIEW_RES = int(os.environ.get("ZODIAC_RES", "768"))

# --- Utility -----------------------------------------------------------------

def reset_scene():
    # Keep the scene collection itself, remove every child collection and object.
    # This avoids stale empty CHAR_*/STUDIO collections after repeated builds.
    scene_coll = bpy.context.scene.collection
    for coll in list(scene_coll.children):
        scene_coll.children.unlink(coll)
        bpy.data.collections.remove(coll)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(datablocks):
            if block.users == 0:
                datablocks.remove(block)
    for coll in list(bpy.data.collections):
        if coll.users == 0:
            bpy.data.collections.remove(coll)


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hexstr, alpha=1.0):
    h = hexstr.lstrip('#')
    vals = [int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(srgb_to_linear(v) for v in vals) + (alpha,)


def make_material(name, color, roughness=0.55, metallic=0.0, emission=0.0, emission_color=None, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = hex_rgba(color, alpha)
    nodes = m.node_tree.nodes
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = hex_rgba(color, alpha)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = 'DITHERED'
        except Exception:
            pass
    if emission > 0.0:
        bsdf.inputs["Emission Color"].default_value = hex_rgba(emission_color or color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission
    m.node_tree.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m


def add_fabric_grain(mat, scale=18.0, strength=0.12):
    """Add subtle procedural grain for close-up Eevee/Cycles renders.
    GLB keeps the clean base material, while the Blender beauty render gets
    tactile cloth/fur surface breakup."""
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf or nt.nodes.get("Grain Bump"):
        return
    tex = nt.nodes.new("ShaderNodeTexNoise")
    tex.name = "Grain Noise"
    tex.inputs["Scale"].default_value = scale
    tex.inputs["Detail"].default_value = 3.0
    tex.inputs["Roughness"].default_value = 0.65
    bump = nt.nodes.new("ShaderNodeBump")
    bump.name = "Grain Bump"
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = 0.035
    nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def move_to_collection(obj, coll):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    coll.objects.link(obj)
    return obj


def smooth(obj):
    if obj.type == 'MESH':
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


def add_sphere(name, loc, scale, mat, coll, rotation=(0, 0, 0), seg=20, rings=12, smooth_shade=True):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, location=loc, rotation=rotation)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    if mat:
        o.data.materials.append(mat)
    move_to_collection(o, coll)
    if smooth_shade:
        smooth(o)
    return o


def add_between(name, p1, p2, rx, ry, mat, coll, seg=20, rings=12):
    p1 = Vector(p1); p2 = Vector(p2)
    mid = (p1 + p2) * 0.5
    d = p2 - p1
    length = d.length
    q = d.to_track_quat('Z', 'Y')
    return add_sphere(name, mid, (rx, ry, length * 0.5), mat, coll, rotation=q.to_euler(), seg=seg, rings=rings)


def add_cylinder(name, loc, radius, depth, mat, coll, rotation=(0, 0, 0), vertices=24, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc, rotation=rotation)
    o = bpy.context.object; o.name = name
    if mat: o.data.materials.append(mat)
    move_to_collection(o, coll)
    if bevel > 0:
        mod = o.modifiers.new("Soft edges", 'BEVEL')
        mod.width = bevel; mod.segments = 2
    try:
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.shade_smooth_by_angle()
    except Exception:
        smooth(o)
    return o


def add_cone(name, loc, r1, r2, depth, mat, coll, rotation=(0, 0, 0), vertices=18):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rotation)
    o = bpy.context.object; o.name = name
    if mat: o.data.materials.append(mat)
    move_to_collection(o, coll)
    smooth(o)
    return o


def add_torus(name, loc, major, minor, mat, coll, rotation=(0, 0, 0), major_segments=32, minor_segments=8, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=major_segments, minor_segments=minor_segments, location=loc, rotation=rotation)
    o = bpy.context.object; o.name = name
    o.scale = scale
    if mat: o.data.materials.append(mat)
    move_to_collection(o, coll)
    smooth(o)
    return o


def add_bevel_cube(name, loc, scale, mat, coll, rotation=(0, 0, 0), bevel=0.04, segments=3):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rotation)
    o = bpy.context.object; o.name = name
    o.scale = scale
    if mat: o.data.materials.append(mat)
    move_to_collection(o, coll)
    mod = o.modifiers.new("Rounded", 'BEVEL'); mod.width = bevel; mod.segments = segments
    smooth(o)
    return o


def add_tube(name, pts, radii, mat, coll, bevel=0.03, cyclic=False, resolution=10, bevel_resolution=3):
    cu = bpy.data.curves.new(name + "_curve", type='CURVE')
    cu.dimensions = '3D'
    cu.resolution_u = resolution
    cu.bevel_depth = bevel
    cu.bevel_resolution = bevel_resolution
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*p, 1.0)
        sp.points[i].radius = radii[i] if isinstance(radii, (list, tuple)) else radii
    sp.use_cyclic_u = cyclic
    ob = bpy.data.objects.new(name, cu)
    coll.objects.link(ob)
    if mat: cu.materials.append(mat)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target='MESH')
    ob = bpy.context.object
    smooth(ob)
    return ob


def curve_points(p0, p1, p2, p3, n=16):
    p0, p1, p2, p3 = map(Vector, (p0, p1, p2, p3))
    out = []
    for i in range(n):
        t = i / (n - 1)
        q = (1-t)**3*p0 + 3*(1-t)**2*t*p1 + 3*(1-t)*t*t*p2 + t**3*p3
        out.append(tuple(q))
    return out


def make_loft(name, rings, mat, coll, segs=40, subsurf=1):
    """rings = [(z, rx, ry, y_offset), ...] rise along Z."""
    verts = []
    faces = []
    for z, rx, ry, yoff in rings:
        for j in range(segs):
            a = 2 * math.pi * j / segs
            verts.append((math.cos(a) * rx, math.sin(a) * ry + yoff, z))
    for i in range(len(rings) - 1):
        for j in range(segs):
            a = i * segs + j
            b = i * segs + (j + 1) % segs
            c = (i + 1) * segs + (j + 1) % segs
            d = (i + 1) * segs + j
            faces.append((a, b, c, d))
    faces.append(tuple(range(segs - 1, -1, -1)))
    faces.append(tuple((len(rings)-1)*segs + j for j in range(segs)))
    mesh = bpy.data.meshes.new(name + "_mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    o = bpy.data.objects.new(name, mesh)
    coll.objects.link(o)
    smooth(o)
    if subsurf:
        mod = o.modifiers.new("Smooth loft", 'SUBSURF'); mod.levels = subsurf; mod.render_levels = subsurf
    return o


def add_character_coll(cid):
    coll = bpy.data.collections.new("CHAR_" + cid)
    bpy.context.scene.collection.children.link(coll)
    return coll


def add_studio(target_z=1.25, cam_loc=(3.2, -7.2, 2.35), lens=68, ortho=False):
    scene = bpy.context.scene
    studio = bpy.data.collections.new("STUDIO")
    scene.collection.children.link(studio)

    def point_at(obj, target):
        d = Vector(target) - obj.location
        obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

    cam_data = bpy.data.cameras.new("BeautyCam")
    cam = bpy.data.objects.new("BeautyCam", cam_data)
    studio.objects.link(cam)
    cam.location = cam_loc
    cam_data.lens = lens
    point_at(cam, (0, 0, target_z))
    scene.camera = cam

    def area(name, loc, energy, color, size, target=(0, 0, target_z)):
        data = bpy.data.lights.new(name, 'AREA')
        data.energy = energy
        data.color = color
        data.shape = 'DISK'
        data.size = size
        obj = bpy.data.objects.new(name, data)
        studio.objects.link(obj)
        obj.location = loc
        point_at(obj, target)
        return obj

    area("Key_Warm", (3.8, -4.6, 4.8), 1150, (1.0, 0.72, 0.47), 3.8)
    area("Fill_Cool", (-4.0, -2.8, 3.0), 650, (0.42, 0.62, 1.0), 3.5)
    area("Rim_Fire", (1.0, 4.2, 3.6), 1450, (1.0, 0.35, 0.12), 2.8)
    area("Top_Soft", (0.0, 0.0, 5.2), 550, (1.0, 0.78, 0.55), 4.0)

    world = bpy.data.worlds.get("ZodiacWorld") or bpy.data.worlds.new("ZodiacWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.075, 0.055, 0.045, 1)
        bg.inputs[1].default_value = 0.55
    return studio


def configure_render(output_path, res_x=768, res_y=960, transparent=True, engine='BLENDER_EEVEE'):
    scene = bpy.context.scene
    try:
        scene.render.engine = engine
    except Exception:
        scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    scene.render.film_transparent = transparent
    scene.render.filepath = output_path
    scene.render.use_file_extension = True
    try:
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    try:
        scene.render.image_settings.color_depth = '8'
    except Exception:
        pass
    scene.render.fps = 24
    scene.render.fps_base = 1.0
    try:
        scene.render.resolution_percentage = 100
        scene.render.engine = 'BLENDER_EEVEE_NEXT'
    except Exception:
        pass


def export_character(coll, blend_path, glb_path):
    scene = bpy.context.scene
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.object.select_all(action='DESELECT')
    objs = [o for o in coll.objects if o.type in {'MESH', 'CURVE', 'ARMATURE', 'EMPTY'}]
    for o in objs:
        o.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]
    try:
        bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True)
    except TypeError:
        bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB', use_selection=True)


def render_png(path):
    scene = bpy.context.scene
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def render_turnaround(coll, cid, target_z=1.3, res=(512, 640)):
    """Render four orthographic-style angles for the asset review sheet."""
    scene = bpy.context.scene
    cam = scene.camera
    if not cam:
        add_studio(target_z=target_z)
        cam = scene.camera
    old_loc = cam.location.copy()
    old_rot = cam.rotation_euler.copy()
    old_lens = cam.data.lens
    old_ortho = cam.data.type
    paths = []
    for tag, loc, lens in (
        ("front", (0.0, -8.2, target_z + 0.42), 68),
        ("threeq", (4.7, -6.9, target_z + 0.72), 67),
        ("side", (7.7, -0.9, target_z + 0.35), 68),
        ("back", (1.6, 8.0, target_z + 0.58), 68),
    ):
        cam.location = loc
        d = Vector((0, 0, target_z)) - cam.location
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        configure_render(os.path.join(ROOT, "previews", f"{cid}_{tag}.png"), res[0], res[1], transparent=True)
        render_png(os.path.join(ROOT, "previews", f"{cid}_{tag}.png"))
        paths.append(f"previews/{cid}_{tag}.png")
    cam.location = old_loc
    cam.rotation_euler = old_rot
    cam.data.lens = old_lens
    cam.data.type = old_ortho
    return paths


def make_hero_composite(cid):
    """Compose a branded transparent-card visual from the 3D hero render."""
    png_path = os.path.join(ROOT, "previews", f"{cid}_transparent.png")
    img = bpy.data.images.load(png_path, check_existing=False)
    w, h = img.size
    out = bpy.data.images.new(f"hero_{cid}_card", width=w, height=h, alpha=True)
    import numpy as np
    pix = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
    # softly warm up the transparent character pixels, leave alpha intact
    pix[..., :3] = np.clip(pix[..., :3] * np.array([1.02, 0.98, 0.93], dtype=np.float32), 0, 1)
    out.pixels = pix.ravel().tolist()
    out.filepath_raw = os.path.join(ROOT, "previews", f"{cid}_card.png")
    out.file_format = 'PNG'
    out.save()
    bpy.data.images.remove(img)


def add_glow_backdrop(cid, palette):
    """A studio-only warm halo plane that stays out of the exported GLB."""
    studio = next((c for c in bpy.data.collections if c.name.startswith("STUDIO")), None)
    if studio is None:
        return
    mat = make_material(f"{cid}_Backdrop_Glow", palette, roughness=0.95, emission=0.35)
    bpy.ops.mesh.primitive_plane_add(size=2.0, location=(0, 0.72, 1.35), rotation=(math.radians(90), 0, 0))
    o = bpy.context.object; o.name = f"{cid}_Backdrop_Glow"; o.scale = (2.0, 2.4, 1.0)
    o.data.materials.append(mat)
    move_to_collection(o, studio)
    # make it visible only to camera, so it acts as colored key/rim
    try:
        o.visible_shadow = False
    except Exception:
        pass
    return o


# --- Laodun (Ox) -------------------------------------------------------------

def build_laodun():
    reset_scene()
    scene = bpy.context.scene
    coll = add_character_coll("laodun")

    fur = make_material("L_Fur_Brown", "#8A5630", roughness=0.86)
    fur_dark = make_material("L_Fur_Dark", "#55301D", roughness=0.9)
    muzzle = make_material("L_Muzzle", "#D9B47B", roughness=0.87)
    muzzle_hi = make_material("L_Muzzle_Hi", "#F0D2A0", roughness=0.8)
    nose = make_material("L_Nose", "#2B1712", roughness=0.32)
    eye_white = make_material("L_Eye_White", "#F6EED9", roughness=0.22)
    iris = make_material("L_Iris", "#6B3515", roughness=0.25)
    pupil = make_material("L_Pupil", "#090604", roughness=0.16)
    catch = make_material("L_Catchlight", "#FFFFFF", roughness=0.05, emission=0.2)
    horn = make_material("L_Horn", "#D8C28D", roughness=0.48)
    horn_tip = make_material("L_Horn_Tip", "#4B3322", roughness=0.55)
    coat = make_material("L_Coat_Teal", "#173C3A", roughness=0.88)
    coat_hi = make_material("L_Coat_Seam", "#245250", roughness=0.86)
    wool = make_material("L_Wool", "#D8C3A0", roughness=0.98)
    wool_dark = make_material("L_Wool_Shadow", "#BBA17A", roughness=0.98)
    red = make_material("L_Red_Sash", "#7B1E1A", roughness=0.72)
    red_hi = make_material("L_Red_Lantern", "#C13027", roughness=0.44)
    gold = make_material("L_Antique_Gold", "#C69A4A", roughness=0.28, metallic=0.82)
    bronze = make_material("L_Antique_Bronze", "#806544", roughness=0.36, metallic=0.78)
    bronze_dark = make_material("L_Bronze_Dark", "#3B2A1C", roughness=0.46, metallic=0.55)
    leather = make_material("L_Leather", "#2C1A14", roughness=0.62)
    sole = make_material("L_Sole", "#120F0D", roughness=0.9)
    pants = make_material("L_Pants", "#252725", roughness=0.9)
    wood = make_material("L_Wood", "#8A5A2B", roughness=0.65)
    wood_dark = make_material("L_Wood_Dark", "#4B2B17", roughness=0.68)
    tooth = make_material("L_Tooth", "#F0E5CC", roughness=0.38)
    add_fabric_grain(fur, scale=21.0, strength=0.18)
    add_fabric_grain(fur_dark, scale=24.0, strength=0.18)
    add_fabric_grain(coat, scale=13.0, strength=0.14)
    add_fabric_grain(wool, scale=15.0, strength=0.22)

    # boots and legs
    for side, x in (("R", -0.24), ("L", 0.24)):
        add_sphere(f"L_{side}_Boot", (x, -0.09, 0.15), (0.205, 0.31, 0.17), leather, coll)
        add_sphere(f"L_{side}_Boot_Toe", (x, -0.30, 0.13), (0.175, 0.19, 0.12), leather, coll)
        add_bevel_cube(f"L_{side}_Sole", (x, -0.12, 0.045), (0.36, 0.62, 0.075), sole, coll, bevel=0.06)
        add_torus(f"L_{side}_Boot_Cuff", (x, 0.02, 0.32), 0.145, 0.045, fur_dark, coll, scale=(1, 1.1, 1))
        add_between(f"L_{side}_Leg", (x, 0.02, 0.34), (x, 0.03, 0.72), 0.17, 0.17, pants, coll)
        add_between(f"L_{side}_Trouser_Puff", (x, -0.03, 0.42), (x, 0.0, 0.64), 0.205, 0.19, pants, coll)

    # broad padded torso
    make_loft("L_Torso_Coat", [
        (0.58, 0.50, 0.34, 0.03),
        (0.66, 0.58, 0.39, 0.02),
        (0.82, 0.57, 0.41, 0.00),
        (1.05, 0.60, 0.43, -0.01),
        (1.28, 0.59, 0.42, -0.01),
        (1.46, 0.55, 0.37, 0.00),
        (1.60, 0.42, 0.30, 0.01),
        (1.67, 0.24, 0.22, 0.02),
    ], coat, coll, subsurf=1)
    add_torus("L_Coat_Hem", (0, 0.025, 0.66), 0.54, 0.055, coat_hi, coll, scale=(1, 0.70, 1), major_segments=56)
    add_torus("L_Coat_Collar", (0, 0.02, 1.63), 0.29, 0.075, coat_hi, coll, scale=(1, 0.82, 1), major_segments=40)

    # padded coat front panel and frog closures
    add_sphere("L_Coat_Placket", (0, -0.407, 1.12), (0.065, 0.035, 0.43), coat_hi, coll)
    for z in (0.78, 0.96, 1.14, 1.32, 1.49):
        add_torus(f"L_Frog_{z:.2f}", (0.0, -0.452, z), 0.055, 0.016, wool_dark, coll, rotation=(math.pi/2, 0, 0), major_segments=24, minor_segments=8, scale=(1.3, 1, 0.75))
        add_sphere(f"L_Frog_Knot_{z:.2f}", (0.0, -0.462, z), (0.025, 0.022, 0.025), gold, coll)

    # quilted seams
    for x in (-0.36, -0.23, 0.23, 0.36):
        pts = curve_points((x, -0.39, 0.70), (x*0.92, -0.445, 1.0), (x*0.95, -0.43, 1.34), (x*0.82, -0.32, 1.56), n=12)
        add_tube(f"L_Quilt_{x:+.2f}", pts, 0.010, coat_hi, coll, bevel=0.012)
    for z, yy in ((0.89, -0.43), (1.16, -0.46), (1.40, -0.42)):
        pts = curve_points((-0.47, yy, z), (-0.20, yy-0.04, z+0.012), (0.20, yy-0.04, z+0.012), (0.47, yy, z), n=14)
        add_tube(f"L_Quilt_H_{z:.2f}", pts, 0.008, coat_hi, coll, bevel=0.010)

    # sheepskin shoulder collar & front trim, built from soft wool clusters
    for side, x in (("R", -1), ("L", 1)):
        for i, (dx, y, z, sc) in enumerate([(0.08, -0.27, 1.56, 0.15), (0.18, -0.25, 1.50, 0.14), (0.34, -0.20, 1.45, 0.155),
                                            (0.43, -0.08, 1.47, 0.16), (0.36, 0.10, 1.51, 0.155), (0.22, 0.20, 1.56, 0.14),
                                            (0.10, 0.22, 1.61, 0.14)]):
            add_sphere(f"L_Wool_{side}_{i}", (x*dx, y, z), (sc, sc*0.95, sc*0.95), wool if i % 3 else wool_dark, coll, seg=24, rings=16)
        # front lappet of sheepskin
        pts = curve_points((x*0.17, -0.405, 1.52), (x*0.27, -0.44, 1.34), (x*0.32, -0.444, 1.04), (x*0.36, -0.40, 0.76), n=12)
        add_tube(f"L_Wool_Lapel_{side}", pts, [0.085, 0.08, 0.082, 0.076, 0.08, 0.075, 0.078, 0.074, 0.072, 0.068, 0.064, 0.06], wool, coll, bevel=0.09, bevel_resolution=5)
        # tufts on lapel
        for j, z in enumerate((1.33, 1.16, 0.99, 0.82)):
            add_sphere(f"L_Wool_Tuft_{side}_{j}", (x*(0.27 + j*0.018), -0.492, z), (0.075, 0.055, 0.085), wool_dark if j % 2 else wool, coll, seg=20, rings=12)

    # red sash and knot + tassels
    add_torus("L_Sash", (0, 0.008, 0.83), 0.585, 0.075, red, coll, scale=(1, 0.715, 1), major_segments=64)
    add_sphere("L_Sash_Knot", (-0.43, -0.33, 0.84), (0.11, 0.085, 0.10), red, coll)
    add_torus("L_Sash_Knot_Loop1", (-0.47, -0.40, 0.89), 0.075, 0.032, red, coll, rotation=(0.3, 0.4, 0.2), scale=(1.2, 1, 1))
    add_torus("L_Sash_Knot_Loop2", (-0.36, -0.40, 0.89), 0.075, 0.032, red, coll, rotation=(-0.3, -0.4, -0.2), scale=(1.2, 1, 1))
    for i, (x, y) in enumerate(((-0.49, -0.35), (-0.40, -0.39))):
        pts = curve_points((x, y, 0.79), (x-0.04, y-0.04, 0.66), (x-0.01, y-0.03, 0.52), (x-0.06, y+0.01, 0.43), n=10)
        add_tube(f"L_Sash_Tail_{i}", pts, 0.038, red, coll, bevel=0.045, bevel_resolution=4)

    # arms: elbow-out, right hand on mallet, left hand relaxed by gong
    # viewer-left arm (character right)
    add_sphere("L_R_Shoulder", (-0.54, 0.00, 1.43), (0.24, 0.25, 0.24), coat, coll)
    add_between("L_R_UpperArm", (-0.55, 0.0, 1.39), (-0.76, -0.10, 1.06), 0.21, 0.22, coat, coll)
    add_between("L_R_Forearm", (-0.76, -0.10, 1.06), (-0.54, -0.38, 0.87), 0.19, 0.18, coat, coll)
    add_sphere("L_R_Elbow", (-0.76, -0.10, 1.06), (0.20, 0.20, 0.20), coat, coll)
    add_torus("L_R_Cuff", (-0.61, -0.31, 0.925), 0.155, 0.045, wool_dark, coll)
    add_sphere("L_R_Hand", (-0.50, -0.43, 0.85), (0.135, 0.13, 0.14), fur_dark, coll)
    # fingers grip mallet
    for i, ang in enumerate((-0.42, -0.22, -0.02, 0.18)):
        add_between(f"L_R_Finger_{i}", (-0.54, -0.45, 0.88 - i*0.035), (-0.45, -0.52, 0.86 - i*0.034), 0.036, 0.035, fur_dark, coll, seg=16, rings=10)
    add_between("L_R_Thumb", (-0.52, -0.42, 0.90), (-0.43, -0.47, 0.92), 0.04, 0.038, fur_dark, coll, seg=16, rings=10)

    # viewer-right arm (character left), elbow out with hand on hip
    add_sphere("L_L_Shoulder", (0.54, 0.00, 1.43), (0.24, 0.25, 0.24), coat, coll)
    add_between("L_L_UpperArm", (0.55, 0.0, 1.39), (0.79, -0.04, 1.04), 0.21, 0.22, coat, coll)
    add_between("L_L_Forearm", (0.79, -0.04, 1.04), (0.57, -0.31, 0.82), 0.18, 0.175, coat, coll)
    add_sphere("L_L_Elbow", (0.79, -0.04, 1.04), (0.20, 0.20, 0.20), coat, coll)
    add_torus("L_L_Cuff", (0.64, -0.25, 0.875), 0.145, 0.042, wool_dark, coll)
    add_sphere("L_L_Hand", (0.53, -0.35, 0.82), (0.13, 0.13, 0.13), fur_dark, coll)
    for i, z in enumerate((0.84, 0.80, 0.76, 0.72)):
        add_between(f"L_L_Finger_{i}", (0.54, -0.38, z), (0.46, -0.40, z-0.035), 0.033, 0.032, fur_dark, coll, seg=14, rings=8)

    # mallet in right hand, big wooden head near knee/hip
    add_between("L_Mallet_Handle", (-0.58, -0.39, 0.70), (-0.22, -0.58, 1.13), 0.032, 0.032, wood, coll, seg=18, rings=10)
    add_sphere("L_Mallet_Head", (-0.19, -0.59, 1.17), (0.115, 0.16, 0.105), wood_dark, coll, rotation=(0.2, -0.5, 0.4))
    add_torus("L_Mallet_Band", (-0.19, -0.59, 1.17), 0.12, 0.02, gold, coll, rotation=(0.2, math.pi/2, 0.2), scale=(0.9, 0.9, 1), major_segments=24, minor_segments=8)

    # gong hanging at character-left hip / slightly forward
    gong_center = Vector((0.64, -0.27, 0.89))
    gdir = Vector((0.24, -0.96, 0.14)).normalized()
    gq = gdir.to_track_quat('Z', 'Y')
    add_cylinder("L_Gong_Disc", gong_center, 0.275, 0.055, bronze, coll, rotation=gq.to_euler(), vertices=64, bevel=0.025)
    add_torus("L_Gong_Rim", gong_center + gdir*0.032, 0.27, 0.037, gold, coll, rotation=gq.to_euler(), major_segments=64, minor_segments=12)
    add_torus("L_Gong_Ring", gong_center + gdir*0.038, 0.165, 0.013, bronze_dark, coll, rotation=gq.to_euler(), major_segments=48, minor_segments=8)
    add_sphere("L_Gong_Boss", gong_center + gdir*0.055, (0.085, 0.085, 0.050), gold, coll, rotation=gq.to_euler(), seg=32, rings=16)
    for ang in (-0.95, 0.95):
        top = gong_center + gdir*0.02 + Vector((0.22*math.cos(ang+math.pi/2), 0.0, 0.20*math.sin(ang+math.pi/2)))
        pts = curve_points((0.40, -0.22, 0.88), (0.47, -0.20, 0.98), (0.55+ang*0.08, -0.16, 1.09), tuple(top), n=10)
        add_tube(f"L_Gong_Cord_{ang:+.1f}", pts, 0.022, red, coll, bevel=0.024)

    # little red lantern charm on other hip (new year cue)
    add_sphere("L_Lantern_Body", (-0.47, -0.36, 0.60), (0.105, 0.105, 0.135), red_hi, coll)
    add_cylinder("L_Lantern_CapTop", (-0.47, -0.36, 0.735), 0.070, 0.035, gold, coll, vertices=24)
    add_cylinder("L_Lantern_CapBot", (-0.47, -0.36, 0.465), 0.070, 0.035, gold, coll, vertices=24)
    add_tube("L_Lantern_String", [(-0.47,-0.36,0.75),(-0.47,-0.37,0.82),(-0.45,-0.37,0.88)], 0.018, gold, coll, bevel=0.012)
    for i in range(5):
        ang = (i-2)*0.18
        add_tube(f"L_Lantern_Tassel_{i}", [(-0.47+ang*0.2,-0.36,0.45),(-0.47+ang,-0.36+0.02*i,0.34)], 0.012, gold, coll, bevel=0.014)

    # tail behind character, visible in three-quarter turn
    tail_pts = curve_points((0.18, 0.31, 0.78), (0.52, 0.58, 0.68), (0.72, 0.63, 0.35), (0.65, 0.55, 0.17), n=18)
    add_tube("L_Tail", tail_pts, [0.075 - 0.003*i for i in range(18)], fur_dark, coll, bevel=0.08, bevel_resolution=5)
    add_sphere("L_Tail_Tuft_0", (0.63, 0.53, 0.13), (0.105, 0.11, 0.155), fur_dark, coll, rotation=(0.4, 0.1, 0.2))
    add_sphere("L_Tail_Tuft_1", (0.59, 0.51, 0.07), (0.085, 0.09, 0.14), fur, coll, rotation=(0.4, 0.1, 0.2))
    add_sphere("L_Tail_Tuft_2", (0.67, 0.56, 0.09), (0.085, 0.09, 0.13), fur, coll, rotation=(-0.1, 0.2, 0.2))

    # neck and head
    add_sphere("L_Neck_Fur", (0, 0.01, 1.68), (0.30, 0.27, 0.25), fur_dark, coll)
    add_sphere("L_Head", (0, -0.02, 1.93), (0.37, 0.31, 0.35), fur, coll)
    add_sphere("L_Head_Forehead", (0, -0.16, 2.09), (0.29, 0.17, 0.20), fur, coll)

    # ears
    for side, x in (("R", -1), ("L", 1)):
        add_sphere(f"L_{side}_Ear", (x*0.39, -0.02, 2.00 + (0.025 if x > 0 else -0.015)), (0.17, 0.085, 0.105), fur, coll, rotation=(0.0, x*0.42, x*-0.12), seg=28, rings=16)
        add_sphere(f"L_{side}_Ear_Inner", (x*0.425, -0.088, 2.00 + (0.025 if x > 0 else -0.015)), (0.105, 0.025, 0.06), muzzle, coll, rotation=(0.0, x*0.42, x*-0.12), seg=24, rings=12)
        add_sphere(f"L_{side}_Ear_Tuft", (x*0.43, -0.12, 1.96), (0.055, 0.05, 0.085), fur_dark, coll)

    # curved ox horns with thick bases and tapered tips
    for side, x in (("R", -1), ("L", 1)):
        pts = curve_points((x*0.24, 0.015, 2.14), (x*0.54, -0.03, 2.12), (x*0.66, -0.08, 2.32), (x*0.48, -0.10, 2.53), n=20)
        radii = [max(0.12, (1 - i/21)**0.72) for i in range(20)]
        add_tube(f"L_{side}_Horn", pts, radii, horn, coll, bevel=0.118, bevel_resolution=6)
        # dark base ring + tip speckle
        add_torus(f"L_{side}_Horn_Base", (x*0.27, 0.005, 2.14), 0.122, 0.030, horn_tip, coll, rotation=(0.10, x*1.08, 0), major_segments=28, minor_segments=10)
        add_sphere(f"L_{side}_Horn_Tip", (x*0.48, -0.10, 2.54), (0.038, 0.038, 0.052), horn_tip, coll, seg=16, rings=10)
        # two growth ridges give the horn a tangible aged material read
        for k, t in enumerate((0.28, 0.52)):
            p = Vector(pts[int(t*(len(pts)-1))])
            r = 0.118 * radii[int(t*(len(pts)-1))]
            add_torus(f"L_{side}_Horn_Ridge_{k}", p, r*0.90, r*0.14, horn_tip, coll,
                      rotation=(0.10, x*0.95, 0), major_segments=24, minor_segments=8)

    # forelock / hair curls
    for i, (x, y, z, sx, sy, sz) in enumerate([(-0.08, -0.27, 2.16, 0.11, 0.065, 0.10), (0.02, -0.29, 2.19, 0.105, 0.06, 0.105), (0.12, -0.27, 2.15, 0.095, 0.06, 0.09)]):
        add_sphere(f"L_Forelock_{i}", (x, y, z), (sx, sy, sz), fur_dark, coll, rotation=(0.2, 0.3*(i-1), 0.2))

    # eyes: half-lidded, warm brown irises
    for side, x in (("R", -1), ("L", 1)):
        add_sphere(f"L_{side}_Eye_White", (x*0.145, -0.285, 1.985), (0.102, 0.052, 0.082), eye_white, coll, seg=32, rings=20)
        add_sphere(f"L_{side}_Iris", (x*0.145, -0.332, 1.982), (0.055, 0.021, 0.057), iris, coll, seg=28, rings=16)
        add_sphere(f"L_{side}_Pupil", (x*0.145, -0.350, 1.982), (0.031, 0.011, 0.035), pupil, coll, seg=24, rings=14)
        add_sphere(f"L_{side}_Catch", (x*0.145 - 0.018, -0.360, 2.008), (0.013, 0.007, 0.013), catch, coll, seg=16, rings=10)
        # heavy upper brow/lid
        add_sphere(f"L_{side}_Brow", (x*0.155, -0.318, 2.067 + (0.015 if x > 0 else -0.012)), (0.145, 0.060, 0.036), fur_dark, coll, rotation=(0.05, x*0.22, x*0.10), seg=28, rings=14)
        add_sphere(f"L_{side}_Upper_Lid", (x*0.145, -0.333, 2.035), (0.111, 0.034, 0.042), fur, coll, rotation=(0.0, x*0.10, 0), seg=28, rings=14)

    # broad muzzle, nose, nostrils, wry mouth, chin
    add_sphere("L_Muzzle_Bridge", (0, -0.255, 1.86), (0.205, 0.175, 0.19), fur, coll)
    add_sphere("L_Muzzle", (0, -0.335, 1.77), (0.265, 0.205, 0.14), muzzle, coll)
    add_sphere("L_Muzzle_L", (0.13, -0.34, 1.74), (0.18, 0.17, 0.12), muzzle_hi, coll)
    add_sphere("L_Muzzle_R", (-0.13, -0.34, 1.74), (0.18, 0.17, 0.12), muzzle_hi, coll)
    add_sphere("L_Chin", (0, -0.31, 1.65), (0.19, 0.155, 0.11), muzzle, coll)
    add_sphere("L_Nose", (0, -0.515, 1.825), (0.135, 0.060, 0.078), nose, coll)
    add_sphere("L_Nostril_R", (-0.05, -0.563, 1.835), (0.031, 0.012, 0.024), pupil, coll, rotation=(0.0, 0, 0.22), seg=18, rings=10)
    add_sphere("L_Nostril_L", (0.05, -0.563, 1.835), (0.031, 0.012, 0.024), pupil, coll, rotation=(0.0, 0, -0.22), seg=18, rings=10)
    # crooked slow smile
    pts = curve_points((-0.18, -0.50, 1.735), (-0.10, -0.552, 1.705), (0.06, -0.555, 1.70), (0.17, -0.50, 1.748), n=18)
    add_tube("L_Mouth", pts, 0.017, fur_dark, coll, bevel=0.022, bevel_resolution=4)
    # one slightly protruding front tooth for goofy charm
    add_sphere("L_Tooth", (0.055, -0.538, 1.69), (0.036, 0.024, 0.048), tooth, coll, rotation=(0.1, 0, -0.08), seg=20, rings=12)
    add_sphere("L_Lower_Lip", (0, -0.445, 1.64), (0.14, 0.07, 0.05), muzzle_hi, coll)

    # cheek fur tufts (asymmetrical, one side windswept)
    for side, x in (("R", -1), ("L", 1)):
        for j, (dy, dz, sz) in enumerate([(-0.10, 0.06, 0.13), (-0.015, -0.015, 0.145), (0.085, -0.09, 0.115)]):
            add_sphere(f"L_{side}_CheekTuft_{j}", (x*(0.345 + 0.02*j), -0.10 + dy, 1.82 + dz), (0.095, 0.07, sz), fur_dark if j == 1 else fur, coll, rotation=(0.1, x*0.3, x*0.25), seg=22, rings=12)

    # small leather patch and stitching on shoulder for texture
    add_sphere("L_Shoulder_Patch", (-0.53, -0.265, 1.42), (0.16, 0.035, 0.16), leather, coll, rotation=(0.25, 0.15, 0.2))
    for i in range(6):
        a = i*math.pi/3
        add_sphere(f"L_Patch_Stitch_{i}", (-0.53+0.14*math.cos(a), -0.298, 1.42+0.14*math.sin(a)), (0.016, 0.012, 0.016), wool, coll, seg=12, rings=8)

    # studio + save/render/export
    add_studio(target_z=1.32, cam_loc=(3.75, -7.6, 2.48), lens=61)
    configure_render(os.path.join(ROOT, "previews", "laodun_turnaround.png"), PREVIEW_RES, int(PREVIEW_RES*1.25), transparent=True)
    render_png(os.path.join(ROOT, "previews", "laodun_transparent.png"))
    export_character(coll, os.path.join(ROOT, "laodun", "laodun.blend"), os.path.join(ROOT, "laodun", "laodun.glb"))
    return coll



# --- Huniu (Tiger) ------------------------------------------------------------

def build_huniu():
    reset_scene()
    coll = add_character_coll("huniu")

    fur = make_material("H_Fur_Orange", "#D88A2B", roughness=0.86)
    fur_light = make_material("H_Fur_Highlight", "#F0A83C", roughness=0.86)
    fur_dark = make_material("H_Fur_Stripe", "#281710", roughness=0.92)
    cream = make_material("H_Cream", "#F3DFC0", roughness=0.85)
    inner_ear = make_material("H_Inner_Ear", "#E8A789", roughness=0.86)
    nose = make_material("H_Nose", "#5A261D", roughness=0.34)
    eye_white = make_material("H_Eye_White", "#F6EEDD", roughness=0.20)
    iris = make_material("H_Iris", "#8D5A17", roughness=0.22)
    pupil = make_material("H_Pupil", "#0D0906", roughness=0.15)
    catch = make_material("H_Catchlight", "#FFFFFF", roughness=0.04, emission=0.25)
    black_cloth = make_material("H_Black_Cloth", "#161412", roughness=0.88)
    black_seam = make_material("H_Black_Seam", "#30302D", roughness=0.86)
    red_cloth = make_material("H_Red_Cloth", "#8C1D1A", roughness=0.82)
    red_hi = make_material("H_Red_Highlight", "#B32620", roughness=0.70)
    tiger_cloth = make_material("H_Apron_Tiger", "#D88A2B", roughness=0.88)
    gold = make_material("H_Gold", "#F2B23E", roughness=0.24, metallic=0.88)
    gold_dark = make_material("H_Gold_Dark", "#A96B22", roughness=0.32, metallic=0.72)
    leather = make_material("H_Leather", "#30201A", roughness=0.62)
    sole = make_material("H_Sole", "#100E0D", roughness=0.90)
    pants = make_material("H_Pants", "#171716", roughness=0.88)
    wood = make_material("H_Wood", "#7A4825", roughness=0.62)
    wood_dark = make_material("H_Wood_Dark", "#422515", roughness=0.70)
    ceramic = make_material("H_Ceramic", "#EBD9B5", roughness=0.22)
    ceramic_blue = make_material("H_Ceramic_Blue", "#34546A", roughness=0.28)
    bead_red = make_material("H_Bead_Red", "#C32A21", roughness=0.30)
    hair_dark = make_material("H_Hair", "#211411", roughness=0.72)

    add_fabric_grain(fur, scale=20.0, strength=0.16)
    add_fabric_grain(fur_light, scale=22.0, strength=0.16)
    add_fabric_grain(black_cloth, scale=15.0, strength=0.16)
    add_fabric_grain(red_cloth, scale=14.0, strength=0.15)
    add_fabric_grain(tiger_cloth, scale=16.0, strength=0.14)

    # long slender legs + tall boots
    for side, x in (("R", -0.22), ("L", 0.22)):
        add_between(f"H_{side}_Leg", (x, 0.02, 0.42), (x, 0.02, 0.84), 0.145, 0.155, pants, coll)
        add_sphere(f"H_{side}_Thigh", (x, 0.01, 0.74), (0.19, 0.20, 0.25), pants, coll)
        add_sphere(f"H_{side}_Boot", (x, -0.10, 0.16), (0.195, 0.31, 0.17), leather, coll)
        add_sphere(f"H_{side}_Boot_Toe", (x, -0.33, 0.145), (0.175, 0.20, 0.125), leather, coll)
        add_bevel_cube(f"H_{side}_Sole", (x, -0.13, 0.050), (0.37, 0.67, 0.075), sole, coll, bevel=0.055)
        add_torus(f"H_{side}_BootCuff", (x, 0.005, 0.35), 0.155, 0.050, gold_dark, coll, scale=(1, 1.06, 1))
        add_sphere(f"H_{side}_Boot_Embroidery", (x, -0.355, 0.22), (0.085, 0.03, 0.09), red_hi, coll)

    # torso: confident, broad-shouldered hourglass shape
    make_loft("H_Torso_Tunic", [
        (0.58, 0.43, 0.30, 0.03),
        (0.67, 0.52, 0.36, 0.02),
        (0.82, 0.46, 0.34, 0.00),
        (0.98, 0.43, 0.32, 0.00),
        (1.16, 0.53, 0.37, -0.01),
        (1.37, 0.62, 0.40, -0.01),
        (1.53, 0.56, 0.36, 0.00),
        (1.66, 0.35, 0.27, 0.01),
        (1.74, 0.22, 0.21, 0.01),
    ], black_cloth, coll, subsurf=1)
    # red crossover vest panels that read clearly from three-quarter view
    for side, sx in (("R", -1), ("L", 1)):
        pts = curve_points((sx*0.40, -0.29, 1.53), (sx*0.35, -0.38, 1.37), (sx*0.22, -0.405, 1.10), (sx*0.10, -0.36, 0.86), n=14)
        add_tube(f"H_Vest_Panel_{side}", pts, [0.075,0.08,0.078,0.083,0.088,0.085,0.09,0.09,0.086,0.084,0.080,0.074,0.070,0.06], red_cloth, coll, bevel=0.08, bevel_resolution=5)
    add_torus("H_Collar", (0, 0.01, 1.68), 0.27, 0.060, red_hi, coll, scale=(1, 0.78, 1), major_segments=48)
    add_torus("H_Collar_Gold", (0, -0.005, 1.65), 0.29, 0.022, gold, coll, scale=(1, 0.77, 1), major_segments=48)

    # gold frog closures
    for z, yy in ((0.96, -0.448), (1.13, -0.468), (1.30, -0.458), (1.47, -0.405)):
        add_torus(f"H_Frog_{z:.2f}", (0, yy, z), 0.060, 0.015, gold, coll, rotation=(math.pi/2, 0, 0), major_segments=24, minor_segments=8, scale=(1.35, 1, 0.75))
        add_sphere(f"H_Frog_Knot_{z:.2f}", (0, yy-0.012, z), (0.028, 0.018, 0.028), gold_dark, coll)

    # tiger-stripe apron with gold piping
    apron_v = [(-0.34, -0.365, 1.35), (0.34, -0.365, 1.35), (0.47, -0.35, 0.67),
               (0.30, -0.36, 0.50), (0.0, -0.37, 0.455), (-0.30, -0.36, 0.50), (-0.47, -0.35, 0.67)]
    mesh = bpy.data.meshes.new("H_Apron_mesh"); mesh.from_pydata(apron_v, [], [tuple(range(len(apron_v)))])
    mesh.materials.append(tiger_cloth)
    apron = bpy.data.objects.new("H_Tiger_Apron", mesh); coll.objects.link(apron)
    sol = apron.modifiers.new("Cloth thickness", 'SOLIDIFY'); sol.thickness = 0.025
    bev = apron.modifiers.new("Soft apron edge", 'BEVEL'); bev.width = 0.025; bev.segments = 3
    smooth(apron)
    # gold apron border
    border = [tuple(Vector(v)+Vector((0, -0.026, 0))) for v in apron_v]
    add_tube("H_Apron_Piping", border, 0.018, gold, coll, bevel=0.022, cyclic=True, bevel_resolution=4)
    # diagonal tiger stripes on apron
    stripe_specs = [(-0.34, 1.21, 0.44), (0.34, 1.08, -0.44), (-0.36, 0.89, 0.52), (0.37, 0.78, -0.52), (-0.22, 0.60, 0.68), (0.24, 0.55, -0.68)]
    for i, (x, z, ang) in enumerate(stripe_specs):
        add_sphere(f"H_Apron_Stripe_{i}", (x, -0.385, z), (0.115, 0.022, 0.036), fur_dark, coll,
                   rotation=(0, ang, 0), seg=24, rings=12)
    # apron waist tie around body
    add_torus("H_Apron_Waist_Tie", (0, 0.005, 1.25), 0.565, 0.045, gold_dark, coll, scale=(1, 0.68, 1), major_segments=56)
    add_sphere("H_Apron_Waist_Bow", (-0.47, -0.34, 1.25), (0.11, 0.085, 0.095), red_hi, coll)
    for i, sx in enumerate((-1, 1)):
        add_torus(f"H_Apron_Bow_Loop_{i}", (-0.47+sx*0.11, -0.37, 1.28), 0.075, 0.032, red_hi, coll, rotation=(0.2, sx*0.25, 0.4*sx), scale=(1.2, 1, 0.8))

    # arms: viewer-left arm (character right) holds wine pot; viewer-right hand on hip
    # character right / image left
    add_sphere("H_R_Shoulder", (-0.55, -0.01, 1.46), (0.23, 0.24, 0.23), black_cloth, coll)
    add_between("H_R_UpperArm", (-0.56, 0.00, 1.43), (-0.75, -0.10, 1.10), 0.185, 0.195, black_cloth, coll)
    add_sphere("H_R_Elbow", (-0.75, -0.10, 1.10), (0.18, 0.18, 0.18), black_cloth, coll)
    add_between("H_R_Forearm", (-0.75, -0.10, 1.10), (-0.52, -0.43, 0.96), 0.165, 0.160, red_cloth, coll)
    add_torus("H_R_Cuff", (-0.60, -0.33, 1.015), 0.145, 0.042, gold, coll)
    add_sphere("H_R_Hand", (-0.46, -0.48, 0.965), (0.13, 0.13, 0.13), fur, coll)
    for i, z in enumerate((1.005, 0.97, 0.935, 0.90)):
        add_between(f"H_R_Finger_{i}", (-0.50, -0.50, z), (-0.39, -0.56, z-0.035), 0.035, 0.034, fur, coll, seg=16, rings=10)
    add_between("H_R_Thumb", (-0.46, -0.47, 0.99), (-0.38, -0.52, 1.04), 0.040, 0.038, fur, coll, seg=16, rings=10)

    # character left / image right hand on hip
    add_sphere("H_L_Shoulder", (0.55, -0.01, 1.46), (0.23, 0.24, 0.23), black_cloth, coll)
    add_between("H_L_UpperArm", (0.56, 0.00, 1.43), (0.80, -0.02, 1.10), 0.19, 0.20, black_cloth, coll)
    add_sphere("H_L_Elbow", (0.80, -0.02, 1.10), (0.18, 0.18, 0.18), black_cloth, coll)
    add_between("H_L_Forearm", (0.80, -0.02, 1.10), (0.58, -0.31, 0.92), 0.165, 0.16, red_cloth, coll)
    add_torus("H_L_Cuff", (0.67, -0.205, 0.99), 0.145, 0.042, gold, coll)
    add_sphere("H_L_Hand", (0.53, -0.36, 0.91), (0.13, 0.13, 0.13), fur, coll)
    for i, z in enumerate((0.95, 0.91, 0.87, 0.83)):
        add_between(f"H_L_Finger_{i}", (0.54, -0.39, z), (0.45, -0.415, z-0.03), 0.034, 0.033, fur, coll, seg=16, rings=10)
    # gold bangles
    for i, xoff in enumerate((0.0, 0.09)):
        add_torus(f"H_R_Bangle_{i}", (-0.61 + xoff*0.4, -0.30 + xoff*0.25, 1.00 - xoff*0.09), 0.15, 0.022, gold, coll, rotation=(0.25, 0.35, -0.45))
        add_torus(f"H_L_Bangle_{i}", (0.67 - xoff*0.3, -0.205 - xoff*0.18, 0.99 - xoff*0.06), 0.145, 0.022, gold, coll, rotation=(0.2, -0.35, 0.45))

    # wine pot / prosperity pot in right hand
    pot = Vector((-0.42, -0.55, 0.93))
    add_sphere("H_WinePot_Body", pot, (0.19, 0.17, 0.185), ceramic, coll)
    add_cylinder("H_WinePot_Neck", pot+Vector((0,-0.005,0.19)), 0.080, 0.14, ceramic, coll, vertices=40, bevel=0.015)
    add_torus("H_WinePot_Lip", pot+Vector((0,-0.005,0.27)), 0.095, 0.032, gold, coll, major_segments=40)
    add_sphere("H_WinePot_Base", pot+Vector((0,0,-0.16)), (0.145, 0.135, 0.05), gold_dark, coll)
    add_sphere("H_WinePot_Lid", pot+Vector((0,-0.005,0.295)), (0.092, 0.092, 0.045), red_hi, coll)
    add_sphere("H_WinePot_Finial", pot+Vector((0,-0.005,0.35)), (0.035, 0.035, 0.042), gold, coll)
    # spout (visible to the right)
    add_tube("H_WinePot_Spout", curve_points(tuple(pot+Vector((0.12,-0.02,0.06))), tuple(pot+Vector((0.22,-0.03,0.08))), tuple(pot+Vector((0.27,-0.04,0.18))), tuple(pot+Vector((0.29,-0.04,0.24))), n=12), 0.04, ceramic, coll, bevel=0.045, bevel_resolution=4)
    add_torus("H_WinePot_Spout_Gold", pot+Vector((0.285,-0.04,0.235)), 0.046, 0.015, gold, coll, rotation=(0.45, 0.0, 0.2), major_segments=24, minor_segments=8)
    # handle toward image left
    hp = curve_points(tuple(pot+Vector((-0.13,0.0,0.10))), tuple(pot+Vector((-0.30,0.0,0.17))), tuple(pot+Vector((-0.32,0.0,-0.04))), tuple(pot+Vector((-0.14,0.0,-0.13))), n=16)
    add_tube("H_WinePot_Handle", hp, 0.032, red_hi, coll, bevel=0.04, bevel_resolution=4)
    add_torus("H_WinePot_BellyBand", pot+Vector((0, -0.005, 0.02)), 0.188, 0.024, gold, coll, scale=(1, 0.90, 1), major_segments=48)
    # painted motifs on pot
    for j, ang in enumerate((-0.85, 0.0, 0.85)):
        add_sphere(f"H_WinePot_Motif_{j}", pot+Vector((0.175*math.sin(ang), -0.155, 0.02+0.06*math.cos(ang*2))), (0.055, 0.018, 0.072), ceramic_blue, coll, rotation=(0,0,-ang*0.4), seg=20, rings=12)

    # abacus hanging at far hip (image right)
    abacus_center = Vector((0.60, -0.20, 0.67))
    ab_rot = Euler((0.0, -0.35, 0.22))
    add_bevel_cube("H_Abacus_Frame", abacus_center, (0.39, 0.065, 0.48), wood_dark, coll, rotation=tuple(ab_rot), bevel=0.035)
    # inner recess fill
    add_bevel_cube("H_Abacus_Inner", abacus_center+Vector((0, -0.036, 0)), (0.31, 0.018, 0.40), leather, coll, rotation=tuple(ab_rot), bevel=0.012)
    add_cylinder("H_Abacus_Divider", abacus_center+Vector((0, -0.050, 0.08)), 0.013, 0.34, gold_dark, coll, rotation=(0, math.pi/2, 0), vertices=16)
    for r in range(4):
        z = -0.13 + r*0.095
        add_cylinder(f"H_Abacus_Rail_{r}", abacus_center+Vector((0, -0.054, z)), 0.009, 0.32, gold_dark, coll, rotation=(0, math.pi/2, 0), vertices=12)
        for c in range(5):
            x = -0.13 + c*0.065 + (0.015 if c in (0,4) else 0)
            mat = bead_red if (c+r) % 2 == 0 else gold
            add_sphere(f"H_Abacus_Bead_{r}_{c}", abacus_center+Vector((x, -0.07, z)), (0.023, 0.018, 0.033), mat, coll, seg=16, rings=10)
    add_tube("H_Abacus_Strap_L", [(0.36,-0.35,1.30),(0.48,-0.30,1.08),(0.60,-0.22,0.88)], 0.022, red_cloth, coll, bevel=0.024)
    add_tube("H_Abacus_Strap_R", [(0.48,-0.35,1.28),(0.58,-0.31,1.04),(0.64,-0.22,0.88)], 0.022, red_cloth, coll, bevel=0.024)

    # tail curling behind with crisp tiger rings
    tail_pts = curve_points((0.10, 0.30, 0.82), (0.55, 0.68, 0.82), (0.98, 0.62, 0.48), (0.87, 0.40, 0.15), n=24)
    tail_r = [0.075 - 0.0018*i for i in range(24)]
    add_tube("H_Tail", tail_pts, tail_r, fur, coll, bevel=0.08, bevel_resolution=5)
    for i, idx in enumerate((4, 8, 12, 16, 20)):
        p = Vector(tail_pts[idx]); d = Vector(tail_pts[min(idx+1,23)]) - Vector(tail_pts[max(idx-1,0)])
        q = d.to_track_quat('Z', 'Y')
        add_torus(f"H_Tail_Ring_{i}", p, 0.072 - i*0.006, 0.024, fur_dark, coll, rotation=q.to_euler(), major_segments=28, minor_segments=10, scale=(1,1,0.80))
    add_sphere("H_Tail_Tip", (0.87, 0.40, 0.15), (0.055, 0.06, 0.115), fur_dark, coll, rotation=(0.35, 0.2, 0.0))

    # neck + tiger head
    add_sphere("H_Neck", (0, 0.01, 1.75), (0.27, 0.25, 0.24), fur, coll)
    add_sphere("H_Head", (0, -0.02, 2.00), (0.39, 0.32, 0.36), fur, coll)
    add_sphere("H_Cheek_L", (0.23, -0.18, 1.92), (0.21, 0.19, 0.20), fur_light, coll)
    add_sphere("H_Cheek_R", (-0.23, -0.18, 1.92), (0.21, 0.19, 0.20), fur_light, coll)

    # ears
    for side, x in (("R", -1), ("L", 1)):
        add_sphere(f"H_{side}_Ear", (x*0.36, 0.02, 2.28), (0.175, 0.10, 0.175), fur, coll, rotation=(0.0, x*0.18, x*0.05), seg=28, rings=18)
        add_sphere(f"H_{side}_Ear_Inner", (x*0.375, -0.062, 2.29), (0.108, 0.035, 0.11), inner_ear, coll, rotation=(0.0, x*0.18, x*0.05))
        add_sphere(f"H_{side}_Ear_GoldRing", (x*0.43, -0.015, 2.13), (0.068, 0.033, 0.082), gold, coll, rotation=(0.0, x*0.15, 0.0), seg=24, rings=14)
        add_sphere(f"H_{side}_Ear_GoldRingInner", (x*0.43, -0.044, 2.13), (0.038, 0.018, 0.050), inner_ear, coll, seg=20, rings=12)

    # head fur stripes: forehead + temples + cheeks
    stripe_geo = [
        ("Forehead_C", (0.0, -0.295, 2.265), (0.17, 0.032, 0.055), 0.0),
        ("Forehead_R1", (-0.13, -0.285, 2.24), (0.15, 0.032, 0.050), 0.34),
        ("Forehead_L1", (0.13, -0.285, 2.24), (0.15, 0.032, 0.050), -0.34),
        ("Forehead_R2", (-0.25, -0.245, 2.20), (0.14, 0.030, 0.045), 0.55),
        ("Forehead_L2", (0.25, -0.245, 2.20), (0.14, 0.030, 0.045), -0.55),
    ]
    for nm, loc, sc, rz in stripe_geo:
        add_sphere("H_Stripe_"+nm, loc, sc, fur_dark, coll, rotation=(0.10, rz, 0.0), seg=24, rings=12)
    for side, x in (("R", -1), ("L", 1)):
        for j, (dy, dz, rot) in enumerate([(-0.02, 0.05, 0.35), (0.10, -0.02, -0.28), (0.03, -0.13, 0.22)]):
            add_sphere(f"H_{side}_Cheek_Stripe_{j}", (x*(0.355 - j*0.025), -0.23 + dy*0.4, 1.99 + dz), (0.095, 0.032, 0.030), fur_dark, coll, rotation=(0.0, x*rot, x*0.55), seg=22, rings=10)

    # eyes: confident half-lidded amber glare with lashes
    for side, x in (("R", -1), ("L", 1)):
        add_sphere(f"H_{side}_EyeWhite", (x*0.15, -0.298, 2.015), (0.108, 0.052, 0.082), eye_white, coll)
        add_sphere(f"H_{side}_Iris", (x*0.145, -0.344, 2.012), (0.056, 0.022, 0.061), iris, coll)
        add_sphere(f"H_{side}_Pupil", (x*0.145, -0.362, 2.012), (0.030, 0.012, 0.038), pupil, coll)
        add_sphere(f"H_{side}_Catch", (x*0.145-0.018, -0.373, 2.04), (0.013, 0.007, 0.013), catch, coll, seg=14, rings=8)
        # winged eyeliner + lashes
        add_sphere(f"H_{side}_Liner", (x*0.16, -0.337, 2.07), (0.132, 0.028, 0.018), pupil, coll, rotation=(0.0, 0.0, x*0.10), seg=24, rings=10)
        for k, (dx, dz, rz) in enumerate(((0.12, 0.04, 0.25), (0.16, 0.025, 0.42), (0.17, -0.005, 0.58))):
            add_sphere(f"H_{side}_Lash_{k}", (x*(0.18+dx-0.08), -0.30, 2.085+dz), (0.055, 0.014, 0.012), pupil, coll, rotation=(0.12, x*0.1, x*rz), seg=16, rings=8)
        # arched brow
        add_sphere(f"H_{side}_Brow", (x*0.155, -0.305, 2.13 + (0.012 if x>0 else 0)), (0.16, 0.038, 0.032), hair_dark, coll, rotation=(0.0, x*0.20, x*0.16), seg=24, rings=12)

    # cream muzzle, feline nose, smug smile + red lips
    add_sphere("H_Muzzle_C", (0, -0.33, 1.83), (0.235, 0.155, 0.125), cream, coll)
    add_sphere("H_Muzzle_L", (0.12, -0.335, 1.825), (0.16, 0.145, 0.115), cream, coll)
    add_sphere("H_Muzzle_R", (-0.12, -0.335, 1.825), (0.16, 0.145, 0.115), cream, coll)
    add_sphere("H_Chin", (0, -0.305, 1.73), (0.17, 0.135, 0.10), cream, coll)
    # pink/terracotta cat nose, upside-down heart silhouette
    add_sphere("H_Nose_Bridge", (0, -0.47, 1.885), (0.10, 0.055, 0.075), fur_light, coll)
    add_sphere("H_Nose", (0, -0.515, 1.855), (0.105, 0.047, 0.060), nose, coll)
    add_sphere("H_Nose_Lobe", (0, -0.530, 1.825), (0.060, 0.030, 0.050), nose, coll)
    for x in (-0.04, 0.04):
        add_sphere(f"H_Nostril_{x:+.2f}", (x, -0.556, 1.858), (0.020, 0.008, 0.017), pupil, coll, seg=16, rings=8)
    # philtrum and confident smirk
    add_tube("H_Philtrum", [(0,-0.548,1.81),(-0.01,-0.55,1.77),(0,-0.54,1.75)], 0.010, nose, coll, bevel=0.012)
    add_tube("H_Mouth_L", curve_points((-0.18,-0.485,1.77),(-0.11,-0.535,1.735),(-0.03,-0.545,1.76),(0,-0.538,1.79), n=12), 0.020, nose, coll, bevel=0.025, bevel_resolution=4)
    add_tube("H_Mouth_R", curve_points((0.02,-0.535,1.79),(0.06,-0.54,1.76),(0.12,-0.515,1.755),(0.17,-0.47,1.795), n=12), 0.024, red_hi, coll, bevel=0.030, bevel_resolution=4)
    add_sphere("H_Lower_Lip", (0.015,-0.49,1.715), (0.105, 0.052, 0.045), red_cloth, coll)
    # whisker dots
    for side, x in (("R", -1), ("L", 1)):
        for j in range(3):
            add_sphere(f"H_{side}_WhiskerDot_{j}", (x*(0.17-j*0.035), -0.495, 1.82-j*0.032), (0.013, 0.007, 0.013), nose, coll, seg=12, rings=8)
        for j, (ang, dz) in enumerate(((0.12, 0.035), (0.0, -0.015), (-0.12, -0.06))):
            add_tube(f"H_{side}_Whisker_{j}", curve_points((x*0.22,-0.50,1.82+dz), (x*0.34,-0.50,1.84+dz+ang), (x*0.46,-0.445,1.86+dz+ang*2), (x*0.56,-0.38,1.88+dz+ang*2.5), n=12), 0.008, cream, coll, bevel=0.011, bevel_resolution=3)

    # hair: sleek bun, gold hairpin, red flower behind ear
    add_sphere("H_Hair_Cap", (0, 0.08, 2.22), (0.37, 0.30, 0.26), hair_dark, coll)
    add_sphere("H_Hair_Bun", (0.06, 0.16, 2.52), (0.22, 0.20, 0.22), hair_dark, coll)
    add_torus("H_Hair_Bun_Ring", (0.06, 0.09, 2.48), 0.20, 0.035, red_hi, coll, rotation=(math.pi/2, 0.0, 0.0), scale=(1,1,0.68), major_segments=40)
    add_between("H_Hairpin", (-0.34, 0.11, 2.46), (0.44, 0.17, 2.61), 0.018, 0.018, gold, coll, seg=18, rings=10)
    add_sphere("H_Hairpin_End", (0.46, 0.17, 2.615), (0.040, 0.040, 0.040), gold, coll)
    # hammered gold flower on image-left temple
    flower_c = Vector((-0.39, -0.13, 2.27))
    add_sphere("H_Flower_Center", flower_c, (0.050, 0.025, 0.050), gold_dark, coll)
    for k in range(5):
        a = 2*math.pi*k/5
        add_sphere(f"H_Flower_Petal_{k}", flower_c+Vector((0.072*math.cos(a), 0.0, 0.072*math.sin(a))), (0.060, 0.022, 0.037), red_hi, coll, rotation=(0.0, -a, 0.0), seg=20, rings=10)

    # studio render + save/export
    add_studio(target_z=1.37, cam_loc=(3.75, -7.7, 2.50), lens=60)
    configure_render(os.path.join(ROOT, "previews", "huniu_transparent.png"), PREVIEW_RES, int(PREVIEW_RES*1.25), transparent=True)
    render_png(os.path.join(ROOT, "previews", "huniu_transparent.png"))
    export_character(coll, os.path.join(ROOT, "huniu", "huniu.blend"), os.path.join(ROOT, "huniu", "huniu.glb"))
    return coll


# --- Houqi (Monkey) -----------------------------------------------------------

def build_houqi():
    reset_scene()
    coll = add_character_coll("houqi")

    fur = make_material("Q_Fur_Brown", "#754729", roughness=0.88)
    fur_light = make_material("Q_Fur_Warm", "#A56A35", roughness=0.86)
    fur_dark = make_material("Q_Fur_Dark", "#3D2418", roughness=0.92)
    face = make_material("Q_Face_Tan", "#D9A36B", roughness=0.84)
    face_hi = make_material("Q_Face_Light", "#F0C99A", roughness=0.82)
    nose = make_material("Q_Nose", "#5A3020", roughness=0.40)
    lip = make_material("Q_Lip", "#B85C46", roughness=0.46)
    eye_white = make_material("Q_Eye_White", "#F7EFD9", roughness=0.20)
    iris = make_material("Q_Iris", "#784217", roughness=0.20)
    pupil = make_material("Q_Pupil", "#0A0705", roughness=0.14)
    catch = make_material("Q_Catchlight", "#FFFFFF", roughness=0.04, emission=0.25)
    jacket = make_material("Q_Jacket_Indigo", "#263D62", roughness=0.85)
    jacket_hi = make_material("Q_Jacket_Seam", "#365986", roughness=0.82)
    cream_cloth = make_material("Q_Cream_Cloth", "#F3E3C3", roughness=0.86)
    red_cloth = make_material("Q_Red_Cloth", "#C52A25", roughness=0.74)
    red_dark = make_material("Q_Red_Dark", "#7F1B19", roughness=0.78)
    gold = make_material("Q_Gold", "#E2A63B", roughness=0.26, metallic=0.82)
    gold_dark = make_material("Q_Gold_Dark", "#9B6523", roughness=0.36, metallic=0.65)
    wood = make_material("Q_Wood", "#8A5A2B", roughness=0.60)
    wood_dark = make_material("Q_Wood_Dark", "#4D2C18", roughness=0.68)
    ceramic = make_material("Q_Ceramic", "#EEE2C9", roughness=0.22)
    ceramic_blue = make_material("Q_Ceramic_Blue", "#274966", roughness=0.27)
    cap_cloth = make_material("Q_Cap_Navy", "#111B2D", roughness=0.88)
    cap_red = make_material("Q_Cap_Red", "#9D1F1D", roughness=0.78)
    sole = make_material("Q_Sole", "#100E0D", roughness=0.90)
    tooth = make_material("Q_Tooth", "#F2E6CB", roughness=0.36)

    add_fabric_grain(fur, scale=22.0, strength=0.17)
    add_fabric_grain(fur_light, scale=24.0, strength=0.17)
    add_fabric_grain(jacket, scale=15.0, strength=0.15)
    add_fabric_grain(cream_cloth, scale=16.0, strength=0.16)
    add_fabric_grain(red_cloth, scale=17.0, strength=0.14)

    # slim legs in cream trousers, curled cloud-toe shoes
    for side, x in (("R", -1), ("L", 1)):
        xp = x*0.24
        add_sphere(f"Q_{side}_Calf", (xp, 0.04, 0.35), (0.135, 0.145, 0.24), fur_dark, coll)
        add_sphere(f"Q_{side}_Trouser", (xp, 0.0, 0.63), (0.19, 0.19, 0.25), cream_cloth, coll)
        add_torus(f"Q_{side}_Trouser_Tie", (xp, 0.03, 0.48), 0.145, 0.035, red_cloth, coll, scale=(1,1.05,1))
        add_sphere(f"Q_{side}_Shoe", (xp, -0.12, 0.14), (0.18, 0.28, 0.135), jacket, coll)
        add_sphere(f"Q_{side}_Shoe_Toe", (xp - x*0.08, -0.33, 0.16), (0.155, 0.18, 0.105), jacket, coll)
        # curled cloud toe tip
        add_torus(f"Q_{side}_Shoe_Curl", (xp - x*0.21, -0.37, 0.19), 0.068, 0.035, jacket_hi, coll, rotation=(math.pi/2, 0.2, 0.0), major_segments=28, minor_segments=10)
        add_bevel_cube(f"Q_{side}_Sole", (xp, -0.14, 0.045), (0.35, 0.61, 0.07), sole, coll, bevel=0.05)
        add_torus(f"Q_{side}_Ankle_Band", (xp, -0.02, 0.24), 0.135, 0.030, red_cloth, coll, scale=(1,1.1,1))

    # compact torso: short indigo vest with cream sleeves
    make_loft("Q_Torso_Vest", [
        (0.62, 0.38, 0.27, 0.03),
        (0.71, 0.44, 0.31, 0.02),
        (0.84, 0.40, 0.29, 0.00),
        (1.02, 0.41, 0.29, 0.00),
        (1.20, 0.45, 0.31, -0.01),
        (1.36, 0.40, 0.27, 0.00),
        (1.47, 0.29, 0.23, 0.01),
        (1.56, 0.20, 0.19, 0.01),
    ], jacket, coll, subsurf=1)
    # cream under-shirt collar and cuffs
    add_torus("Q_Collar", (0, 0.01, 1.50), 0.255, 0.065, cream_cloth, coll, scale=(1, 0.80, 1), major_segments=48)
    add_torus("Q_Collar_Red", (0, -0.02, 1.46), 0.245, 0.032, red_cloth, coll, scale=(1, 0.80, 1), major_segments=48)
    # vest front piping and buttons
    add_sphere("Q_Vest_Placket", (0, -0.301, 1.06), (0.045, 0.032, 0.36), jacket_hi, coll)
    for z, yy in ((0.76,-0.315),(0.95,-0.312),(1.14,-0.328),(1.33,-0.292)):
        add_sphere(f"Q_Vest_Button_{z:.2f}", (0, yy, z), (0.033, 0.024, 0.033), gold, coll)
        add_sphere(f"Q_Vest_ButtonDot_{z:.2f}", (0, yy-0.024, z), (0.013, 0.009, 0.013), gold_dark, coll, seg=12, rings=8)
    for x in (-0.31, 0.31):
        pts = curve_points((x,-0.245,0.73),(x*0.94,-0.312,0.98),(x*1.0,-0.32,1.20),(x*0.80,-0.275,1.41), n=12)
        add_tube(f"Q_Vest_Trim_{x:+.2f}", pts, 0.020, gold, coll, bevel=0.024)

    # red sash with big knot and hanging tassels
    add_torus("Q_Sash", (0, 0.01, 0.79), 0.435, 0.070, red_cloth, coll, scale=(1,0.72,1), major_segments=56)
    add_torus("Q_Sash_Upper", (0, 0.01, 0.87), 0.415, 0.022, red_dark, coll, scale=(1,0.72,1), major_segments=56)
    add_sphere("Q_Sash_Knot", (-0.34, -0.31, 0.83), (0.10, 0.08, 0.095), red_cloth, coll)
    for i, sx in enumerate((-1, 1)):
        add_torus(f"Q_Sash_Loop_{i}", (-0.34+sx*0.09,-0.35,0.88), 0.068, 0.030, red_cloth, coll, rotation=(0.15,sx*0.35,sx*0.20), scale=(1.25,1,0.85))
    for i, x in enumerate((-0.40, -0.29)):
        pts = curve_points((x,-0.34,0.78),(x-0.07,-0.35,0.66),(x+0.01,-0.33,0.56),(x-0.04,-0.30,0.47), n=10)
        add_tube(f"Q_Sash_Tail_{i}", pts, 0.032, red_cloth, coll, bevel=0.036, bevel_resolution=4)
        for j, dx in enumerate((-0.025, 0.0, 0.025)):
            add_tube(f"Q_Sash_Tassel_{i}_{j}", [(x-0.04+dx,-0.30,0.49),(x-0.04+dx*1.5,-0.30,0.39)], 0.012, gold if (i+j)%2 else red_dark, coll, bevel=0.014)

    # arms: character right (image left) supports tray; character left hand on hip / thumbs-up
    # image-left arm holding tray
    add_sphere("Q_R_Shoulder", (-0.43, 0.0, 1.38), (0.18, 0.19, 0.18), cream_cloth, coll)
    add_between("Q_R_UpperArm", (-0.44, 0.0, 1.35), (-0.68, -0.18, 1.10), 0.145, 0.15, cream_cloth, coll)
    add_sphere("Q_R_Elbow", (-0.68, -0.18, 1.10), (0.145, 0.145, 0.145), cream_cloth, coll)
    add_between("Q_R_Forearm", (-0.68, -0.18, 1.10), (-0.46, -0.50, 1.10), 0.13, 0.125, cream_cloth, coll)
    add_torus("Q_R_Cuff", (-0.54, -0.38, 1.10), 0.125, 0.038, red_cloth, coll, rotation=(0.0, 0.78, 0.25))
    add_sphere("Q_R_Hand", (-0.40, -0.54, 1.11), (0.115, 0.115, 0.105), fur_light, coll)
    for i, z in enumerate((1.15, 1.12, 1.085, 1.05)):
        add_between(f"Q_R_Finger_{i}", (-0.43,-0.58,z), (-0.34,-0.63,z+0.015), 0.031, 0.030, fur_light, coll, seg=14, rings=8)
    add_between("Q_R_Thumb", (-0.40,-0.52,1.14), (-0.34,-0.56,1.19), 0.032, 0.030, fur_light, coll, seg=14, rings=8)

    # image-right arm bent with hand at hip / confident pose
    add_sphere("Q_L_Shoulder", (0.43, 0.0, 1.38), (0.18, 0.19, 0.18), cream_cloth, coll)
    add_between("Q_L_UpperArm", (0.44, 0.0, 1.35), (0.68, -0.01, 1.07), 0.145, 0.15, cream_cloth, coll)
    add_sphere("Q_L_Elbow", (0.68, -0.01, 1.07), (0.145, 0.145, 0.145), cream_cloth, coll)
    add_between("Q_L_Forearm", (0.68, -0.01, 1.07), (0.53, -0.30, 0.88), 0.13, 0.125, cream_cloth, coll)
    add_torus("Q_L_Cuff", (0.60, -0.16, 0.975), 0.125, 0.038, red_cloth, coll, rotation=(0.18, -0.58, -0.35))
    add_sphere("Q_L_Hand", (0.50, -0.34, 0.83), (0.115, 0.115, 0.105), fur_light, coll)
    for i, z in enumerate((0.87, 0.835, 0.80, 0.765)):
        add_between(f"Q_L_Finger_{i}", (0.50,-0.38,z), (0.42,-0.415,z-0.03), 0.031, 0.030, fur_light, coll, seg=14, rings=8)

    # wooden serving tray + bowl, held in image-left hand; rotate to present to camera
    tray_c = Vector((-0.35, -0.60, 1.205))
    tray_rot = Euler((0.12, -0.11, -0.12))
    add_cylinder("Q_Tray", tray_c, 0.335, 0.055, wood, coll, rotation=(0.12, -0.11, -0.12), vertices=64, bevel=0.03)
    add_torus("Q_Tray_Rim", tray_c+Vector((0,-0.035,0.015)), 0.318, 0.033, wood_dark, coll, rotation=(0.12, -0.11, -0.12), major_segments=64, minor_segments=12)
    # bowl on tray
    bowl_c = tray_c + Vector((0.0, -0.06, 0.055))
    add_sphere("Q_Bowl_Body", bowl_c, (0.155, 0.155, 0.115), ceramic, coll)
    add_cylinder("Q_Bowl_Foot", bowl_c+Vector((0,0,-0.095)), 0.085, 0.050, ceramic, coll, vertices=40, bevel=0.012)
    add_torus("Q_Bowl_Rim", bowl_c+Vector((0,0,0.088)), 0.145, 0.022, gold_dark, coll, major_segments=48, minor_segments=10)
    add_torus("Q_Bowl_BlueBand", bowl_c+Vector((0,0,0.03)), 0.155, 0.018, ceramic_blue, coll, major_segments=48, minor_segments=10)
    # decorative plum blossom on bowl front
    for k in range(5):
        a = 2*math.pi*k/5
        add_sphere(f"Q_Bowl_Petal_{k}", bowl_c+Vector((0.053*math.cos(a), -0.151, 0.045+0.053*math.sin(a))), (0.045,0.012,0.028), red_cloth, coll, rotation=(0,-a,0), seg=16, rings=8)
    add_sphere("Q_Bowl_FlowerCenter", bowl_c+Vector((0,-0.172,0.045)), (0.021,0.012,0.021), gold, coll, seg=16, rings=8)

    # big looping monkey tail, strong silhouette behind and out to image right
    tail_pts = curve_points((0.10, 0.29, 0.80), (0.56, 0.56, 0.76), (1.07, 0.45, 0.92), (1.03, 0.17, 1.30), n=28)
    tail_r = [0.070 - 0.0014*i for i in range(28)]
    add_tube("Q_Tail", tail_pts, tail_r, fur, coll, bevel=0.075, bevel_resolution=5)
    # tail curl at top
    tip = Vector(tail_pts[-1])
    add_torus("Q_Tail_Curl", tip+Vector((-0.105,-0.02,0.105)), 0.13, 0.045, fur, coll, rotation=(math.pi/2, 0.25, 0.0), major_segments=48, minor_segments=14, scale=(1.0,1.0,1.0))
    add_sphere("Q_Tail_Tip", tip+Vector((-0.20,-0.02,0.16)), (0.06,0.055,0.08), fur_light, coll)

    # neck, head, ears, tufty hair
    add_sphere("Q_Neck_Fur", (0, 0.01, 1.56), (0.23, 0.21, 0.20), fur_dark, coll)
    add_sphere("Q_Head", (0, -0.03, 1.80), (0.36, 0.30, 0.34), fur, coll)
    add_sphere("Q_Head_Top", (0, -0.01, 1.96), (0.29, 0.23, 0.20), fur_light, coll)
    # round ears
    for side, x in (("R", -1), ("L", 1)):
        add_sphere(f"Q_{side}_Ear", (x*0.42, 0.01, 1.88 + (0.03 if x>0 else -0.015)), (0.17, 0.085, 0.18), fur, coll, rotation=(0.0, x*0.24, 0.0), seg=28, rings=18)
        add_sphere(f"Q_{side}_Ear_Inner", (x*0.445, -0.075, 1.885 + (0.03 if x>0 else -0.015)), (0.105, 0.030, 0.115), face, coll, rotation=(0.0, x*0.24, 0.0), seg=24, rings=14)
        add_sphere(f"Q_{side}_Ear_Tuft", (x*0.49, -0.055, 1.98 + (0.03 if x>0 else -0.015)), (0.055, 0.055, 0.085), fur_light, coll, rotation=(0.0, x*0.3, x*0.1))

    # face mask: heart-like lighter tan area, cheek highlights, muzzle
    add_sphere("Q_Face_Mask", (0, -0.255, 1.80), (0.275, 0.13, 0.245), face, coll)
    add_sphere("Q_Face_BrowMask", (0, -0.28, 1.91), (0.215, 0.085, 0.13), face_hi, coll)
    add_sphere("Q_Face_Muzzle", (0, -0.345, 1.69), (0.205, 0.165, 0.13), face_hi, coll)
    add_sphere("Q_Face_Chin", (0, -0.30, 1.585), (0.135, 0.11, 0.09), face, coll)

    # mischievous eyes: one slightly bigger/higher for asymmetry
    eye_specs = [("R", -0.14, 1.865, 0.063), ("L", 0.145, 1.885, 0.067)]
    for side, x, z, sz in eye_specs:
        add_sphere(f"Q_{side}_EyeWhite", (x, -0.375, z), (0.095, 0.043, sz), eye_white, coll)
        add_sphere(f"Q_{side}_Iris", (x+(0.008 if side=="L" else -0.006), -0.412, z), (0.048, 0.020, sz*0.76), iris, coll)
        add_sphere(f"Q_{side}_Pupil", (x+(0.008 if side=="L" else -0.006), -0.429, z), (0.026, 0.011, sz*0.48), pupil, coll)
        add_sphere(f"Q_{side}_Catch", (x-0.018, -0.439, z+0.020), (0.012, 0.006, 0.012), catch, coll, seg=14, rings=8)
        # arched brow with personality
        add_sphere(f"Q_{side}_Brow", (x, -0.346, 2.015 + (0.025 if side=="L" else 0.0)), (0.115, 0.035, 0.025), fur_dark, coll, rotation=(0.0, (0.30 if side=="R" else -0.27), 0.0), seg=24, rings=12)
        add_sphere(f"Q_{side}_EyePatch", (x, -0.325, 1.97), (0.115, 0.027, 0.052), face, coll, rotation=(0,0,0.0))
    # impish nose, nostrils, wide lopsided grin + tiny tooth
    add_sphere("Q_Nose", (0, -0.488, 1.755), (0.062, 0.045, 0.041), nose, coll)
    add_sphere("Q_Nose_Wide", (0, -0.50, 1.727), (0.095, 0.035, 0.035), nose, coll)
    for x in (-0.04, 0.04):
        add_sphere(f"Q_Nostril_{x:+.2f}", (x,-0.528,1.735), (0.016,0.008,0.012), pupil, coll, seg=14, rings=8)
    # asymmetric grin, lifted on character-left side
    add_tube("Q_Mouth", curve_points((-0.19,-0.465,1.685),(-0.10,-0.515,1.638),(0.07,-0.515,1.642),(0.19,-0.46,1.715), n=20), 0.016, lip, coll, bevel=0.023, bevel_resolution=4)
    add_sphere("Q_Lower_Lip", (0.01,-0.445,1.605), (0.13,0.06,0.042), lip, coll)
    add_sphere("Q_Tooth", (0.085,-0.49,1.665), (0.030,0.020,0.044), tooth, coll, rotation=(0.0,0.0,-0.1), seg=18, rings=10)
    # cheek wrinkles
    for side, x in (("R", -1), ("L", 1)):
        for j, dz in enumerate((0.03, -0.035)):
            pts = curve_points((x*0.20,-0.43,1.75+dz),(x*0.25,-0.42,1.77+dz),(x*0.29,-0.39,1.77+dz),(x*0.31,-0.34,1.75+dz), n=8)
            add_tube(f"Q_{side}_CheekLine_{j}", pts, 0.008, nose, coll, bevel=0.010, bevel_resolution=3)

    # cap: banded melon cap with red panels + gold button, tilted a touch
    cap_center = Vector((0.02, 0.015, 2.10))
    add_sphere("Q_Cap_Dome", cap_center, (0.35, 0.315, 0.20), cap_cloth, coll, rotation=(0.06, -0.04, 0.0), seg=36, rings=24)
    add_torus("Q_Cap_Band", cap_center+Vector((0,-0.005,-0.085)), 0.337, 0.050, cap_red, coll, rotation=(0.06, -0.04, 0.0), scale=(1,0.90,1), major_segments=56)
    for i in range(6):
        ang = 2*math.pi*i/6
        pts=[]
        for t in range(13):
            a=t/12.0
            x=cap_center.x+0.33*math.cos(ang)*math.cos(a*math.pi*0.48)
            y=cap_center.y+0.30*math.sin(ang)*math.cos(a*math.pi*0.48)
            z=cap_center.z+0.17*math.sin(a*math.pi*0.48)+0.02
            pts.append((x,y,z))
        add_tube(f"Q_Cap_Rib_{i}", pts, 0.010, gold_dark, coll, bevel=0.012, bevel_resolution=3)
    add_sphere("Q_Cap_Button", (0.02, 0.005, 2.305), (0.060, 0.060, 0.045), gold, coll)
    add_torus("Q_Cap_Button_Ring", (0.02, 0.005, 2.29), 0.070, 0.016, red_dark, coll, major_segments=28, minor_segments=8)
    # little tufts peeking from under cap
    for i, (x,y,z) in enumerate(((-0.31,-0.10,1.99),(-0.35,-0.06,2.04),(-0.28,-0.16,1.94))):
        add_sphere(f"Q_Hair_Tuft_{i}", (x,y,z), (0.07,0.06,0.09), fur_dark, coll, rotation=(0.1,-0.4,0.2))
    # red good-luck knot on cap side
    add_sphere("Q_Cap_Charm", (-0.31, -0.10, 2.04), (0.06,0.04,0.06), red_cloth, coll)
    add_sphere("Q_Cap_Charm_Gold", (-0.335,-0.13,2.04), (0.025,0.018,0.025), gold, coll)

    # studio + render/save/export
    add_studio(target_z=1.28, cam_loc=(3.80, -7.60, 2.36), lens=61)
    configure_render(os.path.join(ROOT, "previews", "houqi_transparent.png"), PREVIEW_RES, int(PREVIEW_RES*1.25), transparent=True)
    render_png(os.path.join(ROOT, "previews", "houqi_transparent.png"))
    export_character(coll, os.path.join(ROOT, "houqi", "houqi.blend"), os.path.join(ROOT, "houqi", "houqi.glb"))
    return coll

BUILDERS = {
    "laodun": build_laodun,
    "huniu": build_huniu,
    "houqi": build_houqi,
}

if TARGET in BUILDERS:
    _coll = BUILDERS[TARGET]()
    _tz = {"laodun":1.32,"huniu":1.37,"houqi":1.28}[TARGET]
    _views = render_turnaround(_coll, TARGET, target_z=_tz, res=(384,480))
    result = {"status": "built", "target": TARGET, "views": _views}
elif TARGET == "all":
    built = []
    for _cid in ("laodun", "huniu", "houqi"):
        BUILDERS[_cid]()
        built.append(_cid)
    result = {"status": "built", "targets": built}
