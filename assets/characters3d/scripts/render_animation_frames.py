"""Render expressive full-frame 3D performance frames from the Zodiac .blend files.

The sculpted models stay untouched; this script adds the acting layer: origin-
centred face/prop pivots, full-body stance changes, asymmetric cartoon faces,
3D sweat/shock/exclamation effects for readable phone-size silhouettes, and a
tight three-quarter camera.

Outputs follow assets/characters/manifest.json:
  assets/characters/<id>/<state>/frame_XX.webp
  assets/characters/<id>/punished/{intro,loop}_XX.webp
  assets/characters/<id>/signature/<signature>/frame_XX.webp
"""
import bpy, math, os, json, subprocess, sys, importlib, shutil
from mathutils import Vector, Matrix, Euler

GAMES='/Users/cxf/work-tern/games'
ROOT=os.path.join(GAMES,'assets','characters3d')
TMP=os.path.join(ROOT,'_tmp_frames')
os.makedirs(TMP,exist_ok=True)
sys.path.insert(0,os.path.join(ROOT,'scripts'))
import pose_library
importlib.reload(pose_library)

MANIFEST=json.load(open(os.path.join(GAMES,'assets','characters','manifest.json')))
CHARS={c['id']:c for c in MANIFEST['characters']}
PREFIX={'laodun':'L_','huniu':'H_','houqi':'Q_'}

SHOULDER={
    'laodun': {'L':Vector((0.54,0.0,1.43)),'R':Vector((-0.54,0.0,1.43))},
    'huniu': {'L':Vector((0.55,-0.01,1.46)),'R':Vector((-0.55,-0.01,1.46))},
    'houqi': {'L':Vector((0.43,0.0,1.38)),'R':Vector((-0.43,0.0,1.38))},
}
HAND={'laodun':{'L':'L_L_Hand','R':'L_R_Hand'},
      'huniu':{'L':'H_L_Hand','R':'H_R_Hand'},
      'houqi':{'L':'Q_L_Hand.001','R':'Q_R_Hand.001'}}
HEAD_PREFIXES={
 'laodun': ('L_Head','L_R_Ear','L_L_Ear','L_R_Horn','L_L_Horn','L_Forelock',
            'L_R_Eye_White','L_L_Eye_White','L_R_Iris','L_L_Iris','L_R_Pupil','L_L_Pupil','L_R_Catch','L_L_Catch',
            'L_R_Brow','L_L_Brow','L_R_Upper_Lid','L_L_Upper_Lid','L_Muzzle','L_Chin','L_Nose','L_Nostril',
            'L_Mouth','L_Tooth','L_Lower_Lip','L_R_CheekTuft','L_L_CheekTuft'),
 'huniu': ('H_Head','H_Cheek','H_Muzzle','H_Chin','H_Nose','H_Nostril','H_Philtrum','H_Mouth','H_Lower_Lip',
           'H_Hair','H_Flower','H_L_Ear','H_R_Ear','H_Stripe_Forehead','H_R_Cheek','H_L_Cheek',
           'H_R_EyeWhite','H_L_EyeWhite','H_R_Iris','H_L_Iris','H_R_Pupil','H_L_Pupil','H_R_Catch','H_L_Catch',
           'H_R_Liner','H_L_Liner','H_R_Lash','H_L_Lash','H_R_Brow','H_L_Brow','H_R_Whisker','H_L_Whisker','H_Hairpin'),
 'houqi': ('Q_Head','Q_Face','Q_Cap','Q_Hair','Q_L_Ear','Q_R_Ear','Q_L_Brow','Q_R_Brow',
           'Q_L_EyeWhite','Q_R_EyeWhite','Q_L_Iris','Q_R_Iris','Q_L_Pupil','Q_R_Pupil','Q_L_Catch','Q_R_Catch',
           'Q_L_EyePatch','Q_R_EyePatch','Q_L_CheekLine','Q_R_CheekLine','Q_Nose','Q_Nostril',
           'Q_Mouth','Q_Lower_Lip','Q_Tooth'),
}
CAMERA={
 'laodun': {'loc':(0.72,-8.35,2.08),'target':(0.0,-0.09,1.29),'lens':84.0},
 'huniu': {'loc':(0.78,-8.35,2.23),'target':(0.0,-0.08,1.35),'lens':84.0},
 'houqi': {'loc':(0.65,-7.75,2.08),'target':(0.0,-0.08,1.18),'lens':84.0},
}


def _mat_emission(name, color, strength=1.0, roughness=0.25):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    if bs:
        bs.inputs['Base Color'].default_value=color
        bs.inputs['Roughness'].default_value=roughness
        bs.inputs['Emission Color'].default_value=color
        bs.inputs['Emission Strength'].default_value=strength
    return m


