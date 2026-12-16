"""Рунный обелиск RUNE SIEGE: построение в Blender и выгрузка в godot/art/obelisk.glb.

Запуск в открытом Blender (MCP или Text Editor):
    exec(open("/Users/arslanaliev/rune-siege/tools/blender/obelisk.py").read())
или без окна:
    blender -b --python tools/blender/obelisk.py

Строит в новом пустом файле: каменная стела из трёх блоков со швами, острая
верхушка, золотая оправа с кристаллом спереди и сзади, две ступени основания
цвета команды с золотой каймой. Материалы ob_* — Godot перекрашивает ob_team и
ob_team_dark в цвет стороны. Лицо обелиска смотрит на камеру (-Y в Blender = +Z в Godot).
"""

import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))) if "__file__" in dir() else "/Users/arslanaliev/rune-siege"
ROOT = "/Users/arslanaliev/rune-siege" if not os.path.isdir(os.path.join(ROOT, "godot")) else ROOT
OUT_GLB = os.path.join(ROOT, "godot/art/obelisk.glb")
OUT_BLEND = os.path.join(ROOT, "tools/blender/obelisk.blend")
PREVIEW = os.environ.get("OBELISK_PREVIEW", "")

bpy.ops.wm.read_homefile(use_empty=True)
sc = bpy.context.scene


def srgb(hexcol):
    c = [int(hexcol[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def mat(name, hexcol, emit=0.0):
    m = bpy.data.materials.new("ob_" + name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    lin = srgb(hexcol)
    b.inputs["Base Color"].default_value = (*lin, 1)
    b.inputs["Roughness"].default_value = 0.8
    if emit:
        b.inputs["Emission Color"].default_value = (*lin, 1)
        b.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = (*lin, 1)
    return m


M = {
    "stone": mat("stone", "a2a6b8"),
    "stone_dark": mat("stone_dark", "666a7e"),
    "team": mat("team", "2f5fe0"),
    "team_dark": mat("team_dark", "1d3a9a"),
    "gold": mat("gold", "f5b83a"),
    "crystal": mat("crystal", "ffb21a", 0.6),
}


def block(name, w0, d0, w1, d1, z0, h, material, chamfer=0.0, bevel=0.035, tilt=(0, 0, 0), offset=(0, 0)):
    """Сужающийся брусок от z0 до z0+h. chamfer срезает вертикальные рёбра."""
    bm = bmesh.new()

    def ring(w, d, z):
        hw, hd = w / 2, d / 2
        if chamfer > 0:
            c = chamfer * min(w, d)
            pts = [(-hw + c, -hd), (hw - c, -hd), (hw, -hd + c), (hw, hd - c), (hw - c, hd), (-hw + c, hd), (-hw, hd - c), (-hw, -hd + c)]
        else:
            pts = [(-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd)]
        return [bm.verts.new((x + offset[0], y + offset[1], z)) for x, y in pts]

    a = ring(w0, d0, z0)
    b = ring(w1, d1, z0 + h)
    n = len(a)
    bm.faces.new(list(reversed(a)))
    bm.faces.new(b)
    for i in range(n):
        bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    ob.data.materials.append(M[material])
    ob.rotation_euler = tilt
    if bevel:
        md = ob.modifiers.new("bevel", "BEVEL")
        md.width = bevel
        md.segments = 1
        md.limit_method = "ANGLE"
    return ob


def lozenge(name, w, h, shoulder, depth, material, cz, y, gem=0.0, bevel=0.012):
    """Вытянутый шестиугольник в плоскости XZ, выдвинут к -Y; gem — огранка вершиной вперёд."""
    pts = [(0, h / 2), (w / 2, shoulder), (w / 2, -shoulder), (0, -h / 2), (-w / 2, -shoulder), (-w / 2, shoulder)]
    bm = bmesh.new()
    back = [bm.verts.new((x, y, cz + zz)) for x, zz in pts]
    front = [bm.verts.new((x * 0.9, y - depth, cz + zz * 0.93)) for x, zz in pts]
    bm.faces.new(back)
    n = len(pts)
    for i in range(n):
        bm.faces.new([back[(i + 1) % n], back[i], front[i], front[(i + 1) % n]])
    if gem:
        tip = bm.verts.new((0, y - depth - gem, cz))
        for i in range(n):
            bm.faces.new([front[(i + 1) % n], front[i], tip])
    else:
        bm.faces.new(list(reversed(front)))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    ob.data.materials.append(M[material])
    if bevel:
        md = ob.modifiers.new("bevel", "BEVEL")
        md.width = bevel
        md.segments = 1
    return ob


random.seed(11)
# Основание: две ступени цвета команды, между ними золотая кайма.
block("base_low", 1.9, 1.9, 1.82, 1.82, 0.0, 0.24, "team_dark", chamfer=0.14)
block("base_trim", 1.8, 1.8, 1.8, 1.8, 0.24, 0.06, "gold", chamfer=0.14, bevel=0.015)
block("base_high", 1.62, 1.62, 1.5, 1.5, 0.30, 0.24, "team", chamfer=0.14)
block("chevron", 0.46, 0.06, 0.46, 0.06, 0.32, 0.2, "gold", bevel=0.01, offset=(0, -0.79))
# Стела: три каменных блока с тёмными швами, сужается кверху.
z = 0.54
for i, (w0, w1, h) in enumerate([(1.12, 1.0, 0.95), (0.98, 0.82, 1.05), (0.8, 0.6, 0.95)]):
    tilt = (random.uniform(-0.025, 0.025), random.uniform(-0.025, 0.025), random.uniform(-0.06, 0.06))
    block("seam_%d" % i, w0 * 0.92, w0 * 0.83, w0 * 0.92, w0 * 0.83, z, 0.06, "stone_dark", chamfer=0.22, bevel=0.0)
    block("stone_%d" % i, w0, w0 * 0.9, w1, w1 * 0.9, z + 0.03, h - 0.06, "stone", chamfer=0.22, bevel=0.05, tilt=tilt)
    z += h
block("cap", 0.62, 0.56, 0.05, 0.05, z, 0.7, "stone_dark", chamfer=0.22, bevel=0.025)

# Кристалл в золотой оправе — спереди и сзади (у второго игрока камера развёрнута).
CZ = 1.9
TILT = 0.105
pivot = Vector((0, 0, CZ))
for back in (False, True):
    for ob in (
        lozenge("frame", 0.86, 2.0, 0.42, 0.1, "gold", CZ, -0.33, bevel=0.022),
        lozenge("frame_inner", 0.68, 1.7, 0.33, 0.12, "stone_dark", CZ, -0.37, bevel=0.0),
        lozenge("crystal", 0.6, 1.56, 0.3, 0.08, "crystal", CZ, -0.41, gem=0.2, bevel=0.0),
    ):
        ob.data.transform(Matrix.Translation(-pivot))
        ob.location = pivot
        ob.rotation_euler = (TILT, 0, math.pi) if back else (-TILT, 0, 0)
        if back:
            ob.name += "_back"

for o in sc.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, use_selection=True, export_apply=True, export_yup=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
print("obelisk exported", OUT_GLB, os.path.getsize(OUT_GLB))
