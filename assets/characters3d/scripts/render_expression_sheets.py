"""Render stylized expression sheets from the generated 3D character .blend files.
These are real Blender renders of the in-repo models, used as first-pass game
sprites while the full rigged 4-frame / 10-frame animation strips are built.
"""
import bpy, math, os, json
from mathutils import Vector
ROOT='/Users/cxf/work-tern/games/assets/characters3d'
PREV=os.path.join(ROOT,'previews')
os.makedirs(PREV, exist_ok=True)

def obj_by_prefix(prefixes):
    return [o for o in bpy.data.objects if any(o.name.startswith(p) for p in prefixes)]

def get_material(mat):
    return mat

def change_face_pose(character, state):
    """Find named face parts; adjust brows/eyelids/mouth/cheeks per state.
    Meshes stay stable across re-renders; transform deltas are reset first."""
    cid = character
    prefix = {'laodun':'L_','huniu':'H_','houqi':'Q_'}[cid]
    def find(sub):
        return [o for o in bpy.data.objects if o.name.startswith(prefix) and sub in o.name]
    # reset transforms for face parts touched in prior render
    # (object transforms are fresh enough within this single-process run)
    frames = {
        'idle': dict(brow_dz=0.0, brow_rot=0.0, lid_dz=0.0, mouth_scale=1.0, cheek_dz=0.0),
        'smug': dict(brow_dz=0.035, brow_rot=0.18, lid_dz=0.020, mouth_scale=1.08, cheek_dz=0.025),
        'nervous': dict(brow_dz=0.075, brow_rot=-0.20, lid_dz=-0.018, mouth_scale=0.82, cheek_dz=-0.015),
        'breakdown': dict(brow_dz=0.105, brow_rot=-0.32, lid_dz=-0.034, mouth_scale=1.28, cheek_dz=-0.040),
        'punished': dict(brow_dz=-0.020, brow_rot=-0.12, lid_dz=0.026, mouth_scale=0.88, cheek_dz=0.005),
        'celebrate': dict(brow_dz=0.050, brow_rot=0.30, lid_dz=0.024, mouth_scale=1.25, cheek_dz=0.035),
    }[state]
    brows = find('Brow')
    for b in brows:
        b.location.z += frames['brow_dz']
        b.rotation_euler.y += frames['brow_rot'] * (1 if b.location.x > 0 else -1)
    lids = find('Upper_Lid')
    for l in lids:
        l.location.z += frames['lid_dz']
        if state in ('smug','celebrate'):
            l.scale.z *= 1.18
        elif state == 'nervous':
            l.scale.z *= 0.84
    mouths = find('Mouth') + find('Lower_Lip')
    for m in mouths:
        m.scale.x *= frames['mouth_scale']
        m.scale.z *= (1.12 if state in ('breakdown','celebrate') else 0.94 if state == 'nervous' else 1.0)
    # whole-body pantomime gesture
    torso_objs = []
    arms_l = find('_UpperArm') + find('_Forearm')
    for a in arms_l:
        side = 1 if a.location.x > 0 else -1
        if state == 'idle':
            a.location.z += 0.0
        elif state == 'smug':
            a.location.z += 0.035
            a.rotation_euler.y += side * 0.08
        elif state == 'nervous':
            a.location.z -= 0.025
            a.rotation_euler.z += side * -0.10
        elif state == 'breakdown':
            a.location.z += 0.060
            a.rotation_euler.y += side * 0.24
            a.rotation_euler.z += side * -0.18
        elif state == 'punished':
            a.location.z -= 0.045
            a.rotation_euler.z += side * 0.14
        elif state == 'celebrate':
            a.location.z += 0.105
            a.rotation_euler.y += side * 0.26
            a.rotation_euler.z += side * -0.10
    # body bounce / weight shift
    if state == 'smug': pass

def render_state(cid, state, out_path, w=384, h=480):
    scene = bpy.context.scene
    cam = scene.camera
    # Save original pose transforms to restore after a single state render
    touched = [o for o in bpy.data.objects if o.type == 'MESH']
    originals = {o.name:(o.location.copy(), o.rotation_euler.copy(), o.scale.copy()) for o in touched}
    change_face_pose(cid, state)
    # Move lights? No; just overwrite render settings
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    for o in touched:
        if o.name in originals:
            o.location, o.rotation_euler, o.scale = originals[o.name]

def main():
    manifest=json.load(open('/Users/cxf/work-tern/games/assets/characters/manifest.json'))
    charmap={c['id']:c for c in manifest['characters']}
    out_index=[]
    for cid in ('laodun','huniu','houqi'):
        blend=os.path.join(ROOT,cid,f'{cid}.blend')
        bpy.ops.wm.open_mainfile(filepath=blend)
        # Ensure a camera exists and keep current framing
        if not bpy.context.scene.camera:
            # fallback call local studio is not available here; rely on saved camera
            raise RuntimeError(f'No camera in {blend}')
        states = ['idle','smug','nervous','breakdown','punished','celebrate']
        # First pass: full pose sheet for every state
        for st in states:
            out=os.path.join(PREV,f'{cid}_{st}_pose.png')
            render_state(cid,st,out)
            out_index.append({'character':cid,'state':st,'file':f'previews/{cid}_{st}_pose.png'})
        print('EXPRESSION_SHEET_DONE',cid,len(states))
    print('EXPRESSION_INDEX '+json.dumps(out_index))

main()
