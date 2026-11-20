# Blender (background): skinned Sidekick civilians + one shared animation library.
# usage: blender -b --factory-startup --python build_animated.py -- <outdir>
import bpy, sys, os, re

W = 'D:/scratch-sidekick/work/'
CLIPS = 'D:/scratch-sidekick/anim/clips/'
OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'D:/scratch-sidekick/out2/'
os.makedirs(OUT, exist_ok=True)

NAMES = {   # clip file -> short name used by the game
    'A_MOD_BL_Idle_Standing_Masc': 'idle', 'A_MOD_BL_Walk_F_Masc': 'walk', 'A_MOD_BL_Run_F_Masc': 'run',
    'A_MOD_EMOT_Greet_Wave_Masc': 'wave', 'A_MOD_IDL_PointHand_Index_F_Masc': 'point',
    'A_MOD_EMOT_Happy_ThumbsUp_Masc': 'thumbsup', 'A_MOD_EMOT_Celebrate_Clapping_Polite_Masc': 'clap',
    'A_MOD_IDL_ArmsFolded_Casual_Loop_Masc': 'armsfolded', 'A_MOD_IDL_HandsOnHips_Base_Loop_Masc': 'hips',
    'A_MOD_IDL_UsePhone_OneHand_Call_Loop_Masc': 'phone', 'A_MOD_IDL_CheckWatch_Masc': 'watch',
    'A_MOD_IDL_HeadShake_Disappointed_Masc': 'headshake', 'A_MOD_IDL_Look_L_Masc': 'lookl', 'A_MOD_IDL_Look_R_Masc': 'lookr',
    'A_MOD_EMOT_Happy_ArmsRaised_Masc': 'cheer', 'A_MOD_EMOT_Sad_Facepalm_Masc': 'facepalm', 'A_MOD_IDL_Drink_Sip_Masc': 'sip',
    'A_MOD_IDL_Thoughtful_R_ChinScratch_Masc': 'think', 'A_MOD_EMOT_Happy_FistPump_Masc': 'fistpump',
}

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def import_fbx(path, **kw):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, **kw)
    return [o for o in bpy.data.objects if o not in before]

def base_armature():
    base = import_fbx(W + 'SK_BaseModel.fbx')
    arm = [o for o in base if o.type == 'ARMATURE'][0]
    for o in base:
        if o.type == 'MESH': bpy.data.objects.remove(o, do_unlink=True)
    arm.name = 'Sidekick'; arm.data.name = 'Sidekick'
    return arm

def character(n):
    clear()
    sk = open(W + f'ModernCivilian_{n:02d}.sk', encoding='utf8').read()
    parts = re.findall(r'Name: (SK_[A-Z0-9_]+)', sk)
    arm = base_armature()
    meshes = []
    for p in parts:
        new = import_fbx(W + p + '.fbx')
        for o in new:
            if o.type == 'MESH':
                mw = o.matrix_world.copy(); o.parent = arm; o.matrix_world = mw
                for m in o.modifiers:
                    if m.type == 'ARMATURE': m.object = arm
                meshes.append(o)
        for o in new:
            if o.type == 'ARMATURE': bpy.data.objects.remove(o, do_unlink=True)
    for o in list(meshes):
        if max(o.dimensions) > 3: meshes.remove(o); bpy.data.objects.remove(o, do_unlink=True)
    img = bpy.data.images.load(W + f'T_ModernCivilian_{n:02d}ColorMap.png')
    mat = bpy.data.materials.new(f'Civilian_{n:02d}'); mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage'); tex.image = img; tex.interpolation = 'Closest'
    mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.8
    for o in meshes:
        bpy.context.view_layer.objects.active = o
        if o.data.shape_keys:
            o.shape_key_add(name='mix', from_mix=True)
            for kb in list(o.data.shape_keys.key_blocks): o.shape_key_remove(kb)
        o.data.materials.clear(); o.data.materials.append(mat)
        for poly in o.data.polygons: poly.material_index = 0
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active; body.name = f'civilian_{n:02d}'
    # drop vertex groups for bones that don't deform anything we keep (smaller file, fewer joints)
    arm.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT + f'civilian_{n:02d}.glb', export_format='GLB', use_selection=True,
                              export_skins=True, export_animations=False, export_materials='EXPORT', export_yup=True)
    print(f'CHAR civilian_{n:02d} verts={len(body.data.vertices)}')

def library():
    clear()
    arm = base_armature()
    if not arm.animation_data: arm.animation_data_create()
    for f, short in NAMES.items():
        new = import_fbx(CLIPS + f + '.fbx', use_anim=True)
        a = [o for o in new if o.type == 'ARMATURE']
        act = a[0].animation_data.action if a and a[0].animation_data else None
        if not act:
            print('NOACTION', f); continue
        if True:   # retarget everything: the packs use Sidekick rigs with different rest poses
            # Base Locomotion clips are on the newer 121-bone Sidekick rig with a different rest pose:
            # retarget by matching world orientations bone-for-bone, then bake onto our rig
            src = a[0]
            fs, fe = int(act.frame_range[0]), int(act.frame_range[1])
            bpy.context.view_layer.objects.active = arm
            arm.animation_data.action = None
            bpy.ops.object.mode_set(mode='POSE')
            for pb in arm.pose.bones:
                if pb.name not in src.pose.bones: continue
                c = pb.constraints.new('COPY_ROTATION'); c.target = src; c.subtarget = pb.name
                c.target_space = 'WORLD'; c.owner_space = 'WORLD'
                if pb.name in ('pelvis', 'root'):
                    l = pb.constraints.new('COPY_LOCATION'); l.target = src; l.subtarget = pb.name
                    l.target_space = 'WORLD'; l.owner_space = 'WORLD'
            bpy.context.scene.frame_start = fs; bpy.context.scene.frame_end = fe
            bpy.ops.nla.bake(frame_start=fs, frame_end=fe, only_selected=False, visual_keying=True,
                             clear_constraints=True, use_current_action=False, bake_types={'POSE'})
            bpy.ops.object.mode_set(mode='OBJECT')
            baked = arm.animation_data.action
            arm.animation_data.action = None
            bpy.data.actions.remove(act)
            act = baked
            print('RETARGET', short)
        act.name = short; act.use_fake_user = True
        tr = arm.animation_data.nla_tracks.new(); tr.name = short
        st = tr.strips.new(short, 1, act)   # every clip starts at frame 1, whatever its source range
        tr.mute = True
        for o in new: bpy.data.objects.remove(o, do_unlink=True)
        print('CLIP', short, tuple(act.frame_range))
    bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT + 'sidekick_anims.glb', export_format='GLB', use_selection=True,
                              export_skins=True, export_animations=True, export_animation_mode='NLA_TRACKS',
                              export_frame_step=2, export_optimize_animation_size=True, export_yup=True)

if os.environ.get('ONLY') != 'anims':
    for n in range(1, 7):
        character(n)
library()
