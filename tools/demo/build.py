"""Builds the demo game (demo/yomi.sfc) and a tiny NES test ROM.
Usage: python3 build.py FONT.ttf ASAR_JS   (asar is run through node)"""
import json,sys,os,subprocess,tempfile
import numpy as np
from PIL import Image,ImageDraw,ImageFont
font=ImageFont.truetype(sys.argv[1],16); asar=os.path.abspath(sys.argv[2])
here=os.path.dirname(os.path.abspath(__file__)); root=os.path.join(here,'../..')
pages=json.load(open(root+'/demo/pages.json'))
tmp=tempfile.mkdtemp()
_b=[font.getbbox(c) for c in set(''.join(pages))-set('\n ')]
OFF=-min(b[1] for b in _b); assert max(b[3] for b in _b)+OFF<=16,'font too tall'
def glyph(ch):
    im=Image.new('1',(16,16)); ImageDraw.Draw(im).text((0,OFF),ch,font=font,fill=1)
    return np.array(im).astype(int)
def planar(t,bpp):
    out=b''
    for p in range(0,bpp,2):
        for y in range(8):
            for b in (p,p+1):
                v=0
                for x in range(8): v|=((int(t[y][x])>>b)&1)<<(7-x)
                out+=bytes([v])
    return out
# --- picture: 256x224, 16 colours
W,H=256,224
pal=[(0,0,0),(24,20,60),(38,33,92),(60,52,137),(83,74,183),(127,119,221),(250,238,218),(8,30,40),(15,60,56),(20,96,80),(29,140,110),(70,40,40),(120,60,45),(216,130,60),(250,199,117),(40,40,70)]
im=Image.new('P',(W,H),1); im.putpalette(sum([list(c) for c in pal],[])); d=ImageDraw.Draw(im)
for y0,c in((48,2),(88,3)): d.rectangle((0,y0,W,H),fill=c)
rng=np.random.default_rng(4)
for x,y in zip(rng.integers(0,W,46),rng.integers(0,90,46)): d.point((int(x),int(y)),fill=int(rng.choice([5,6])))
d.ellipse((196,18,226,48),fill=6); d.ellipse((188,14,216,42),fill=1)
d.polygon([(0,122),(50,78),(96,118),(140,70),(196,122),(230,96),(256,116),(256,160),(0,160)],fill=4)
d.polygon([(140,70),(128,82),(136,84),(142,80),(150,86),(152,80)],fill=6)
d.polygon([(0,136),(70,112),(150,134),(256,118),(256,224),(0,224)],fill=8)
d.polygon([(0,152),(120,138),(256,148),(256,224),(0,224)],fill=9)
def house(x,y,s):
    d.rectangle((x,y,x+30*s,y+20*s),fill=12); d.polygon([(x-5,y),(x+15*s,y-15*s),(x+30*s+5,y)],fill=11)
    d.rectangle((x+5,y+6,x+12,y+13),fill=14); d.rectangle((x+18,y+8,x+25,y+20*s),fill=11)
house(40,126,1); house(92,120,1); house(20,142,1)
d.ellipse((196,120,238,162),fill=15); d.rectangle((190,146,244,164),fill=9); d.ellipse((206,130,228,158),fill=0); d.rectangle((200,147,234,160),fill=9)
for x in (150,162,176): d.polygon([(x,146),(x+6,120),(x+12,146)],fill=8)
# hero
d.rectangle((122,136,133,144),fill=13); d.rectangle((123,130,132,137),fill=6); d.rectangle((122,127,133,131),fill=11); d.rectangle((124,145,126,148),fill=0); d.rectangle((129,145,131,148),fill=0)
a=np.array(im); tiles={};chr1=b'';map1=b''
for ty in range(32):
    for tx in range(32):
        t=a[ty*8:ty*8+8,tx*8:tx*8+8] if ty<28 else np.zeros((8,8),int)
        k=planar(t,4)
        if k not in tiles: tiles[k]=len(tiles); chr1+=k
        map1+=(tiles[k]|(2<<10)).to_bytes(2,'little')
assert len(tiles)<=512,len(tiles)
# --- text tiles (2bpp): 0 empty, 1 fill, 2-9 border, 10-11 cursor, 12.. glyphs
fill=np.ones((8,8),int); t2=[np.zeros((8,8),int),fill]
def edge(l,r,t,b):
    e=np.ones((8,8),int)
    if t:e[2:4,:]=2;e[:2,:]=0
    if b:e[4:6,:]=2;e[6:,:]=0
    if l:e[:,2:4]=2;e[:,:2]=0
    if r:e[:,4:6]=2;e[:,6:]=0
    if t:
        e[:2,:]=0
        if l:e[2:4,2:4]=2
    if b:e[6:,:]=0
    return e