def setup_rig(cid):
    """Centre each part, parent to a root empty, and build readable face regions + FX."""
    coll=next(c for c in bpy.data.collections if c.name.startswith('CHAR_'))
    for stale_name in ('ANIM_ROOT_'+cid,'ANIM_HEAD_'+cid):
        stale=bpy.data.objects.get(stale_name)
        if stale: bpy.data.objects.remove(stale,do_unlink=True)
    root=bpy.data.objects.new('ANIM_ROOT_'+cid,None); coll.objects.link(root); root.location=(0,0,0)
    meshes=[o for o in coll.objects if o.type=='MESH' and not o.name.startswith('FX_')]
    for o in meshes:
        if o.parent:
            mw=o.matrix_world.copy(); o.parent=None; o.matrix_world=mw
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
        try:
            bpy.context.view_layer.objects.active=o
            bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')
        except Exception:
            pass
        o.select_set(False)
    flat=[]
    for o in meshes:
        flat.append((o,o.matrix_world.copy()))
    for o,mw in flat:
        o.parent=root; o.matrix_parent_inverse=Matrix.Identity(4); o.matrix_world=mw
    originals={o.name:(o.matrix_world.copy(),o.location.copy(),o.rotation_euler.copy(),o.scale.copy()) for o,_ in flat}
    groups={}
    pref=HEAD_PREFIXES[cid]
    groups['head']=[o for o in meshes if o.name.startswith(pref)]
    groups['arm_L']=[o for o in meshes if o.name.startswith(PREFIX[cid]) and pose_library._matches(o.name,pose_library.GROUPS[cid]['arm_L'])]
    groups['arm_R']=[o for o in meshes if o.name.startswith(PREFIX[cid]) and pose_library._matches(o.name,pose_library.GROUPS[cid]['arm_R'])]
    groups['prop_L']=[o for o in meshes if o.name.startswith(PREFIX[cid]) and pose_library._matches(o.name,pose_library.GROUPS[cid]['prop_L'])]
    groups['prop_R']=[o for o in meshes if o.name.startswith(PREFIX[cid]) and pose_library._matches(o.name,pose_library.GROUPS[cid]['prop_R'])]
    groups['tail']=[o for o in meshes if o.name.startswith(PREFIX[cid]+'Tail')]
    used=set(id(o) for k in ('head','arm_L','arm_R','prop_L','prop_R','tail') for o in groups[k])
    groups['core']=[o for o in meshes if id(o) not in used]
    # Sweat droplets: glossy cyan/white, oversized for phone readability.
    sweat_mat=bpy.data.materials.get('FX_Sweat') or bpy.data.materials.new('FX_Sweat')
    sweat_mat.use_nodes=True
    bs=sweat_mat.node_tree.nodes.get('Principled BSDF')
    if bs:
        bs.inputs['Base Color'].default_value=(0.04,0.40,0.95,1)
        bs.inputs['Roughness'].default_value=0.05
        bs.inputs['Emission Color'].default_value=(0.05,0.50,1.0,1)
        bs.inputs['Emission Strength'].default_value=0.85
    sweat=[]
    for i in range(7):
        o=bpy.data.objects.get(f'FX_SWEAT_{cid}_{i}')
        if not o:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=10,radius=1)
            o=bpy.context.object; o.name=f'FX_SWEAT_{cid}_{i}'; o.data.materials.append(sweat_mat)
            for c in list(o.users_collection): c.objects.unlink(o)
            coll.objects.link(o); o.parent=root
            for p in o.data.polygons: p.use_smooth=True
        o.hide_render=True; sweat.append(o)
    # Shock marks: six bright comic spikes.
    shock_mat=bpy.data.materials.get('FX_Shock') or bpy.data.materials.new('FX_Shock')
    shock_mat.use_nodes=True
    bs=shock_mat.node_tree.nodes.get('Principled BSDF')
    if bs:
        bs.inputs['Base Color'].default_value=(1.0,0.58,0.06,1)
        bs.inputs['Emission Color'].default_value=(1.0,0.30,0.02,1)
        bs.inputs['Emission Strength'].default_value=1.8
    shock=[]
    for i in range(6):
        o=bpy.data.objects.get(f'FX_SHOCK_{cid}_{i}')
        if not o:
            bpy.ops.mesh.primitive_cone_add(vertices=10,radius1=0.095,radius2=0.006,depth=0.44)
            o=bpy.context.object; o.name=f'FX_SHOCK_{cid}_{i}'; o.data.materials.append(shock_mat)
            for c in list(o.users_collection): c.objects.unlink(o)
            coll.objects.link(o); o.parent=root
        o.hide_render=True; shock.append(o)
    # Open-mouth cavity (dark comic interior; only shown when the jaw drops).
    mouth_mat=_mat_emission('FX_Mouth_Dark',(0.085,0.010,0.010,1),0.0,0.65)
    mo=bpy.data.objects.get(f'FX_MOUTH_{cid}')
    if not mo:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,radius=1)
        mo=bpy.context.object; mo.name=f'FX_MOUTH_{cid}'; mo.data.materials.append(mouth_mat)
        for c in list(mo.users_collection): c.objects.unlink(mo)
        coll.objects.link(mo); mo.parent=root
        for p in mo.data.polygons: p.use_smooth=True
    mo.hide_render=True
    # Two comic exclamation bars + dots
    punct_mat=_mat_emission('FX_Punct',(1.0,0.14,0.055,1),1.7,0.2)
    punct=[]
    for i in range(2):
        bar=bpy.data.objects.get(f'FX_PUNCT_BAR_{cid}_{i}')
        if not bar:
            bpy.ops.mesh.primitive_cone_add(vertices=12,radius1=0.072,radius2=0.032,depth=0.34)
            bar=bpy.context.object; bar.name=f'FX_PUNCT_BAR_{cid}_{i}'; bar.data.materials.append(punct_mat)
            for c in list(bar.users_collection): c.objects.unlink(bar)
            coll.objects.link(bar); bar.parent=root
        dot=bpy.data.objects.get(f'FX_PUNCT_DOT_{cid}_{i}')
        if not dot:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=18,ring_count=10,radius=1)
            dot=bpy.context.object; dot.name=f'FX_PUNCT_DOT_{cid}_{i}'; dot.data.materials.append(punct_mat)
            for c in list(dot.users_collection): c.objects.unlink(dot)
            coll.objects.link(dot); dot.parent=root
            for p in dot.data.polygons: p.use_smooth=True
        bar.hide_render=True; dot.hide_render=True; punct.append((bar,dot))
    # Lightning bolt polygon (laodun's caught beat)
    bolt_mat=_mat_emission('FX_Bolt',(1.0,0.84,0.20,1),2.2,0.18)
    bo=bpy.data.objects.get(f'FX_BOLT_{cid}')
    if not bo:
        pts=[(-0.10,0.22),(0.10,0.15),(0.02,-0.03),(0.27,-0.11),(0.02,-0.43),(0.09,-0.17),(-0.16,-0.09),(0.02,0.00)]
        verts=[(x,-0.035,z) for x,z in pts]+[(x,0.035,z) for x,z in pts]
        n=len(pts)
        faces=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]
        for i in range(n):
            j=(i+1)%n; faces.append((i,j,n+j,n+i))
        me=bpy.data.meshes.new(f'FX_BOLT_mesh_{cid}'); me.from_pydata(verts,[],faces); me.materials.append(bolt_mat)
        bo=bpy.data.objects.new(f'FX_BOLT_{cid}',me); coll.objects.link(bo); bo.parent=root
    bo.hide_render=True
    mouth_base={'laodun':(0.0,-0.52,1.705),'huniu':(0.0,-0.515,1.745),'houqi':(0.0,-0.495,1.665)}[cid]
    return root,coll,meshes,originals,groups,sweat,shock,mo,punct,bo,Vector(mouth_base)


