"""Readable, second-pass acting poses for the Zodiac cast.

Values are deliberately large: phone avatars are only ~96px in the in-game
layout, so every beat must sell its emotion from silhouette + face together.
Coordinates are radians / world metres; the meshes face -Y and +X is screen
left from the camera (so character-right = -X, character-left = +X).

Each performance is a hand-keyed storyboard over the manifest frame counts:
  laodun breakdown:  嘴硬 -> 雷劈僵住 -> 冷汗乱瞟 -> 铜锣抖 -> 塌肩摊手认栽
  huniu breakdown:   叉腰大笑 -> 发现抓错 -> 僵住 -> 汗如雨下 -> 缩肩强笑
  houqi breakdown:   摊手否认 -> 眼珠乱转 -> 托盘发抖 -> 缩头蹲低想钻桌
"""
import math
from mathutils import Vector

GROUPS = {
    'laodun': {
        'arm_L': ('L_L_Shoulder','L_L_UpperArm','L_L_Forearm','L_L_Elbow','L_L_Cuff'),
        'arm_R': ('L_R_Shoulder','L_R_UpperArm','L_R_Forearm','L_R_Elbow','L_R_Cuff'),
        'prop_R': ('L_Mallet','L_R_Hand','L_R_Finger','L_R_Thumb'),
        'prop_L': ('L_Gong','L_L_Hand','L_L_Finger','L_L_Thumb'),
    },
    'huniu': {
        'arm_L': ('H_L_Shoulder','H_L_UpperArm','H_L_Forearm','H_L_Elbow','H_L_Cuff'),
        'arm_R': ('H_R_Shoulder','H_R_UpperArm','H_R_Forearm','H_R_Elbow','H_R_Cuff'),
        'prop_R': ('H_WinePot','H_R_Hand','H_R_Finger','H_R_Thumb'),
        'prop_L': ('H_Abacus','H_L_Hand','H_L_Finger'),
    },
    'houqi': {
        'arm_L': ('Q_L_Shoulder','Q_L_UpperArm','Q_L_Forearm','Q_L_Elbow','Q_L_Cuff'),
        'arm_R': ('Q_R_Shoulder','Q_R_UpperArm','Q_R_Forearm','Q_R_Elbow','Q_R_Cuff'),
        'prop_R': ('Q_Tray','Q_Bowl','Q_R_Hand','Q_R_Finger','Q_R_Thumb'),
        'prop_L': ('Q_L_Hand','Q_L_Finger'),
    },
}

PIVOTS = {
    'laodun': {'neck': (0,-0.04,1.57), 'chest': (0,0,1.15), 'hip': (0,0,0.80), 'tail': (0.34,0.42,0.66)},
    'huniu': {'neck': (0,-0.04,1.64), 'chest': (0,0,1.17), 'hip': (0,0,0.82), 'tail': (0.36,0.42,0.70)},
    'houqi': {'neck': (0,-0.04,1.47), 'chest': (0,0,1.04), 'hip': (0,0,0.78), 'tail': (0.46,0.24,1.06)},
}

def _prefix(cid): return {'laodun':'L_','huniu':'H_','houqi':'Q_'}[cid]

def _matches(name, tokens):
    return any(name == t or name.startswith(t + '_') or name.startswith(t + '.') or name.startswith(t + '0') for t in tokens)

def find_group(meshes, cid, group):
    toks = GROUPS[cid].get(group, ())
    return [o for o in meshes if o.name.startswith(_prefix(cid)) and _matches(o.name, toks)]

def _lerp(a,b,t):
    if isinstance(a,(tuple,list,Vector)):
        return tuple(float(a[i])+(float(b[i])-float(a[i]))*t for i in range(len(a)))
    return float(a)+(float(b)-float(a))*t

def _mix(a,b,t):
    """Blend two pose dicts (numbers and XYZ triplets); expr keys blend too."""
    out={}
    for k in ('root','body','head','arm_l','arm_r','arm_l_off','arm_r_off','prop_lift','prop_rot','tail','spin'):
        if k in a or k in b:
            va=a.get(k, (0,0,0) if k not in ('spin',) else 0.0)
            vb=b.get(k, (0,0,0) if k not in ('spin',) else 0.0)
            out[k]=_lerp(va,vb,t)
    for k in ('sweat','shock','punct','bolt','prop_shake'):
        if k in a or k in b: out[k]=_lerp(a.get(k,0.0),b.get(k,0.0),t)
    ea=a.get('expr',{}); eb=b.get('expr',{})
    ex={}
    for k in set(ea)|set(eb):
        ex[k]=_lerp(ea.get(k, 1.0 if k in ('mouth_x','mouth_z','brow_sx','brow_sz','cheek_s') else 0.0),
                    eb.get(k, 1.0 if k in ('mouth_x','mouth_z','brow_sx','brow_sz','cheek_s') else 0.0), t)
    out['expr']=ex
    return out

def _frame(*keys):
    """keys = [(at, pose), ...], at in 0..1; returns pose at u with eased interpolation."""
    keys=sorted(keys,key=lambda kv:kv[0])
    for i in range(len(keys)-1):
        t0,p0=keys[i]; t1,p1=keys[i+1]
        if t0<=u0<=t1:
            tt=(u0-t0)/max(1e-6,t1-t0)
            tt=tt*tt*(3-2*tt)
            return _mix(p0,p1,tt)
    return keys[-1][1]

def _expr(base=None,**kw):
    out=dict(base or {}); out.update(kw); return out

def pose_weights(cid, state, u, idx, frames, is_intro=False, is_sig=False):
    global u0
    u=max(0.0,min(1.0,float(u))); u0=u
    return _state_pose(cid,state,u,idx,frames,is_intro,is_sig)

