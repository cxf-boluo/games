#!/usr/bin/env python3
"""Build 5x2 contact sheets + 2-second MP4 samples from rendered WebP frames."""
import os, sys, shutil, subprocess, argparse
from PIL import Image, ImageDraw, ImageFont

ROOT='/Users/cxf/work-tern/games/assets/characters3d'
CHARS='/Users/cxf/work-tern/games/assets/characters'
TMP=os.path.join(ROOT,'_tmp_frames')
W,H=384,480

def frames_for(cid,state):
    if state=='signature':
        sig={'laodun':'gong_strike','huniu':'hip_table_slam','houqi':'cartwheel_serve'}[cid]
        d=os.path.join(CHARS,cid,'signature',sig)
    else: d=os.path.join(CHARS,cid,state)
    return sorted(os.path.join(d,f) for f in os.listdir(d) if f.endswith('.webp') and (state!='punished' or f.startswith('loop_')))

def gradient_tile(im):
    tile=Image.new('RGBA',(W,H),(37,18,15,255)); td=ImageDraw.Draw(tile)
    for yy in range(H):
        a=int(255*(1-yy/(H*1.6))); td.line([(0,yy),(W,yy)],fill=(42+a//7,18,15,255))
    tile.alpha_composite(im); return tile.convert('RGB')

def make(cid,state,label=None):
    label=label or state
    paths=frames_for(cid,state); imgs=[Image.open(p).convert('RGBA') for p in paths]
    prev=os.path.join(ROOT,'previews'); os.makedirs(prev,exist_ok=True)
    cols,rows=5,2; pad=18; head=34
    sheet=Image.new('RGB',(cols*(W+pad)+pad,rows*(H+head+pad)+pad),(21,12,10))
    draw=ImageDraw.Draw(sheet); font=None
    for f in ('/System/Library/Fonts/Supplemental/Arial Bold.ttf','/System/Library/Fonts/Helvetica.ttc'):
        if os.path.exists(f):
            try: font=ImageFont.truetype(f,18); break
            except Exception: pass
    for k,im in enumerate(imgs):
        x=pad+(k%cols)*(W+pad); y=pad+(k//cols)*(H+head+pad)
        sheet.paste(gradient_tile(im),(x,y+head))
        draw.text((x+8,y+4),f'{cid.upper()}  {label.upper()}  {k+1:02d}/{len(imgs):02d}',fill=(236,199,128),font=font)
    sheet_path=os.path.join(prev,f'{cid}_{label}_contact_sheet.png'); sheet.save(sheet_path)
    # 2.0s sample at 15fps; 10 hand-keyed beats held 200ms each (0.2s cadence reads as a comic storyboard)
    tmpvid=os.path.join(TMP,'_vid_'+cid+'_'+label); shutil.rmtree(tmpvid,ignore_errors=True); os.makedirs(tmpvid)
    out_frames=30
    for k in range(out_frames):
        src=imgs[min(len(imgs)-1,int(k*len(imgs)/out_frames))]
        bg=Image.new('RGBA',(W,H),(27,14,12,255)); bd=ImageDraw.Draw(bg)
        for yy in range(H):
            bd.line([(0,yy),(W,yy)],fill=(30+int(18*(1-yy/H)),15,13,255))
        spot=Image.new('RGBA',(W,H),(0,0,0,0)); sd=ImageDraw.Draw(spot)
        sd.ellipse((38,72,346,438),fill=(255,172,84,42)); bg.alpha_composite(spot)
        bg.alpha_composite(src)
        bg.convert('RGB').save(os.path.join(tmpvid,f'f_{k:03d}.png'))
    mp4=os.path.join(prev,f'{cid}_{label}_2s.mp4')
    subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate','15','-i',os.path.join(tmpvid,'f_%03d.png'),
                    '-vf','scale=384:480','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',mp4],check=True)
    print('PREVIEW',sheet_path,mp4)

if __name__=='__main__':
    ap=argparse.ArgumentParser(); ap.add_argument('cid'); ap.add_argument('state'); ap.add_argument('--label'); a=ap.parse_args()
    make(a.cid,a.state,a.label)