def reset_pose(root,meshes,originals,sweat,shock,mo,punct,bo):
    for o in meshes:
        if o.name not in originals: continue
        mw,loc,rot,sc=originals[o.name]
        o.matrix_world=mw
        o.location=loc.copy(); o.rotation_euler=rot.copy(); o.scale=sc.copy()
    root.matrix_world=Matrix.Identity(4)
    for o in sweat: o.hide_render=True
    for o in shock: o.hide_render=True
    mo.hide_render=True
    for bar,dot in punct: bar.hide_render=True; dot.hide_render=True
    bo.hide_render=True


def _rot4(rx,ry,rz):
    return Euler((rx,ry,rz),'XYZ').to_matrix().to_4x4()


def _about(p,R):
    return Matrix.Translation(Vector(p)) @ R @ Matrix.Translation(-Vector(p))


def compose_group(group, originals, base_matrix, pivot, rot, offset=(0,0,0), extra_scale=1.0):
    if not group: return
    R=_rot4(*rot)
    M=base_matrix @ _about(pivot,R) @ Matrix.Translation(Vector(offset))
    if extra_scale != 1.0:
        M=M @ Matrix.Diagonal((extra_scale,extra_scale,extra_scale,1.0))
    for o in group:
        if o.name in originals:
            o.matrix_world = M @ originals[o.name][0]