def _state_pose(cid, state, u, idx, frames, is_intro=False, is_sig=False):
    s=math.sin(2*math.pi*u); c=math.cos(2*math.pi*u)
    # neutral face used as fallback
    NE=_expr(brow_l=0.0,brow_r=0.0,brow_rot_l=0.0,brow_rot_r=0.0,eye_open=0.10,eye_sx=0.0,eye_sz=0.0,
             eye_x=0.0,eye_y=0.0,mouth_x=1.0,mouth_z=1.0,mouth_open=0.0,brow_sx=1.0,brow_sz=1.0,cheek_s=1.0)

    if state=='idle':
        b=math.sin(2*math.pi*u)
        return dict(root=(0.015*b,0,0.022*b), body=(0.0,0.022*b,0.0), head=(0.025*math.sin(2*math.pi*u+0.4),0.06*b,0.055*b),
                    arm_l=(0.0,0.085+0.04*b,0.06), arm_r=(0.0,-0.06-0.04*b,0.06),
                    expr=_expr(NE,brow_z=0.015+0.02*(1 if idx%4==2 else 0),eye_open=0.08+0.12*(1 if idx%4==2 else 0),mouth_x=1.0+0.02*b),
                    tail=(0.15*b,0.28*b,0.0), sweat=0.0, shock=0.0, punct=0.0, bolt=0.0, prop_shake=0.02*b)

    if state=='smug':
        if cid=='laodun':
            # Chest out, chin high, gong canted like a shield, mallet wagging
            return dict(root=(0.035*c,0,0.025+0.025*s), body=(-0.10,0.06+0.07*s,-0.08), head=(-0.20,0.14*s,0.12*c),
                        arm_l=(0.0,0.22+0.06*s,0.16), arm_r=(-0.16,0.34+0.14*c,0.32+0.10*s),
                        expr=_expr(NE,brow_l=0.10,brow_r=0.12,brow_rot_l=0.22,brow_rot_r=-0.30,brow_sz=0.85,eye_open=0.58,eye_x=0.06,
                                   mouth_x=1.22,mouth_z=0.72,mouth_dz=0.015,mouth_rot=-0.12),
                        tail=(0.2*s,0.35*c,0.0), sweat=0.0, shock=0.0, punct=0.0, bolt=0.0, prop_shake=0.08*c)
        if cid=='huniu':
            # Fist on hip, fuaxe/laugh head tipped back, wine pot thrust out
            return dict(root=(-0.055*c,0,0.035+0.04*s), body=(-0.16,0.10+0.08*s,0.10), head=(-0.34,0.18*s,-0.16+0.08*c),
                        arm_l=(0.20,0.78+0.06*s,0.38), arm_r=(-0.24,0.40+0.14*c,0.46+0.10*s), arm_l_off=(0,0,0.04),
                        expr=_expr(NE,brow_l=0.11,brow_r=0.13,brow_rot_l=0.25,brow_rot_r=-0.34,eye_open=0.64,eye_sx=0.10,
                                   mouth_x=1.36,mouth_z=1.08,mouth_open=0.44,mouth_dz=0.025),
                        tail=(0.35*s,0.55*c,0.0), sweat=0.0, shock=0.0, punct=0.0, bolt=0.0, prop_shake=0.12*c)
        # houqi: tiptoe bow, tray flourish, cheeky squint + finger-gun nod
        return dict(root=(0.045*s,0,0.045+0.055*abs(s)), body=(0.12*s,0.16*s,0.14*c), head=(-0.16,0.16*s,0.20*c),
                    arm_l=(-0.22,0.52+0.18*c,0.58), arm_r=(-0.18,0.36+0.20*c,0.46+0.12*s),
                    expr=_expr(NE,brow_l=0.12,brow_r=0.05,brow_rot_l=0.26,brow_rot_r=-0.12,eye_open=0.50,eye_sx=0.08,eye_x=0.06,
                               mouth_x=1.30,mouth_z=0.80,mouth_rot=0.18),
                    tail=(0.0,0.65*s,0.25*c), sweat=0.0, shock=0.0, punct=0.0, bolt=0.0, prop_shake=0.18*c)

    if state=='nervous':
        j=1 if idx%2==0 else -1
        if cid=='laodun':
            return dict(root=(0.035*j,0,-0.07), body=(0.05*j,0.06,-0.04*j), head=(0.06,0.10*j,-0.14*j),
                        arm_l=(0.0,0.14+0.10*j,0.18), arm_r=(-0.08,0.18-0.08*j,0.22), prop_lift=(0,0,0.05),
                        expr=_expr(NE,brow_l=0.06,brow_r=0.12,brow_rot_l=-0.18,brow_rot_r=0.24,brow_sx=0.90,
                                   eye_open=0.46,eye_x=0.12*j,eye_y=0.05,eye_l_dx=0.12*j,eye_r_dx=0.12*j,eye_sz=-0.08,
                                   mouth_x=0.72,mouth_z=0.74,mouth_dz=-0.02), sweat=0.55, shock=0.10, punct=0.35, bolt=0.0, prop_shake=0.28*j)
        if cid=='huniu':
            return dict(root=(0.025*j,0,-0.045), body=(0.03*j,0.03,0.04*j), head=(0.07,-0.10*j,0.15*j),
                        arm_l=(0.20,0.68,0.25), arm_r=(-0.16,0.20+0.08*j,0.38), prop_lift=(0,0,0.06),
                        expr=_expr(NE,brow_l=0.10,brow_r=0.05,brow_rot_l=-0.22,brow_rot_r=0.18,eye_open=0.50,eye_x=0.10*j,eye_y=0.04,eye_sz=-0.05,
                                   mouth_x=0.85,mouth_z=0.82,mouth_dz=-0.025,mouth_rot=0.08*j), sweat=0.55, shock=0.08, punct=0.38, bolt=0.0, prop_shake=0.30*j)
        return dict(root=(0.045*j,0,-0.05), body=(0.09*j,0.10*j,0.10*j), head=(0.05,0.15*j,-0.12*j),
                    arm_l=(-0.28,0.30+0.10*j,0.55+0.1*j), arm_r=(-0.30,-0.5-0.08*j,0.45+0.10*j), prop_lift=(0,0,0.05),
                    expr=_expr(NE,brow_l=0.10,brow_r=0.12,brow_rot_l=-0.16,brow_rot_r=0.20,eye_open=0.45,eye_x=0.14*j,eye_y=0.04,eye_sz=0.05,
                               mouth_x=0.72,mouth_z=0.85,mouth_dz=-0.03,mouth_rot=0.14*j), tail=(0.0,0.55*j,0.2*j),
                    sweat=0.65, shock=0.08, punct=0.42, bolt=0.0, prop_shake=0.40*j)

    if state=='breakdown':
        if cid=='laodun':
            P0=dict(root=(0.02,0,0.06), body=(-0.10,-0.03,-0.13), head=(-0.22,0.12,0.24),
                    arm_l=(-0.12,0.40,0.62), arm_r=(-0.12,0.32,0.24), prop_lift=(0,0,0.08),
                    expr=_expr(NE,brow_l=0.12,brow_r=0.14,brow_rot_l=0.30,brow_rot_r=-0.40,brow_sz=0.82,eye_open=0.56,eye_sx=0.08,eye_x=0.06,
                               mouth_x=1.28,mouth_z=0.56,mouth_rot=-0.24), tail=(0.10,0.20,0.0), sweat=0.0,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.06)
            P1=dict(root=(0.0,0.12,0.15), body=(-0.24,-0.06,0.10), head=(-0.34,0.14,0.26),
                    arm_l=(-0.52,0.40,0.96), arm_r=(-0.46,0.38,1.02), prop_lift=(0.18,0.0,0.46), prop_rot=(0.2,0,0.35),
                    expr=_expr(NE,brow_l=0.22,brow_r=0.22,brow_rot_l=0.06,brow_rot_r=-0.08,brow_sx=0.78,brow_sz=1.30,eye_open=0.95,eye_sx=0.55,eye_sz=0.72,
                               mouth_x=1.10,mouth_z=1.90,mouth_open=1.15,mouth_dz=-0.04), tail=(0.2,-0.1,0.35),
                    sweat=0.15, shock=1.0, punct=1.0, bolt=1.0, prop_shake=0.18)
            P2=dict(root=(0.16,-0.02,0.01), body=(0.06,0.10,0.10), head=(0.06,0.28,-0.24),
                    arm_l=(0.12,0.42+0.1,0.40), arm_r=(-0.20,0.10,0.55), prop_lift=(0.05,0.0,0.18),
                    expr=_expr(NE,brow_l=0.18,brow_r=0.04,brow_rot_l=-0.28,brow_rot_r=0.42,brow_sz=1.1,eye_open=0.40,eye_x=0.17,eye_y=0.04,eye_l_dx=-0.10,eye_r_dx=-0.12,
                               mouth_x=1.10,mouth_z=1.20,mouth_open=0.62,mouth_rot=0.25), tail=(0.0,0.55,-0.2),
                    sweat=1.0, shock=0.70, punct=0.85, bolt=0.55, prop_shake=0.34)
            P3=dict(root=(0.06,-0.04,-0.10), body=(0.08,0.18,0.14), head=(-0.10,0.08,-0.34),
                    arm_l=(0.16,0.42+0.10,0.35), arm_r=(-0.22,0.12,0.48), prop_lift=(0.08,0.0,0.02), prop_rot=(0.1,0,0.1),
                    expr=_expr(NE,brow_l=0.12,brow_r=0.02,brow_rot_l=-0.34,brow_rot_r=0.46,eye_open=0.34,eye_x=0.17,eye_y=0.05,eye_sz=-0.04,
                               mouth_x=1.18,mouth_z=1.18,mouth_open=0.60,mouth_rot=-0.22), tail=(0.1,0.28,0.2),
                    sweat=1.0, shock=0.36, punct=0.55, bolt=0.25, prop_shake=0.62)
            P4=dict(root=(-0.08,-0.06,-0.19), body=(-0.15,0.18,-0.16), head=(0.24,-0.06,0.48),
                    arm_l=(0.18,0.35,0.48), arm_r=(-0.20,0.16,0.52), prop_lift=(-0.08,0.0,-0.10),
                    expr=_expr(NE,brow_l=0.14,brow_r=0.02,brow_rot_l=-0.36,brow_rot_r=0.48,eye_open=0.22,eye_x=-0.17,eye_y=0.03,
                               mouth_x=1.12,mouth_z=1.10,mouth_open=0.55,mouth_rot=0.28), tail=(-0.1,-0.3,0.2),
                    sweat=1.0, shock=0.22, punct=0.32, bolt=0.0, prop_shake=0.72)
            P5=dict(root=(-0.06,-0.06,-0.31), body=(0.16,0.28,0.24), head=(0.34,0.08,0.40),
                    arm_l=(0.26,0.66,0.78), arm_r=(-0.28,0.20,0.64), prop_lift=(-0.05,0.0,-0.26), prop_rot=(0.15,0.15,0.0),
                    expr=_expr(NE,brow_l=0.16,brow_r=0.03,brow_rot_l=-0.36,brow_rot_r=0.45,eye_open=0.28,eye_x=-0.12,eye_y=-0.02,eye_sx=0.15,
                               mouth_x=1.32,mouth_z=1.36,mouth_open=0.78,mouth_dz=-0.025), tail=(0.1,0.4,0.2),
                    sweat=1.0, shock=0.10, punct=0.30, bolt=0.0, prop_shake=0.50)
            P6=dict(root=(0.08,-0.08,-0.40), body=(-0.18,0.32,-0.22), head=(-0.12,0.06,-0.44),
                    arm_l=(0.21,0.72,-0.44), arm_r=(-0.18,0.50,-0.28), prop_lift=(0.02,0.0,-0.10),
                    expr=_expr(NE,brow_l=0.17,brow_r=0.07,brow_rot_l=-0.38,brow_rot_r=0.32,eye_open=0.22,eye_x=0.12,eye_y=-0.06,
                               mouth_x=1.24,mouth_z=0.40,mouth_dz=-0.045,mouth_rot=-0.17), tail=(0.12,0.2,0.2),
                    sweat=0.70, shock=0.0, punct=0.0, bolt=0.0, prop_shake=0.10)
            P7=dict(root=(0.0,-0.08,-0.32), body=(0.05,0.20,0.10), head=(0.32,-0.08,0.28),
                    arm_l=(-0.48,0.76,1.06), arm_r=(0.30,0.74,0.98), prop_lift=(0.06,0.0,-0.12), prop_rot=(0.1,0.0,-0.15),
                    expr=_expr(NE,brow_l=0.13,brow_r=0.12,brow_rot_l=-0.26,brow_rot_r=-0.26,eye_open=0.18,eye_sx=0.05,eye_x=0.0,eye_y=-0.03,
                               mouth_x=1.12,mouth_z=0.86,mouth_open=0.15,mouth_dz=-0.02), tail=(0.0,0.1,-0.1),
                    sweat=0.42, shock=0.0, punct=0.0, bolt=0.0, prop_shake=0.0)
            return _frame((0.00,P0),(0.08,P1),(0.18,P2),(0.32,P3),(0.45,P4),(0.58,P5),(0.72,P6),(0.84,P7),(1.0,P7))

        if cid=='huniu':
            # 0 smug laugh -> 1 sudden caught -> 2 "wrong person?" frozen -> 3-5 flail & repeat -> 6 sheepish -> 7-8 cover face -> 9 giggle
            H0=dict(root=(-0.04,0,0.07), body=(-0.22,0.10,0.08), head=(-0.30,0.16,-0.10),
                    arm_l=(0.22,0.86,0.34), arm_r=(-0.34,0.26,0.78), prop_lift=(0.0,0.0,0.12),
                    expr=_expr(NE,brow_l=0.12,brow_r=0.14,brow_rot_l=0.28,brow_rot_r=-0.34,eye_open=0.66,mouth_x=1.38,mouth_z=1.10,mouth_open=0.48,mouth_dz=0.02),
                    tail=(0.32,0.5,0.0), sweat=0.0, shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.10)
            H1=dict(root=(0.02,0.08,0.18), body=(-0.28,-0.10,0.14), head=(-0.40,0.16,0.26),
                    arm_l=(-0.40,0.54,1.02), arm_r=(-0.40,0.50,1.06), prop_lift=(0.05,0.0,0.22),
                    expr=_expr(NE,brow_l=0.24,brow_r=0.24,brow_rot_l=0.08,brow_rot_r=-0.08,brow_sz=1.35,eye_open=0.95,eye_sx=0.42,eye_sz=0.58,
                               mouth_x=1.06,mouth_z=1.50,mouth_open=0.90,mouth_dz=-0.025), tail=(0.2,-0.1,0.3),
                    sweat=0.12, shock=1.0,punct=1.0,bolt=0.0,prop_shake=0.18)
            H2=dict(root=(-0.14,0.0,0.04), body=(-0.05,0.14,-0.12), head=(-0.14,-0.22,-0.32),
                    arm_l=(-0.34,0.62,0.98), arm_r=(0.18,0.52,0.90),
                    expr=_expr(NE,brow_l=0.04,brow_r=0.16,brow_rot_l=-0.34,brow_rot_r=0.42,eye_open=0.42,eye_x=-0.11,eye_y=0.04,eye_z=0.08,
                               mouth_x=0.98,mouth_z=0.68,mouth_open=0.05,mouth_rot=0.28), tail=(-0.1,0.5,0.2),
                    sweat=0.48, shock=0.45,punct=0.55,bolt=0.0,prop_shake=0.30)
            H3=dict(root=(0.10,-0.02,-0.07), body=(0.12,0.24,0.16), head=(0.15,0.22,0.20),
                    arm_l=(-0.18,0.30,0.18), arm_r=(-0.40,0.40,0.46),
                    expr=_expr(NE,brow_l=0.18,brow_r=0.15,brow_rot_l=-0.26,brow_rot_r=-0.20,eye_open=0.55,eye_x=0.12,eye_y=-0.04,eye_sz=0.10,
                               mouth_x=0.92,mouth_z=0.82,mouth_open=0.08,mouth_rot=-0.12), tail=(0.0,0.6,0.2),
                    sweat=0.72, shock=0.46,punct=0.65,bolt=0.0,prop_shake=0.52)
            H4=dict(root=(-0.12,-0.04,-0.18), body=(-0.12,0.36,-0.18), head=(0.22,-0.28,0.38),
                    arm_l=(0.22,0.58,0.58), arm_r=(-0.28,0.45,0.65),
                    expr=_expr(NE,brow_l=0.12,brow_r=0.10,brow_rot_l=-0.30,brow_rot_r=-0.22,eye_open=0.40,eye_y=-0.05,eye_x=-0.10,
                               mouth_x=1.0,mouth_z=0.72,mouth_open=0.04,mouth_rot=0.15), tail=(-0.1,0.3,-0.2),
                    sweat=0.90, shock=0.26,punct=0.74,bolt=0.0,prop_shake=0.40)
            H5=dict(root=(0.18,-0.05,-0.34), body=(0.12,0.34,0.18), head=(0.22,0.32,-0.18),
                    arm_l=(-0.42,0.62,0.98), arm_r=(0.34,0.58,0.94),
                    expr=_expr(NE,brow_l=0.20,brow_r=0.20,brow_rot_l=-0.36,brow_rot_r=-0.36,eye_open=0.48,eye_x=-0.17,eye_y=0.05,eye_sz=0.12,
                               mouth_x=0.82,mouth_z=0.78,mouth_open=0.06,mouth_rot=-0.18), tail=(0.2,-0.25,0.1),
                    sweat=1.0, shock=0.12,punct=0.46,bolt=0.0,prop_shake=0.76)
            H6=dict(root=(0.0,-0.05,-0.30), body=(0.08,0.30,0.08), head=(0.32,0.04,0.20),
                    arm_l=(0.28,0.52,0.64), arm_r=(-0.34,0.52,0.76),
                    expr=_expr(NE,brow_l=0.14,brow_r=0.09,brow_rot_l=-0.20,brow_rot_r=0.18,eye_open=0.18,eye_x=0.0,eye_y=-0.08,eye_sx=0.04,
                               mouth_x=1.10,mouth_z=0.82,mouth_open=0.10,mouth_dz=-0.025), tail=(0.0,0.15,0.0),
                    sweat=0.85, shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.10)
            H7=dict(root=(0.02,-0.03,-0.04), body=(-0.20,0.16,-0.22), head=(-0.24,-0.08,0.34),
                    arm_l=(-0.40,0.72,1.02), arm_l_off=(0.0,0.0,0.22), arm_r=(0.28,0.72,1.02), arm_r_off=(0.0,0.0,0.16),
                    expr=_expr(NE,brow_l=0.08,brow_r=0.08,brow_rot_l=-0.18,brow_rot_r=-0.22,eye_open=0.24,eye_x=0.0,eye_y=-0.04,
                               mouth_x=1.16,mouth_z=1.08,mouth_open=0.54,mouth_dz=-0.02), tail=(0.15,0.25,0.0),
                    sweat=0.45, shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.0)
            return _frame((0.00,H0),(0.10,H1),(0.22,H2),(0.36,H3),(0.48,H4),(0.60,H5),(0.72,H6),(0.86,H7),(1.0,H7))

        # houqi: denial -> eye-dart -> tray tremble -> duck low / peek under table -> sheepish peek
        Q0=dict(root=(0.0,0,0.03), body=(-0.05,0.05,0.0), head=(-0.12,0.06,0.10),
                arm_l=(-0.28,0.38,0.52), arm_r=(-0.34,0.48,0.50), prop_lift=(0.0,0.0,0.05),
                expr=_expr(NE,brow_l=0.15,brow_r=0.15,brow_rot_l=0.26,brow_rot_r=-0.26,brow_sz=1.05,eye_open=0.68,eye_sx=0.10,
                           mouth_x=1.04,mouth_z=0.86,mouth_rot=0.12), tail=(0.2,0.25,0.0),sweat=0.0,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.0)
        Q1=dict(root=(0.02,-0.02,0.06), body=(-0.14,0.04,0.08), head=(-0.26,0.06,0.34),
                arm_l=(-0.40,0.44,0.94), arm_r=(-0.40,0.46,0.80), prop_lift=(0.08,0.0,0.15), prop_rot=(0.15,0.0,0.0),
                expr=_expr(NE,brow_l=0.22,brow_r=0.22,brow_rot_l=0.06,brow_rot_r=-0.10,brow_sz=1.25,eye_open=0.95,eye_sx=0.50,eye_sz=0.55,
                           mouth_x=0.95,mouth_z=1.45,mouth_open=0.86,mouth_dz=-0.02), tail=(0.25,-0.1,0.35),
                sweat=0.20,shock=0.88,punct=0.95,bolt=0.0,prop_shake=0.30)
        Q2=dict(root=(0.11,-0.02,0.0), body=(0.08,0.14,0.18), head=(0.06,0.40,-0.26),
                arm_l=(-0.18,0.18,0.35), arm_r=(-0.26,0.32,0.52), prop_lift=(0.0,0.0,0.04),
                expr=_expr(NE,brow_l=0.16,brow_r=0.10,brow_rot_l=-0.26,brow_rot_r=0.20,eye_open=0.44,eye_l_dx=-0.13,eye_l_dy=0.04,eye_r_dx=-0.13,eye_r_dy=0.04,
                           mouth_x=0.76,mouth_z=0.82,mouth_rot=0.18), tail=(0.0,0.65,-0.25),
                sweat=1.0,shock=0.52,punct=0.48,bolt=0.0,prop_shake=0.42)
        Q3=dict(root=(-0.10,-0.03,-0.10), body=(-0.08,0.24,-0.18), head=(0.12,-0.36,0.34),
                arm_l=(-0.24,0.24,0.38), arm_r=(-0.30,0.28,0.46), prop_lift=(0.0,0.0,0.02),
                expr=_expr(NE,brow_l=0.11,brow_r=0.15,brow_rot_l=0.18,brow_rot_r=-0.30,eye_open=0.48,eye_l_dx=0.14,eye_l_dy=-0.03,eye_r_dx=0.14,eye_r_dy=-0.03,
                           mouth_x=0.82,mouth_z=0.86,mouth_rot=-0.15), tail=(0.0,-0.65,-0.25),
                sweat=1.0,shock=0.34,punct=0.64,bolt=0.0,prop_shake=0.66)
        Q4=dict(root=(0.0,-0.06,-0.28), body=(0.05,0.44,0.08), head=(-0.30,0.12,0.12),
                arm_l=(-0.30,0.34,0.32), arm_r=(-0.44,0.32,0.30), prop_lift=(0.0,0.0,-0.10), prop_rot=(0.25,0,0.0),
                expr=_expr(NE,brow_l=0.20,brow_r=0.18,brow_rot_l=-0.34,brow_rot_r=0.34,eye_open=0.40,eye_x=0.0,eye_y=0.05,eye_sx=0.16,
                           mouth_x=0.88,mouth_z=0.74,mouth_open=0.04,mouth_dz=-0.02), tail=(0.1,0.3,0.2),
                sweat=0.95,shock=0.16,punct=0.40,bolt=0.0,prop_shake=0.78)
        Q5=dict(root=(0.10,-0.08,-0.56), body=(0.12,0.32,0.18), head=(-0.34,0.24,0.26),
                arm_l=(-0.46,0.56,0.74), arm_r=(-0.46,0.44,0.58), prop_lift=(0.0,0.0,-0.18), prop_rot=(0.35,0.0,0.0),
                expr=_expr(NE,brow_l=0.22,brow_r=0.22,brow_rot_l=-0.28,brow_rot_r=-0.28,eye_open=0.58,eye_x=0.08,eye_y=-0.07,eye_sz=0.18,
                           mouth_x=0.64,mouth_z=1.06,mouth_open=0.32,mouth_dz=-0.015), tail=(0.0,0.45,0.3),
                sweat=1.0,shock=0.08,punct=0.24,bolt=0.0,prop_shake=0.55)
        Q6=dict(root=(-0.06,-0.07,-0.32), body=(-0.12,0.40,-0.18), head=(0.0,-0.30,0.48),
                arm_l=(-0.22,0.22,0.44), arm_r=(-0.28,0.34,0.56), prop_lift=(0.0,0.0,-0.08), prop_rot=(0.15,0.0,0.0),
                expr=_expr(NE,brow_l=0.10,brow_r=0.20,brow_rot_l=0.22,brow_rot_r=-0.36,eye_open=0.40,eye_l_dx=-0.14,eye_r_dx=-0.14,eye_y=0.03,
                           mouth_x=0.74,mouth_z=0.72,mouth_rot=0.20), tail=(0.0,0.7,-0.2),
                sweat=0.86,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.30)
        Q7=dict(root=(0.0,-0.03,-0.12), body=(0.05,0.20,0.10), head=(0.14,0.10,-0.10),
                arm_l=(-0.32,0.50,0.78), arm_r=(-0.30,0.42,0.64), prop_lift=(0.0,0.0,-0.02),
                expr=_expr(NE,brow_l=0.12,brow_r=0.07,brow_rot_l=-0.24,brow_rot_r=0.26,eye_open=0.36,eye_x=0.0,eye_y=-0.05,
                           mouth_x=1.16,mouth_z=0.66,mouth_dz=0.01,mouth_rot=0.10), tail=(0.0,0.35,0.1),
                sweat=0.55,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.05)
        return _frame((0.00,Q0),(0.10,Q1),(0.24,Q2),(0.38,Q3),(0.52,Q4),(0.64,Q5),(0.78,Q6),(0.90,Q7),(1.0,Q7))

    if state=='punished':
        # intro: gulp/react -> try to stand straight -> wilt; loop: bow head, cradle penalty jug
        if is_intro:
            I0=dict(root=(0.0,0.03,0.08), body=(-0.16,0.0,0.08), head=(-0.34,0.0,0.16),
                    arm_l=(-0.18,0.32,0.44), arm_r=(-0.24,0.28,0.54),
                    expr=_expr(NE,brow_l=0.16,brow_r=0.20,brow_rot_l=0.08,brow_rot_r=-0.22,eye_open=0.86,eye_sz=0.35,
                               mouth_x=0.82,mouth_z=1.10,mouth_open=0.42), sweat=0.42,shock=0.55,punct=0.55,bolt=0.0,prop_shake=0.25)
            I1=dict(root=(0.0,0.0,0.0), body=(0.0,0.10,0.0), head=(0.12,0.0,0.0),
                    arm_l=(0.0,0.10,0.10), arm_r=(-0.10,-0.25,0.15),
                    expr=_expr(NE,brow_l=0.02,brow_r=0.08,brow_rot_l=-0.22,brow_rot_r=0.25,eye_open=0.22,
                               mouth_x=0.72,mouth_z=0.74,mouth_dz=-0.02), sweat=0.60,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.06)
            I2=dict(root=(0.0,0.0,-0.10), body=(0.0,0.28,0.0), head=(0.30,0.0,0.0),
                    arm_l=(0.12,0.20,0.24), arm_r=(-0.16,-0.36,0.24), prop_lift=(0,0,-0.12),
                    expr=_expr(NE,brow_l=0.0,brow_r=0.02,brow_rot_l=-0.30,brow_rot_r=0.30,eye_open=0.06,
                               mouth_x=0.66,mouth_z=0.66,mouth_dz=-0.025), sweat=0.38,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.0)
            I3=dict(root=(0.0,0.0,-0.16), body=(0.0,0.36,0.0), head=(0.38,0.0,0.0),
                    arm_l=(0.14,0.26,0.30), arm_r=(-0.18,-0.42,0.30), prop_lift=(0,0,-0.18),
                    expr=_expr(NE,brow_l=-0.02,brow_r=0.0,brow_rot_l=-0.34,brow_rot_r=0.34,eye_open=0.0,
                               mouth_x=0.64,mouth_z=0.60,mouth_dz=-0.03), sweat=0.28,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.0)
            return _frame((0.0,I0),(0.34,I1),(0.68,I2),(1.0,I3))
        b=math.sin(2*math.pi*u)
        if cid=='laodun':
            return dict(root=(0.02*b,0,-0.16+0.015*b), body=(0.03*b,0.34,0.02*b), head=(0.36+0.04*b,0.06*b,0.06*b),
                        arm_l=(0.14,0.28+0.04*b,0.32), arm_r=(-0.20,-0.28+0.05*b,0.38), prop_lift=(0,0,-0.16),
                        expr=_expr(NE,brow_l=-0.02,brow_r=0.02,brow_rot_l=-0.32,brow_rot_r=0.34,eye_open=0.0,eye_sx=0.04,
                                   mouth_x=0.66,mouth_z=0.66+0.06*b,mouth_dz=-0.03), sweat=0.25,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.04*b)
        if cid=='huniu':
            return dict(root=(-0.02*b,0,-0.12+0.012*b), body=(-0.02*b,0.30,0.03*b), head=(0.32+0.05*b,-0.08*b,0.08*b),
                        arm_l=(0.22,0.62,0.36), arm_r=(-0.20,-0.20+0.06*b,0.38), prop_lift=(0,0,-0.10),
                        expr=_expr(NE,brow_l=-0.02,brow_r=0.02,brow_rot_l=-0.30,brow_rot_r=0.30,eye_open=0.0,
                                   mouth_x=0.72,mouth_z=0.70,mouth_dz=-0.03,mouth_rot=0.06*b), sweat=0.26,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.03*b)
        return dict(root=(0.03*b,0,-0.14+0.02*b), body=(0.05*b,0.42,0.05*b), head=(0.42+0.05*b,0.08*b,0.08*b),
                    arm_l=(-0.20,0.36,0.44), arm_r=(-0.22,-0.05+0.05*b,0.40), prop_lift=(0,0,-0.14),
                    expr=_expr(NE,brow_l=-0.01,brow_r=0.03,brow_rot_l=-0.30,brow_rot_r=0.36,eye_open=0.0,eye_sx=0.06,
                               mouth_x=0.68,mouth_z=0.72+0.08*b,mouth_dz=-0.03), tail=(0.1*b,0.2*b,0.0),
                    sweat=0.34,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.05*b)

    if state=='celebrate':
        jump=abs(math.sin(math.pi*u)); s2=math.sin(2*math.pi*u)
        if cid=='laodun':
            return dict(root=(0.05*s2,0,0.12+0.20*jump), body=(-0.14,0.06*s2,0.08*s2), head=(-0.30-0.06*s2,0.10*s2,0.12*s2),
                        arm_l=(-0.35,0.55+0.06*s2,0.90), arm_r=(-0.42,0.64+0.12*s2,0.94), prop_lift=(0.05,0.0,0.25+0.16*jump),
                        expr=_expr(NE,brow_l=0.17,brow_r=0.17,brow_rot_l=0.26,brow_rot_r=-0.28,eye_open=0.84,eye_sz=0.22,
                                   mouth_x=1.42,mouth_z=1.34,mouth_open=0.78,mouth_dz=0.015), tail=(0.15*s2,0.35*s2,0.0),
                        sweat=0.0,shock=0.0,punct=0.42,bolt=0.0,prop_shake=0.28*s2)
        if cid=='huniu':
            return dict(root=(-0.06*s2,0,0.08+0.14*jump), body=(-0.12,0.12*s2,0.10*s2), head=(-0.28-0.05*s2,0.10*s2,-0.12*s2),
                        arm_l=(0.20,0.72+0.08*s2,0.42), arm_r=(-0.40,0.62+0.12*s2,0.84), prop_lift=(0.02,0.0,0.18+0.10*jump),
                        expr=_expr(NE,brow_l=0.17,brow_r=0.17,brow_rot_l=0.28,brow_rot_r=-0.30,eye_open=0.82,eye_sx=0.08,
                                   mouth_x=1.44,mouth_z=1.26,mouth_open=0.82,mouth_dz=0.02), tail=(0.35*s2,0.55*s2,0.0),
                        sweat=0.0,shock=0.0,punct=0.40,bolt=0.0,prop_shake=0.32*s2)
        return dict(root=(0.08*s2,0,0.16+0.26*jump), body=(0.15*s2,0.18*s2,0.16*s2), head=(-0.26,0.15*s2,0.22*s2),
                    arm_l=(-0.42,0.58+0.08*s2,0.95), arm_r=(-0.42,0.56+0.10*s2,0.90), prop_lift=(0.0,0.0,0.22+0.16*jump),
                    expr=_expr(NE,brow_l=0.17,brow_r=0.17,brow_rot_l=0.26,brow_rot_r=-0.28,eye_open=0.80,eye_sx=0.10,
                               mouth_x=1.46,mouth_z=1.30,mouth_open=0.84,mouth_dz=0.015), tail=(0.0,0.70*s2,0.35*s2),
                    sweat=0.0,shock=0.0,punct=0.44,bolt=0.0,prop_shake=0.38*s2)

    if state=='signature':
        if cid=='laodun':
            # 12f: wind up mallet (0-3), slam gong (4-5), get startled by own gong (6-8), freeze/look around (9-11)
            Lf0=dict(root=(-0.04,0,0.02), body=(-0.12,-0.06,-0.10), head=(-0.18,0.08,0.14),
                     arm_l=(-0.12,0.26,0.18), arm_r=(-0.28,0.34,0.52),
                     expr=_expr(NE,brow_l=0.12,brow_r=0.12,brow_rot_l=0.18,brow_rot_r=-0.18,eye_open=0.56,mouth_x=1.14,mouth_z=0.84),
                     sweat=0.0,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.06,prop_lift=(0,0,0.06))
            Lf1=dict(root=(-0.06,0,0.08), body=(-0.22,-0.08,-0.12), head=(-0.24,0.10,0.18),
                     arm_l=(-0.20,0.34,0.30), arm_r=(-0.52,0.48,0.98),
                     expr=_expr(NE,brow_l=0.12,brow_r=0.14,brow_rot_l=0.22,brow_rot_r=-0.24,eye_open=0.60,mouth_x=1.06,mouth_z=0.92,mouth_rot=0.08),
                     sweat=0.0,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.12,prop_lift=(0.08,0,0.24))
            Lf2=dict(root=(0.05,0.02,0.10), body=(0.16,0.06,0.10), head=(0.22,0.06,-0.08),
                     arm_l=(0.18,0.28,0.22), arm_r=(-0.52,0.84,0.56),
                     expr=_expr(NE,brow_l=0.08,brow_r=0.10,brow_rot_l=0.20,brow_rot_r=-0.20,eye_open=0.05,mouth_x=0.72,mouth_z=0.72,mouth_dz=-0.02),
                     sweat=0.10,shock=0.10,punct=0.00,bolt=0.0,prop_shake=0.32,prop_lift=(-0.03,0,-0.08))
            Lf3=dict(root=(0.08,0.04,0.18), body=(0.26,-0.22,0.12), head=(0.30,0.12,-0.20),
                     arm_l=(-0.42,0.56,0.88), arm_r=(-0.48,0.54,0.78),
                     expr=_expr(NE,brow_l=0.23,brow_r=0.23,brow_rot_l=0.10,brow_rot_r=-0.12,brow_sz=1.30,eye_open=0.96,eye_sx=0.52,eye_sz=0.60,
                                mouth_x=1.04,mouth_z=1.50,mouth_open=0.88,mouth_dz=-0.03),
                     sweat=0.35,shock=1.0,punct=0.95,bolt=0.85,prop_shake=0.55,prop_lift=(0.10,0,0.22))
            Lf4=dict(root=(0.0,0.02,0.02), body=(0.06,0.08,-0.06), head=(0.14,-0.16,-0.30),
                     arm_l=(0.24,0.60,0.42), arm_r=(-0.36,0.34,0.44),
                     expr=_expr(NE,brow_l=0.06,brow_r=0.14,brow_rot_l=-0.24,brow_rot_r=0.36,eye_open=0.32,eye_x=-0.14,eye_y=0.04,
                                mouth_x=0.86,mouth_z=0.72,mouth_open=0.04,mouth_rot=0.22), sweat=0.84,shock=0.38,punct=0.50,bolt=0.20,prop_shake=0.30)
            Lf5=dict(root=(0.0,0.0,-0.08), body=(0.0,0.16,0.0), head=(0.12,0.14,0.20),
                     arm_l=(0.18,0.34,0.30), arm_r=(-0.18,0.16,0.32),
                     expr=_expr(NE,brow_l=0.08,brow_r=0.06,brow_rot_l=-0.14,brow_rot_r=0.18,eye_open=0.18,eye_x=0.10,eye_y=-0.02,
                                mouth_x=0.86,mouth_z=0.84,mouth_open=0.0), sweat=0.52,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.12)
            return _frame((0.00,Lf0),(0.18,Lf1),(0.34,Lf2),(0.48,Lf3),(0.64,Lf4),(0.82,Lf5),(1.0,Lf5))

        if cid=='huniu':
            # 12f: akimbo chuckle -> big palm windup -> table slam -> dishes jump -> freeze stare
            Hf0=dict(root=(-0.03,0,0.02), body=(-0.12,0.08,0.08), head=(-0.24,0.12,-0.12),
                     arm_l=(0.20,0.74,0.36), arm_r=(-0.20,0.34,0.40),
                     expr=_expr(NE,brow_l=0.10,brow_r=0.12,brow_rot_l=0.22,brow_rot_r=-0.28,eye_open=0.52,mouth_x=1.25,mouth_z=0.98,mouth_open=0.34),
                     sweat=0.0,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.08,prop_lift=(0,0,0.05))
            Hf1=dict(root=(-0.08,0.02,0.08), body=(-0.26,0.10,0.14), head=(-0.34,0.18,-0.22),
                     arm_l=(0.24,0.78,0.32), arm_r=(-0.56,0.70,0.96),
                     expr=_expr(NE,brow_l=0.13,brow_r=0.13,brow_rot_l=0.20,brow_rot_r=-0.30,brow_sz=1.08,eye_open=0.66,mouth_x=1.30,mouth_z=1.18,mouth_open=0.65),
                     sweat=0.0,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.14,prop_lift=(0.08,0,0.20))
            Hf2=dict(root=(0.10,0.06,-0.20), body=(0.26,0.36,0.10), head=(0.12,-0.10,0.06),
                     arm_l=(0.28,0.72,0.28), arm_r=(0.10,0.46,-0.18),
                     expr=_expr(NE,brow_l=0.10,brow_r=0.02,brow_rot_l=-0.28,brow_rot_r=0.36,eye_open=0.44,mouth_x=1.20,mouth_z=0.56,mouth_dz=-0.03),
                     sweat=0.10,shock=0.12,punct=0.0,bolt=0.0,prop_shake=0.75,prop_lift=(-0.10,0,-0.16))
            Hf3=dict(root=(0.14,0.08,-0.24), body=(0.34,0.30,0.16), head=(0.18,-0.08,0.22),
                     arm_l=(0.24,0.66,0.34), arm_r=(-0.08,0.10,0.10),
                     expr=_expr(NE,brow_l=0.02,brow_r=0.14,brow_rot_l=-0.34,brow_rot_r=0.30,eye_open=0.36,eye_x=0.12,eye_y=-0.04,
                                mouth_x=0.86,mouth_z=0.74,mouth_open=0.0), sweat=0.35,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.35)
            Hf4=dict(root=(0.0,0.04,-0.10), body=(0.10,0.16,0.05), head=(0.10,0.12,-0.10),
                     arm_l=(0.20,0.68,0.30), arm_r=(-0.16,0.18,0.26),
                     expr=_expr(NE,brow_l=0.05,brow_r=0.07,brow_rot_l=-0.22,brow_rot_r=0.24,eye_open=0.20,eye_x=-0.06,
                                mouth_x=0.86,mouth_z=0.84,mouth_open=0.0), sweat=0.20,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.12)
            return _frame((0.00,Hf0),(0.18,Hf1),(0.36,Hf2),(0.48,Hf3),(0.68,Hf4),(1.0,Hf4))

        # houqi cartwheel: bow serve -> crouch windup -> 360 spin in screen plane with tray out -> land flourish -> wink
        Qf0=dict(root=(0.0,0,0.02), body=(0.0,0.08,0.0), head=(-0.14,0.10,0.12),
                 arm_l=(0.0,0.24,0.26), arm_r=(-0.20,0.40,0.48), prop_lift=(0.06,0,0.18), spin=0.0,
                 expr=_expr(NE,brow_l=0.12,brow_r=0.12,brow_rot_l=0.22,brow_rot_r=-0.20,eye_open=0.46,mouth_x=1.26,mouth_z=0.88,mouth_rot=0.12),
                 sweat=0.0,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.10)
        Qf1=dict(root=(0.04,0.02,-0.18), body=(0.12,0.34,0.08), head=(0.20,0.14,0.08),
                 arm_l=(-0.32,0.56,0.76), arm_r=(-0.28,0.44,0.62), prop_lift=(0.04,0,0.10), spin=0.0,
                 expr=_expr(NE,brow_l=0.16,brow_r=0.16,brow_rot_l=0.10,brow_rot_r=-0.20,eye_open=0.70,mouth_x=1.12,mouth_z=0.94,mouth_open=0.18),
                 tail=(0.0,0.5,0.25),sweat=0.0,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.24)
        Qf2=dict(root=(0.0,0.0,0.52), body=(-0.12,0.0,0.0), head=(-0.16,0.0,0.0),
                 arm_l=(-0.36,0.58,0.84), arm_r=(-0.42,0.64,0.82), prop_lift=(0.08,0,0.24), spin=3.14,
                 expr=_expr(NE,brow_l=0.16,brow_r=0.16,brow_rot_l=0.20,brow_rot_r=-0.20,eye_open=0.64,mouth_x=1.30,mouth_z=1.04,mouth_open=0.32),
                 tail=(0.0,0.7,0.35),sweat=0.0,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.32)
        Qf3=dict(root=(0.05,0.0,0.10), body=(0.18,0.08,0.16), head=(0.08,0.18,-0.16),
                 arm_l=(-0.28,0.46,0.62), arm_r=(-0.24,0.34,0.54), prop_lift=(0.06,0,0.12), spin=6.283,
                 expr=_expr(NE,brow_l=0.14,brow_r=0.06,brow_rot_l=0.26,brow_rot_r=-0.10,eye_open=0.40,eye_sx=0.08,mouth_x=1.30,mouth_z=0.72,mouth_rot=-0.22),
                 tail=(0.0,-0.4,0.2),sweat=0.0,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.16)
        Qf4=dict(root=(0.0,0.0,0.02), body=(0.0,0.10,0.0), head=(-0.12,0.10,0.08),
                 arm_l=(0.0,0.20,0.20), arm_r=(-0.18,0.36,0.42), prop_lift=(0.02,0,0.06), spin=6.283,
                 expr=_expr(NE,brow_l=0.10,brow_r=0.06,brow_rot_l=0.22,brow_rot_r=-0.08,eye_open=0.40,mouth_x=1.16,mouth_z=0.86,mouth_rot=0.08),
                 tail=(0.0,0.22,0.0),sweat=0.0,shock=0.0,punct=0.0,bolt=0.0,prop_shake=0.05)
        return _frame((0.00,Qf0),(0.16,Qf1),(0.42,Qf2),(0.62,Qf3),(0.80,Qf4),(1.0,Qf4))

    return _state_pose(cid,'idle',u,idx,frames)