B=[edge(1,0,1,0),edge(0,0,1,0),edge(0,1,1,0),edge(1,0,0,0),edge(0,1,0,0),edge(1,0,0,1),edge(0,0,0,1),edge(0,1,0,1)]
t2+=B
c=np.ones((8,8),int)
for i in range(4): c[2+i,i:8-i]=2
t2+=[c,fill]
gl={}
def gid(ch):
    if ch not in gl:
        g=glyph(ch)+1; gl[ch]=len(t2)
        t2.extend([g[:8,:8],g[:8,8:],g[8:,:8],g[8:,8:]])
    return gl[ch]
P=0x2000; MAP=0x5400
box=[[0]*32 for _ in range(32)]
T,Bm=20,26
for y in range(T,Bm+1):
    for x in range(1,31):
        l,r,t,b=x==1,x==30,y==T,y==Bm
        box[y][x]=P|(2 if t and l else 4 if t and r else 3 if t else 7 if b and l else 9 if b and r else 8 if b else 5 if l else 6 if r else 1)
streams=[]
for p in pages:
    s=b''
    for ln,row in zip(p.split('\n'),(21,24)):
        for i,ch in enumerate(ln):
            ad=MAP+row*32+2+i*2; assert i<14,ln
            g=1 if ch==' ' else gid(ch)
            q=[1]*4 if ch==' ' else [g,g+1,g+2,g+3]
            s+=ad.to_bytes(2,'little')+b''.join((P|v).to_bytes(2,'little') for v in q)
    streams.append(s+b'\xff\xff')
assert len(t2)<=1024
w=lambda n,b:open(tmp+'/'+n,'wb').write(b)
w('chr1.bin',chr1);w('map1.bin',map1);w('chr3.bin',b''.join(planar(t,2) for t in t2))
w('map3.bin',b''.join(v.to_bytes(2,'little') for r in box for v in r))
rgb=lambda c:((c[0]>>3)|(c[1]>>3)<<5|(c[2]>>3)<<10).to_bytes(2,'little')
w('pal3.bin',b''.join(map(rgb,[(0,0,0),(10,10,16),(255,255,255),(160,160,180)])));w('pal1.bin',b''.join(map(rgb,pal)))
asm=open(here+'/yomi.asm').read().replace(';PAGES','\n'.join([f'Ptr: dw '+','.join(f'P{i}' for i in range(len(streams)))]+[f'P{i}: db '+','.join(map(str,s)) for i,s in enumerate(streams)])).replace('NPAGES',str(len(streams)))
w('yomi.asm',asm.encode())
def run(src,out):
    js=tmp+'/run.mjs'
    open(js,'w').write(f"""import c from {json.dumps('file://'+asar)};import fs from 'fs';
const m=await c({{noInitialRun:true,print:console.log,printErr:console.error}});
for(const f of fs.readdirSync({json.dumps(tmp)}))if(/bin|asm/.test(f))m.FS.writeFile('/'+f,fs.readFileSync({json.dumps(tmp)}+'/'+f));
m.FS.chdir('/');let r;try{{r=m.callMain([{json.dumps(src)},'out.rom'])}}catch(e){{r=e.status??e}}
if(r)throw new Error('asar '+r);fs.writeFileSync({json.dumps(out)},m.FS.readFile('/out.rom'));""")
    subprocess.run(['node',js],check=True)
run('yomi.asm',root+'/demo/yomi.sfc')
# --- NES test: one static sentence
s='むらの きたに\nどうくつが ある。'; nt=[0]*960; ch=[bytes(16)]
for ln,row in zip(s.split('\n'),(20,23)):
    for i,cc in enumerate(ln):
        if cc==' ':continue
        g=glyph(cc)*3
        for q,(oy,ox) in enumerate(((0,0),(0,1),(1,0),(1,1))):
            nt[(row+oy)*32+4+i*2+ox]=len(ch); ch.append(planar(g[oy*8:oy*8+8,ox*8:ox*8+8],2)[::2]+planar(g[oy*8:oy*8+8,ox*8:ox*8+8],2)[1::2])
w('nes_nt.bin',bytes(nt)+bytes(64)); w('nes_chr.bin',b''.join(ch).ljust(8192,b'\0')); w('nes.asm',open(here+'/nes.asm','rb').read())
run('nes.asm',root+'/tests/test.nes')
print('tiles',len(tiles),'text',len(t2),'sizes',os.path.getsize(root+'/demo/yomi.sfc'),os.path.getsize(root+'/tests/test.nes'))
