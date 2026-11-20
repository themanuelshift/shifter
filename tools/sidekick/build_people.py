# Blender (background) script: assemble Sidekick Modern Civilians from their parts, pose them, bake to static GLBs.
# usage: blender -b --factory-startup --python build_people.py -- <outdir>
import bpy, sys, os, re, math
from mathutils import Vector, Matrix

W = 'D:/scratch-sidekick/work/'
OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'D:/scratch-sidekick/out/'
os.makedirs(OUT, exist_ok=True)

POSES = {   # character -> pose
    1: 'down', 2: 'hips', 3: 'down', 4: 'wave', 5: 'hips', 6: 'down',
}

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def import_fbx(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    return [o for o in bpy.data.objects if o not in before]

CHILD = {'upperarm_l': 'lowerarm_l', 'upperarm_r': 'lowerarm_r', 'lowerarm_l': 'hand_l', 'lowerarm_r': 'hand_r'}
def aim_bone(arm, name, world_dir, upd=True):
    """rotate a pose bone about its head so the limb (head -> next joint) points along world_dir.
    FBX bones don't point along the limb, so the direction comes from the child joint, not the bone tail."""
    pb = arm.pose.bones[name]
    to_local = arm.matrix_world.inverted().to_3x3()
    t = (to_local @ Vector(world_dir)).normalized()
    d = (arm.pose.bones[CHILD[name]].head - pb.head).normalized()
    q = d.rotation_difference(t)
    h = pb.head.copy()
    pb.matrix = Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ pb.matrix
    if upd: bpy.context.view_layer.update()

def pose(arm, kind):
    bpy.context.view_layer.update()
    # world frame: Blender Z up, character faces -Y after FBX import
    side = {'l': 1, 'r': -1}
    # which world-x is the left arm on?
    lx = (arm.matrix_world @ arm.pose.bones['lowerarm_l'].head).x
    sgn = 1 if lx > 0 else -1
    for s in ('l', 'r'):
        out = sgn * side[s]
        if kind == 'hips':
            aim_bone(arm, f'upperarm_{s}', (out * 0.75, 0.15, -0.65))
            aim_bone(arm, f'lowerarm_{s}', (-out * 0.55, -0.25, -0.35))
        elif kind == 'wave' and s == 'r':
            aim_bone(arm, f'upperarm_{s}', (out * 0.9, 0.0, 0.45))
            aim_bone(arm, f'lowerarm_{s}', (out * 0.1, -0.15, 1.0))
        else:
            aim_bone(arm, f'upperarm_{s}', (out * 0.18, 0.02, -1.0))
            aim_bone(arm, f'lowerarm_{s}', (out * 0.1, -0.22, -1.0))

def build(n):
    clear()
    sk = open(W + f'ModernCivilian_{n:02d}.sk', encoding='utf8').read()
    parts = re.findall(r'Name: (SK_[A-Z0-9_]+)', sk)
    base = import_fbx(W + 'SK_BaseModel.fbx')
    arm = [o for o in base if o.type == 'ARMATURE'][0]
    for o in base:
        if o.type == 'MESH': bpy.data.objects.remove(o, do_unlink=True)
    meshes = []
    for p in parts:
        new = import_fbx(W + p + '.fbx')
        for o in new:
            if o.type == 'MESH':
                mw = o.matrix_world.copy()
                o.parent = arm; o.matrix_world = mw
                for m in o.modifiers:
                    if m.type == 'ARMATURE': m.object = arm
                meshes.append(o)
        for o in new:
            if o.type == 'ARMATURE': bpy.data.objects.remove(o, do_unlink=True)
    # drop parts that import at absurd scale (teeth/tongue/facial-hair placeholders hidden inside the head)
    for o in list(meshes):
        if max(o.dimensions) > 3:
            meshes.remove(o); bpy.data.objects.remove(o, do_unlink=True)
    pose(arm, POSES.get(n, 'down'))
    # material: the character's colour map
    img = bpy.data.images.load(W + f'T_ModernCivilian_{n:02d}ColorMap.png')
    mat = bpy.data.materials.new(f'Civilian_{n:02d}')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage'); tex.image = img; tex.interpolation = 'Closest'
    mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.8
    # bake the pose into the meshes
    for o in meshes:
        bpy.context.view_layer.objects.active = o
        if o.data.shape_keys:
            o.shape_key_add(name='mix', from_mix=True)
            for kb in list(o.data.shape_keys.key_blocks): o.shape_key_remove(kb)
        for m in list(o.modifiers):
            if m.type == 'ARMATURE':
                bpy.ops.object.modifier_apply(modifier=m.name)
        o.data.materials.clear(); o.data.materials.append(mat)
        for poly in o.data.polygons: poly.material_index = 0
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.data.objects.remove(arm, do_unlink=True)
    # join, apply transforms, feet on the ground at the origin, facing +Z (glTF forward)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = f'civilian_{n:02d}'
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    vs = [body.matrix_world @ v.co for v in body.data.vertices]
    minz = min(v.z for v in vs); cx = sum(v.x for v in vs) / len(vs); cy = sum(v.y for v in vs) / len(vs)
    for v in body.data.vertices: v.co -= Vector((cx, cy, minz))
    h = max(v.co.z for v in body.data.vertices)
    print(f'BUILT civilian_{n:02d} parts={len(meshes)} tris~{sum(len(p.vertices)-2 for p in body.data.polygons)} height={h:.2f}m pose={POSES.get(n)}')
    bpy.ops.export_scene.gltf(filepath=OUT + f'civilian_{n:02d}.glb', export_format='GLB', use_selection=False,
                              export_apply=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_materials='EXPORT', export_image_format='AUTO')

for n in range(1, 7):
    build(n)