def _face_mesh_subset(meshes,cid,groups):
    pref=PREFIX[cid]
    head=set(o.name for o in groups['head'])
    brows=[o for o in meshes if o.name in head and 'Brow' in o.name]
    lids=[o for o in meshes if o.name in head and 'Upper_Lid' in o.name]
    whites=[o for o in meshes if o.name in head and ('EyeWhite' in o.name or 'Eye_White' in o.name)]
    iris=[o for o in meshes if o.name in head and any(k in o.name for k in ('Iris','Pupil','Catch'))]
    mouths_norm=[o for o in meshes if o.name in head and ('_Mouth' in o.name and 'Muzzle' not in o.name)]
    lips=[o for o in meshes if o.name in head and 'Lower_Lip' in o.name]
    teeth=[o for o in meshes if o.name in head and 'Tooth' in o.name]
    lashes=[o for o in meshes if o.name in head and any(k in o.name for k in ('Lash','Liner'))]
    return brows,lids,whites,iris,mouths_norm,lips,teeth,lashes


def apply_face(meshes,cid,groups,originals,expr,Mhead):
    """Apply expression controls after the rigid pose. Mhead maps rest->world.

    Face parts are transformed as a small local rig anchored to Mhead, so all
    edits naturally follow the head tilt. Large cartoon shapes are supported
    (eyes pop to 1.7x, brows fly, mouth zooms) without breaking the sculpt.
    """
    e=expr or {}
    pref=PREFIX[cid]
    brows,lids,whites,iris,mouths,lips,teeth,lashes=_face_mesh_subset(meshes,cid,groups)
    brow_z=e.get('brow_z',0.0); brow_l=e.get('brow_l',brow_z); brow_r=e.get('brow_r',brow_z)
    brow_rot=e.get('brow_rot',0.0); brow_rot_l=e.get('brow_rot_l',brow_rot); brow_rot_r=e.get('brow_rot_r',-brow_rot)
    brow_sx=e.get('brow_sx',1.0); brow_sz=e.get('brow_sz',1.0)
    eye_open=e.get('eye_open',0.0); eye_sx=e.get('eye_sx',0.0); eye_sz=e.get('eye_sz',0.0)
    eye_dx=e.get('eye_x',0.0); eye_dy=e.get('eye_y',0.0)
    eye_l_dx=e.get('eye_l_dx',eye_dx); eye_r_dx=e.get('eye_r_dx',eye_dx)
    eye_l_dy=e.get('eye_l_dy',eye_dy); eye_r_dy=e.get('eye_r_dy',eye_dy)
    eye_rot=e.get('eye_rot',0.0)
    mouth_x=e.get('mouth_x',1.0); mouth_z=e.get('mouth_z',1.0)
    mouth_dz=e.get('mouth_dz',0.0); mouth_dx=e.get('mouth_dx',0.0)
    mouth_rot=e.get('mouth_rot',0.0)
    mouth_open=e.get('mouth_open',0.0)
    cheek_s=e.get('cheek_s',1.0)

    for b in brows:
        lx=b.name.startswith(pref+'L_')
        dz=(brow_l if lx else brow_r)
        b.location.z += dz
        b.location.x += (-0.025 if lx else 0.025)*(e.get('brow_in',0.0))
        b.scale.x *= brow_sx; b.scale.z *= brow_sz
        # rotate each brow around own origin in face plane; authored for outer-up surprise / inner-down glare
        b.rotation_euler.y += (brow_rot_l if lx else brow_rot_r)
        b.rotation_euler.x += e.get('brow_pitch',0.0)

    for w in whites:
        lx=w.name.find('L_')!=-1 and w.name.find('R_')==-1
        w.scale.z *= max(0.22,1.0-0.28*eye_open+0.32*eye_sz)
        w.scale.x *= 1.0+eye_sx
    for o in iris:
        lx = ('_L_' in o.name and ('_R_' not in o.name)) or o.name.startswith(pref+'L_')
        dx=eye_l_dx if lx else eye_r_dx; dy=eye_l_dy if lx else eye_r_dy
        o.location.x += dx
        o.location.z += dy
        # follow slight eye rotation while darting
        o.rotation_euler.y += (eye_rot if lx else -eye_rot)
    for l in lids:
        l.location.z += -eye_open*0.060 + 0.055*eye_sz
        l.scale.z *= max(0.22,1.0-0.68*eye_open+0.20*eye_sz)
        l.scale.x *= 1.0+0.55*eye_sx
        l.location.x += (-0.018 if 'L_' in l.name else 0.018)*max(0,eye_open)
    for l in lashes:
        l.location.z += -eye_open*0.035 + 0.045*eye_sz
    for m in mouths:
        m.scale.x *= mouth_x; m.scale.z *= max(0.3,mouth_z*(1.0-0.10*eye_sx))
        m.location.z += mouth_dz + mouth_open*0.030
        m.location.x += mouth_dx
        m.rotation_euler.y += mouth_rot
    for m in lips:
        m.scale.x *= mouth_x*(1.0-0.15*mouth_open); m.scale.z *= max(0.25,mouth_z)
        m.location.z += mouth_dz - mouth_open*0.105
        m.location.x += mouth_dx
        m.rotation_euler.y += mouth_rot*0.6
    for t in teeth:
        if e.get('tooth_out',0):
            t.location.z += e['tooth_out']*0.035
    # cheeks / muzzle puff (cartoon cheek squeeze or puff)
    if abs(cheek_s-1.0)>0.001:
        for o in meshes:
            if o.name in set(x.name for x in groups['head']) and ('Cheek' in o.name or 'Whisker' in o.name):
                o.scale.x *= cheek_s; o.scale.z *= (2.0-cheek_s)
    return


