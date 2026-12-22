# Draws an invented face (no photo of anyone is used) for the scan tests.
# Usage: python3 make-test-face.py portrait.jpg
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
W,H=820,1024;S=1
def layer(draw,blur=0):
    m=Image.new('L',(W,H),0);draw(ImageDraw.Draw(m));return m.filter(ImageFilter.GaussianBlur(blur)) if blur else m
im=Image.new('RGB',(W,H),(196,204,210))
def put(col,draw,blur=0,a=1.0):
    m=layer(draw,blur).point(lambda v:int(v*a));im.paste(Image.new('RGB',(W,H),col),(0,0),m)
cx=410
put((38,28,26),lambda d:d.ellipse((205,150,615,640),fill=255),4)
put((200,150,124),lambda d:d.rectangle((335,650,485,900),fill=255),6)
put((150,104,84),lambda d:d.ellipse((330,690,490,800),fill=255),22,.7)
put((70,96,130),lambda d:d.polygon([(60,1024),(130,900),(330,830),(410,890),(490,830),(690,900),(760,1024)],fill=255),4)
for x in(225,595):put((198,146,120),lambda d:d.ellipse((x-22,430,x+22,540),fill=255),4)
face=lambda d:d.polygon([(cx+178*np.cos(t)*(1-.16*max(0,np.sin(t))**2),470+(255 if np.sin(t)>0 else 235)*np.sin(t)) for t in np.linspace(0,2*np.pi,200)],fill=255)
put((222,174,146),face,3)
put((38,28,26),lambda d:d.pieslice((222,170,598,470),195,345,fill=255),10)
put((222,174,146),lambda d:d.ellipse((262,250,558,560),fill=255),14)
for x in(300,520):put((214,140,120),lambda d:d.ellipse((x-55,520,x+55,610),fill=255),28,.55)
for x in(262,558):put((168,118,94),lambda d:d.ellipse((x-34,400,x+34,680),fill=255),26,.5)
for s in(-1,1):
    x=cx+s*78
    put((176,124,102),lambda d:d.ellipse((x-52,408,x+52,470),fill=255),12,.65)
    put((52,36,30),lambda d:d.line([(x-s*46,398),(x-s*4,380),(x+s*50,394)],fill=255,width=15,joint='curve'),3)
    put((244,240,236),lambda d:d.polygon([(x-38,446),(x-16,430),(x+14,429),(x+38,445),(x+14,460),(x-16,460)],fill=255),1.5)
    put((74,48,34),lambda d:d.ellipse((x-16,429,x+16,461),fill=255),1)
    put((12,10,10),lambda d:d.ellipse((x-7,438,x+7,452),fill=255),1)
    put((255,255,255),lambda d:d.ellipse((x+2,435,x+7,440),fill=255),.6)
    put((40,26,22),lambda d:d.line([(x-40,446),(x-17,429),(x+14,428),(x+40,445)],fill=255,width=6,joint='curve'),1.2)
    put((170,116,96),lambda d:d.line([(x-34,454),(x-14,463),(x+14,463),(x+34,453)],fill=255,width=4),1.5,.8)
    put((172,120,98),lambda d:d.line([(cx+s*22,440),(cx+s*20,520),(cx+s*36,556)],fill=255,width=12),8,.6)
    put((96,56,46),lambda d:d.ellipse((cx+s*18-9,562,cx+s*18+9,573),fill=255),2.5)
put((240,200,176),lambda d:d.ellipse((398,430,422,560),fill=255),9,.7)
put((176,122,100),lambda d:d.arc((372,530,448,582),20,160,fill=255,width=7),4,.7)
put((186,92,88),lambda d:d.polygon([(345,634),(385,618),(410,624),(435,618),(475,634),(438,662),(410,668),(382,662)],fill=255),2.5)
put((112,48,48),lambda d:d.line([(347,635),(385,638),(410,641),(435,638),(473,635)],fill=255,width=5,joint='curve'),1.5)
put((170,118,96),lambda d:d.ellipse((370,680,450,694),fill=255),7,.6)
rng=np.random.default_rng(7)
def marks(d):
    for _ in range(420):
        x,y=rng.normal(410,85),rng.normal(520,90);r=rng.uniform(1,2.6)
        if 262<x<558 and 300<y<690 and not(330<x<490 and 610<y<670) and not 380<y<470:d.ellipse((x-r,y-r,x+r,y+r),fill=255)
put((150,100,78),marks,.5,.75)
def hairs(d):
    for _ in range(500):
        x=rng.uniform(225,595);y=rng.uniform(165,270)
        if ((x-410)/195)**2+((y-395)/235)**2<1:d.line([(x,y),(x+(x-410)*.12,y+30)],fill=255,width=2)
put((86,66,58),hairs,.6,.6)
a=np.asarray(im).astype(np.int16);n=rng.normal(0,1,(H,W))
g=np.asarray(Image.fromarray((np.clip(n*40+128,0,255)).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(np.int16)-128
a+=(g*.35+n*2)[...,None].astype(np.int16)
im=Image.fromarray(np.clip(a,0,255).astype(np.uint8));im.save(sys.argv[1],quality=93)