def _mat_edit_world(o,baseM,pivot,rot,offset=(0,0,0),scale=(1,1,1)):
    """Transform object's rest matrix by a local action about a rest-space pivot."""
    R=_rot4(*rot)
    S=Matrix.Diagonal((scale[0],scale[1],scale[2],1.0))
    o.matrix_world = baseM @ Matrix.Translation(Vector(offset)) @ _about(pivot,R) @ Matrix.Translation(-Vector(pivot)) @ S @ o.matrix_world


def apply_pose(cid,root,coll,meshes,originals,groups,sweat,shock,mo,punct,bo,mouth_base,state,idx,frames,is_intro=False,is_sig=False):
    if state in ('idle','smug','nervous','celebrate'):
        u=idx/max(1,frames)
    else:
        u=idx/max(1,frames-1)
    if state=='punished':
        u=idx/3.0 if is_intro else idx/4.0
    pw=pose_library.pose_weights(cid,state,u,idx,frames,is_intro=is_intro,is_sig=is_sig)
    piv=pose_library.PIVOTS[cid]
    root_m=Vector(pw.get('root',(0,0,0))); body_rot=pw.get('body',(0,0,0)); head_rot=pw.get('head',(0,0,0))
    hip=Vector(piv['hip']); neck=Vector(piv['neck'])
    # silent full-rig root transform; optional signature spin rotates the whole actor in the screen plane
    spin=float(pw.get('spin',0.0))
    if abs(spin)>0.0001:
        Mroot=Matrix.Translation(root_m) @ _about((0.0,0.0,1.15),(0.0,spin,0.0)) @ _about(hip,_rot4(*body_rot))
    else:
        Mroot=Matrix.Translation(root_m) @ _about(hip,_rot4(*body_rot))
    # Torso / outfit / boots inherit the root + body pivot transform.
    compose_group(groups['core'],originals,Mroot,(0,0,0),(0,0,0))
    # Tail gets an independent follow-through curve.
    tailrot=pw.get('tail',(0,0,0))
    if groups.get('tail'):
        compose_group(groups['tail'],originals,Mroot,pose_library.PIVOTS[cid].get('tail',hip),tailrot)
    # Head (neck pivot) and arms (shoulder pivots) all inherit the torso
    Mhead=Mroot @ _about(neck,_rot4(*head_rot))
    compose_group(groups['head'],originals,Mhead,neck,(0,0,0))
    arm_l=pw.get('arm_l',(0,0,0)); arm_r=pw.get('arm_r',(0,0,0))
    ML=Mroot @ _about(SHOULDER[cid]['L'],_rot4(*arm_l))
    MR=Mroot @ _about(SHOULDER[cid]['R'],_rot4(*arm_r))
    compose_group(groups['arm_L'],originals,Mroot,SHOULDER[cid]['L'],arm_l,offset=pw.get('arm_l_off',(0,0,0)))
    compose_group(groups['arm_R'],originals,Mroot,SHOULDER[cid]['R'],arm_r,offset=pw.get('arm_r_off',(0,0,0)))
    # Props / hands belong to their arm chain, plus independent action for comedy
    propL=groups['prop_L']; propR=groups['prop_R']
    prop_lift=Vector(pw.get('prop_lift',(0,0,0))) if isinstance(pw.get('prop_lift',0),(tuple,list,Vector)) else Vector((0,0,pw.get('prop_lift',0.0)))
    prop_shake=pw.get('prop_shake',0.0); prop_rot=pw.get('prop_rot',(0,0,0))
    for p in propL:
        if p.name in originals:
            p.matrix_world = ML @ originals[p.name][0]
    for p in propR:
        if p.name in originals:
            p.matrix_world = MR @ originals[p.name][0]
    # subtle secondary wobble of props at their original rest centroids
    if propR:
        pv=sum((originals[o.name][0].translation for o in propR if o.name in originals),Vector((0,0,0)))/max(1,len(propR))
        compose_group(propR,originals,MR,pv,(prop_rot[0],prop_rot[1]+prop_shake*0.45,prop_rot[2]+prop_shake*0.30),prop_lift)
    if propL and (any(abs(x)>0.001 for x in prop_lift) or prop_shake):
        pv=sum((originals[o.name][0].translation for o in propL if o.name in originals),Vector((0,0,0)))/max(1,len(propL))
        compose_group(propL,originals,ML,pv,(prop_rot[0],prop_rot[1]-prop_shake*0.22,prop_rot[2]),prop_lift*0.65)
    # Face controls in posed space
    apply_face(meshes,cid,groups,originals,pw.get('expr',{}),Mhead)
    # Dark mouth interior, layered over the mouth plane, follows posed head
    mouth_open=float(pw.get('expr',{}).get('mouth_open',0.0))
    if mouth_open>0.015:
        mo.hide_render=False
        local_m=mouth_base+Vector((pw.get('expr',{}).get('mouth_dx',0.0)*0.4,-0.055,-0.025))
        Mp=Mhead @ Matrix.Translation(local_m)
        mo.matrix_world=Mp @ Matrix.Diagonal((0.085+0.045*mouth_open,0.018,0.040+0.062*mouth_open,1.0))
    # Sweat: seven glossy drops shooting from temples; any leftover drops render by the remaining factor.
    sw_amt=float(pw.get('sweat',0.0))
    if sw_amt>0.02:
        for i,o in enumerate(sweat):
            # first 4-5 drops based on intensity; last ones only during peak panic
            if i>=4 and sw_amt<0.72: break
            o.hide_render=False
            side=-1 if i%2==0 else 1
            phase=(u*1.9+i*0.19)%1.0
            local=Vector((0.43*side+0.06*math.sin(i*2.3),-0.36,2.08 if cid!='houqi' else 1.96))
            anchor=Mhead @ local
            drop_scale=(0.031+0.014*sw_amt)*(1.0-0.18*phase)
            o.matrix_world=Mhead @ Matrix.Translation(local+Vector((0.09*side+0.035*math.sin(13*u+i*2.1),-0.035,-0.28*phase))) @ Euler((0,0,0.40*side),'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((drop_scale*0.78,drop_scale*0.78,drop_scale*1.6,1.0))
    # Shock spikes: arc behind the crown, huge on caught beat
    shock_amt=float(pw.get('shock',0.0))
    if shock_amt>0.02:
        for i,o in enumerate(shock):
            ang=(-0.92,-0.46,0.0,0.46,0.92,1.32)[i]
            if i==4 and shock_amt<0.65: continue
            # spike local axis is +Z; place pointing outward from crown
            base_local=Vector((0.38*math.sin(ang),0.16,2.12 if cid!='houqi' else 2.00))
            o.hide_render=False
            sc=(0.56+0.22*shock_amt)*(0.86+0.14*math.cos(i*1.7))
            Mpop=Mhead @ Matrix.Translation(base_local) @ Euler((0,ang,0),'XYZ').to_matrix().to_4x4() @ Matrix.Translation((0,0,0.22)) @ Matrix.Diagonal((sc,sc,sc*0.9,1.0))
            o.matrix_world=Mpop
    # Red exclamation punctuation above outer temple on snapped / panic beats
    pa=float(pw.get('punct',0.0))
    if pa>0.02:
        for i,(bar,dot) in enumerate(punct):
            side=1 if i==0 else -1
            base_local=Vector((0.55*side,-0.05,2.12 if cid!='houqi' else 2.01))
            sc=(0.62+0.34*pa)*(1.0 if i==0 else 0.72)
            tilt=0.22*side
            Mb=Mhead @ Matrix.Translation(base_local+Vector((0,0,0.24+0.06*math.sin(7*u+i)))) @ Euler((0,tilt,0),'XYZ').to_matrix().to_4x4()
            bar.hide_render=False; dot.hide_render=False
            bar.matrix_world=Mb @ Matrix.Translation((0,0,0.07)) @ Matrix.Diagonal((sc,sc,sc,1.0))
            dot.matrix_world=Mb @ Matrix.Translation((0,0,-0.155*sc)) @ Matrix.Diagonal((0.07*sc,0.055*sc,0.09*sc,1.0)) @ Euler((0,0,0),'XYZ').to_matrix().to_4x4()
    # Lightning flash for laodun's thunderstruck beats
    bolt_amt=float(pw.get('bolt',0.0))
    if bolt_amt>0.02:
        bo.hide_render=False
        local=Vector((-0.68,-0.12,2.06))
        if cid=='huniu': local=Vector((0.66,-0.10,2.04))
        if cid=='houqi': local=Vector((0.58,-0.12,1.95))
        bs=(0.95+0.6*bolt_amt)
        bo.matrix_world=Mhead @ Matrix.Translation(local+Vector((0.0,0.0,0.08*math.sin(9*u)))) @ Euler((0,0.25+0.12*math.sin(5*u),0.15),'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((bs,bs,bs,1.0))


CURRENT_RIG=None
CURRENT_CAM=None

def prepare_scene(cid):
    """Set a tight three-quarter portrait camera and transparent render settings."""
    global CURRENT_CAM
    scene=bpy.context.scene
    cam=scene.camera
    cfg=CAMERA[cid]
    if cam is None:
        cam_data=bpy.data.cameras.new('PERF_CAM'); cam=bpy.data.objects.new('PERF_CAM',cam_data); scene.collection.objects.link(cam); scene.camera=cam
    cam.location=Vector(cfg['loc'])
    d=Vector(cfg['target'])-cam.location
    cam.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
    cam.data.lens=cfg['lens']; cam.data.sensor_width=36.0
    CURRENT_CAM=(Vector(cfg['loc']),Vector(cfg['target']),cfg['lens'])
    scene.render.engine='BLENDER_EEVEE'
    scene.render.resolution_x=384; scene.render.resolution_y=480; scene.render.resolution_percentage=100
    scene.render.film_transparent=True
    scene.render.image_settings.file_format='PNG'; scene.render.image_settings.color_mode='RGBA'
    scene.render.image_settings.color_depth='8'
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.view_settings.exposure=0.25
    if hasattr(scene,'eevee') and hasattr(scene.eevee,'taa_render_samples'):
        try: scene.eevee.taa_render_samples=24
        except Exception: pass
    # world softly lights the set; transparent background lets game art show through.
    if scene.world:
        scene.world.color=(0.08,0.07,0.06)


def render_frames(cid,state,outdir,prefix_name,frames,fps,is_intro=False,is_sig=False):
    os.makedirs(outdir,exist_ok=True)
    scene=bpy.context.scene; cam=scene.camera
    base_loc,base_target,base_lens=CURRENT_CAM
    # per-state cinematic push/pull so each performance has its own energy
    push={'idle':0.35,'smug':0.58,'nervous':0.52,'breakdown':0.30,'punished':0.02,'celebrate':0.50,'signature':0.42}[state]
    loc=base_loc+(base_target-base_loc).normalized()*push
    cam.location=loc
    cam.rotation_euler=(base_target- loc).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=base_lens + (2.0 if state in ('smug','breakdown','signature','nervous') else 0.0)
    for idx in range(frames):
        root,coll,meshes,originals,groups,sweat,shock,mo,punct,bo,mouth_base=CURRENT_RIG
        reset_pose(root,meshes,originals,sweat,shock,mo,punct,bo)
        apply_pose(cid,root,coll,meshes,originals,groups,sweat,shock,mo,punct,bo,mouth_base,state,idx,frames,is_intro=is_intro,is_sig=is_sig)
        tmp_path=os.path.join(TMP,f'{cid}_{state}_{prefix_name}_{idx:02d}.png')
        scene.render.filepath=tmp_path
        bpy.ops.render.render(write_still=True)
        out=os.path.join(outdir,f'{prefix_name}_{idx:02d}.webp')
        subprocess.run(['cwebp','-quiet','-q','88','-alpha_q','100',tmp_path,'-o',out],check=True)
    print(f'RENDERED {cid} {state} frames={frames} -> {outdir}')


def _preview_indices(frames,count):
    return [round(i*(frames-1)/(count-1)) for i in range(count)]


def _unused_make_preview(cid,state,frame_paths,out_prefix):
    """Build a 5x2 contact sheet and a 2s looping mp4 preview from rendered WebPs."""
    from PIL import Image, ImageDraw, ImageFont
    prev=os.path.join(ROOT,'previews'); os.makedirs(prev,exist_ok=True)
    imgs=[Image.open(p).convert('RGBA') for p in frame_paths]
    W,H=384,480
    cols,rows=5,2; pad=18; head=34
    sheet=Image.new('RGB',(cols*(W+pad)+pad,rows*(H+head+pad)+pad),(21,12,10))
    draw=ImageDraw.Draw(sheet)
    font=None
    for f in ('/System/Library/Fonts/Supplemental/Arial Bold.ttf','/System/Library/Fonts/Helvetica.ttc'):
        if os.path.exists(f):
            try: font=ImageFont.truetype(f,18); break
            except Exception: pass
    for k,im in enumerate(imgs):
        x=pad+(k%cols)*(W+pad); y=pad+(k//cols)*(H+head+pad)
        # warm vignette tile so transparent silhouettes read like the in-game stage
        tile=Image.new('RGBA',(W,H),(37,18,15,255)); td=ImageDraw.Draw(tile)
        for yy in range(H):
            a=int(255*(1-yy/(H*1.6))); td.line([(0,yy),(W,yy)],fill=(42+a//7,18,15,255))
        tile.alpha_composite(im)
        sheet.paste(tile.convert('RGB'),(x,y+head))
        draw.text((x+8,y+4),f'{cid.upper()}  {state.upper()}  {k+1:02d}/{len(imgs):02d}',fill=(236,199,128),font=font)
    sheet_path=os.path.join(prev,f'{out_prefix}_contact_sheet.png'); sheet.save(sheet_path)
    # 2 second sample: 10 sampled keys at 200ms each, ease duplicated to ~5fps for a smooth storyboard feel
    tmpvid=os.path.join(TMP,'_vid_'+out_prefix); shutil.rmtree(tmpvid,ignore_errors=True); os.makedirs(tmpvid)
    keys=_preview_indices(len(imgs),10)
    out_frames=30
    for k in range(out_frames):
        src=imgs[keys[min(9,int(k*10/out_frames))]]
        bg=Image.new('RGBA',(W,H),(27,14,12,255)); bd=ImageDraw.Draw(bg)
        for yy in range(H):
            bd.line([(0,yy),(W,yy)],fill=(30+int(18*(1-yy/H)),15,13,255))
        # soft stage spotlight disc
        spot=Image.new('RGBA',(W,H),(0,0,0,0)); sd=ImageDraw.Draw(spot)
        sd.ellipse((38,72,346,438),fill=(255,172,84,42)); bg.alpha_composite(spot)
        bg.alpha_composite(src)
        bg.convert('RGB').save(os.path.join(tmpvid,f'f_{k:03d}.png'))
    mp4=os.path.join(prev,f'{out_prefix}_2s.mp4')
    subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate','15','-i',os.path.join(tmpvid,'f_%03d.png'),
                    '-vf','scale=384:480','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',mp4],check=False)
    print('PREVIEW',sheet_path,mp4)


def _glob_state(cid,state):
    d=os.path.join(GAMES,'assets','characters',cid,state)
    if state=='punished':
        return sorted(os.path.join(d,f) for f in os.listdir(d) if f.endswith('.webp'))
    return sorted(os.path.join(d,f) for f in os.listdir(d) if f.startswith('frame_') and f.endswith('.webp'))


def main():
    global CURRENT_RIG
    targets=os.environ.get('ZODIAC_TARGET','all'); only=[x for x in os.environ.get('ZODIAC_ONLY','').split(',') if x]
    cids=('laodun','huniu','houqi') if targets=='all' else tuple(targets.split(','))
    for cid in cids:
        blend=os.path.join(ROOT,cid,f'{cid}.blend')
        bpy.ops.wm.open_mainfile(filepath=blend)
        CURRENT_RIG=setup_rig(cid)
        prepare_scene(cid)
        char=CHARS[cid]
        for state in ('idle','smug','nervous','breakdown','punished','celebrate'):
            if only and state not in only: continue
            st=char['states'][state]
            outdir=os.path.join(GAMES,'assets','characters',cid,state)
            if state=='punished':
                render_frames(cid,state,outdir,'intro',st['introFrames'],st['fps'],is_intro=True)
                render_frames(cid,state,outdir,'loop',st['frames'],st['fps'],is_intro=False)
            else:
                render_frames(cid,state,outdir,'frame',st['frames'],st['fps'])
            # previews are built separately by make_performance_previews.py (system Python has Pillow)
        sig=char['signature']
        if not only or 'signature' in only:
            sigdir=os.path.join(GAMES,'assets','characters',cid,'signature',sig['id'])
            render_frames(cid,'signature',sigdir,'frame',sig['frames'],sig['fps'],is_sig=True)
        print(f'CHARACTER_ALL_DONE {cid}')

if __name__=='__main__': main()
