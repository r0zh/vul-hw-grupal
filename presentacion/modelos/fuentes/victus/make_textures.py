"""Dibuja todas las superficies impresas. No lee fotografías."""

import math
import os
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT))
from keyboard_layout import DECK_BOUNDS, KEY_BOUNDS, make_layout

OUT = ROOT / ".work" / "textures"
OUT.mkdir(parents=True, exist_ok=True)


@lru_cache(maxsize=100)
def font(size, bold=False):
    folder = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    for path in [folder / ("arialbd.ttf" if bold else "arial.ttf"),
                 "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"]:
        try:
            return ImageFont.truetype(str(path), size)
        except OSError:
            pass
    return ImageFont.load_default(size)


class PrintSurface:
    def __init__(self, bounds, density, color):
        self.bounds = bounds
        self.scale = density
        x0, y0, x1, y1 = bounds
        self.image = Image.new("RGB", (round((x1-x0)*density), round((y1-y0)*density)), color)
        self.draw = ImageDraw.Draw(self.image)

    def point(self, x, y):
        return (round((x-self.bounds[0])*self.scale), round((self.bounds[3]-y)*self.scale))

    def line(self, points, color, width):
        self.draw.line([self.point(*p) for p in points], fill=color,
                       width=max(1, round(width*self.scale)), joint="curve")

    def ellipse(self, x, y, rx, ry, color, stroke=0):
        box = [self.point(x-rx, y+ry), self.point(x+rx, y-ry)]
        self.draw.ellipse(box, fill=None if stroke else color, outline=color,
                          width=max(1, round(stroke*self.scale)))

    def text(self, x, y, content, size, color, bold=False):
        self.draw.text(self.point(x,y), content, anchor="mm", font=font(round(size*self.scale),bold),
                       fill=color, stroke_width=0)

    def save(self, name, quality=94):
        self.image.save(OUT/name, quality=quality, subsampling=0, optimize=True)


def wordmark(surface, x, y, width, ink):
    # Trazos propios, con la C y la S abiertas y el espaciado de la marca.
    letters = [
        [[(0,1),(.5,0),(1,1)]], [[(.48,1),(.48,0)]],
        [[(1,.96),(.18,.96),(.04,.81),(.04,.18),(.19,.04),(1,.04)]],
        [[(0,.96),(1,.96)],[(.5,.96),(.5,.02)]],
        [[(.03,.97),(.03,.20),(.18,.04),(.82,.04),(.97,.2),(.97,.97)]],
        [[(.98,.96),(.18,.96),(.04,.82),(.04,.62),(.18,.5),(.82,.5),
          (.96,.38),(.96,.18),(.82,.04),(.02,.04)]],
    ]
    widths = [1,.27,1,1,1,1]
    scale = width/(sum(widths)+.45*5)
    for paths, advance in zip(letters, widths):
        for path in paths:
            surface.line([(x+(u if advance==1 else u*.27)*scale, y+v*scale*.85)
                          for u,v in path], ink, .118*scale)
        x += (advance+.45)*scale


def deck():
    s = PrintSurface(DECK_BOUNDS, 10, "#ecebe8")
    # Perforación escalonada: los campos de distinto diámetro componen los rombos.
    for j in range(25):
        y = 78.1 + j*.84
        for i in range(388):
            x = -171.8 + i*.89 + (j%2)*.445
            if abs(x)>171.8 or (abs(x)>169.4 and (j<2 or j>22)):
                continue
            field = (x/17.4 + y/17.4) % 2 < 1
            crossing = (x/17.4 - y/17.4) % 2 < 1
            radius = .185 if field == crossing else .12
            if min((x+y)%17.4,(-x+y)%17.4)<.95:
                radius = .085
            s.ellipse(x, y-.035, radius+.035, radius+.035, "#f7f6f2")
            s.ellipse(x, y+.035, radius, radius, "#9f9e9a" if field==crossing else "#b1b0ac")
    wordmark(s, -166.8, -41.3, 28.6, "#656665")
    ink="#60615f"
    x,y=162,-39.8
    s.line([(x-3,y-1.9),(x-3,y+1.9),(x-1.8,y+1.9),(x-1.2,y+1.55),
            (x-1.2,y+.85),(x-1.85,y+.35),(x-1.05,y),(x-.88,y-.91),
            (x-1.35,y-1.68),(x-2.1,y-1.9),(x-3,y-1.9)],ink,.33)
    s.line([(x-1.2,y+2.45),(x+1.7,y-1.8)],ink,.35)
    s.ellipse(x+1.65,y-.75,1.28,1.22,ink,.32)
    # Pequeña marca de la plataforma en el hombro izquierdo de la bisagra.
    s.text(-152.8,108.2,"DESIGNED  BY  HP",1.55,"#83837f",True)
    s.save("deck.jpg")


def key_print():
    s=PrintSurface(KEY_BOUNDS, 11.9, "#f1f0ed")
    ink="#5c5f60"
    small="#686b6a"
    for key in make_layout():
        x,y,w,label=key["x"],key["y"],key["w"],key["label"]
        if not label:
            continue
        if label=="windows":
            for i in (-1,1):
                for j in (-1,1):
                    a,b=x+i*.85,y+j*.85
                    s.draw.rectangle([s.point(a-.68,b+.68),s.point(a+.68,b-.68)],fill=ink)
        elif label in ["left","up","down","right","shift","back","tab","enter","power","diamond","calc"]:
            def stroke(points,weight=.40):
                s.line([(x+u,y+v) for u,v in points],ink,weight)
            if label=="power":
                s.ellipse(x,y,1.3,1.3,ink,.36)
                s.line([(x,y+.55),(x,y+1.8)],"#f1f0ed",.95)
                s.line([(x,y+.3),(x,y+1.8)],ink,.37)
            elif label=="shift":
                stroke([(-2,-.25),(0,1.55),(2,-.25),(.85,-.25),(.85,-1.4),
                        (-.85,-1.4),(-.85,-.25),(-2,-.25)])
            elif label in ["back","tab","enter"]:
                if label=="enter":
                    x+=2
                    stroke([(1.7,1.8),(1.7,-.3),(-1.8,-.3),(-.7,.8)])
                    stroke([(-1.8,-.3),(-.7,-1.4)])
                else:
                    direction=1 if label=="tab" else -1
                    stroke([(-2*direction,0),(2*direction,0),(.6*direction,1.1)])
                    stroke([(2*direction,0),(.6*direction,-1.1)])
                    if label=="tab":
                        stroke([(2.6,-1.2),(2.6,1.2)])
            elif label in ["left","right","up","down"]:
                angle={"left":math.pi,"right":0,"up":math.pi/2,"down":-math.pi/2}[label]
                stroke([(u*math.cos(angle)-v*math.sin(angle),u*math.sin(angle)+v*math.cos(angle))
                        for u,v in [(-.90,-1.55),(.90,0),(-.90,1.55)]],.55)
            elif label=="diamond":
                stroke([(0,1.55),(1.6,0),(0,-1.55),(-1.6,0),(0,1.55)],.56)
            elif label=="calc":
                stroke([(-1.35,1.55),(1.35,1.55),(1.35,-1.55),(-1.35,-1.55),(-1.35,1.55)])
                stroke([(-1.2,.46),(1.2,.46)])
                stroke([(-.4,-.55),(.55,-.55)])
        elif key["name"].startswith("r0_") and "|" in label:
            fn,icon=label.split("|")
            s.text(x+3.0,y,fn,2.65,ink,True)
            x-=3.25
            if icon.startswith("sun"):
                s.ellipse(x,y,.74,.74,ink,.20)
                for i in range(8):
                    a=math.pi*i/4
                    s.line([(x+r*math.cos(a),y+r*math.sin(a)) for r in [1.02,1.42]],ink,.18)
            elif icon in ["mute","vol-","vol+"]:
                s.line([(x-1.4,y+.43),(x-.85,y+.43),(x,y+1.1),(x,y-1.1),
                        (x-.85,y-.43),(x-1.4,y-.43),(x-1.4,y+.43)],ink,.25)
                s.text(x+1.1,y,{"mute":"×","vol-":"−","vol+":"+"}[icon],1.96,ink,True)
            elif icon in ["light","screen"]:
                s.line([(x-1.5,y-.77),(x+1.5,y-.77),(x+1.5,y+.83),
                        (x-1.5,y+.83),(x-1.5,y-.77)],ink,.25)
                s.line([(x-.7,y-1.2),(x+.7,y-1.2)],ink,.22)
            else:
                if icon=="plane":
                    s.line([(x-1.4,y-.65),(x+1.25,y+.72),(x+.14,y+.38),(x-.63,y+1.1)],ink,.39)
                    s.line([(x+.2,y+.17),(x+.10,y-.93)],ink,.36)
                else:
                    s.text(x,y,{"?":"?","prev":"◀","next":"▶","play":"▶Ⅱ"}[icon],3.0,ink)
        elif "|" in label:
            parts=label.split("|")
            if key["name"].startswith("pad_"):
                s.text(x,y+1.9,parts[0],4.36,ink,True)
                s.text(x,y-2.5,parts[1],2.24,small)
            else:
                s.text(x-2.1,y+2.8,parts[0],3.22,ink)
                s.text(x-2.1,y-2.5,parts[1],4.27,ink,True)
                if len(parts)==3:
                    s.text(x+3.1,y-2.3,parts[2],2.44,small)
        else:
            s.text(x,y,label,4.82 if len(label)==1 else 2.86,ink,True)
    s.save("keys.jpg",96)


def underside():
    s=PrintSurface((-141,-34,141,34),7,"#c9c9c5")
    for j in range(38):
        for i in range(146):
            x=-139.5+i*1.92+(j%2)*.94
            y=-32+j*1.73
            if abs(x)>138 or (int((x+y)/19)%4==0 and int((x-y)/19)%4==0):
                continue
            s.line([(x-.47,y-.28),(x+.47,y+.28)],"#868784",.80)
            s.line([(x-.35,y-.15),(x+.35,y+.25)],"#484b4c",.47)
    s.save("intake.jpg")


def side_print():
    s=PrintSurface((-127.5,0,127.5,16.7),14,"#e4e3df")
    ink="#727470"
    for y,label in [(99,"DC"),(75,"LAN"),(27,"HDMI"),(-38,"SD"),(-64,"♫")]:
        s.text(-y,14.0,label,1.50,ink,True)
    for y in [54,-14]:
        x=-y
        s.line([(x-2.15,13.95),(x+2.05,13.95),(x+1.62,14.26)],ink,.19)
        s.line([(x-.95,13.95),(x-.2,14.56),(x+.58,14.56)],ink,.17)
        s.line([(x-.37,13.95),(x+.31,13.41),(x+.95,13.41)],ink,.17)
        s.ellipse(x-2.05,13.95,.25,.25,ink)
    s.save("side.jpg")


def wallpaper():
    # Composición original para las vistas de producto; no se incrusta en el GLB.
    s=PrintSurface((-8,-4.5,8,4.5),150,"#232427")
    for x,y,pattern in [(-4,2.72,"stripes"),(-2,2.72,"plus"),(0,2.72,"grid"),
                        (2,2.72,"stripes"),(-3,1.71,"grid"),(-1,1.71,"stripes"),(1,1.71,"grid")]:
        ink="#393a3c"
        if pattern=="stripes":
            for k in range(6):
                t=k*.155
                s.line([(x+t,y),(x+1,y-1+t),(x+2-t,y)],ink,.060)
        elif pattern=="plus":
            for row in range(3):
                for col in range(5-row*2):
                    a,b=x+.23+row*.37+col*.38,y-.12-row*.36
                    s.line([(a-.10,b),(a+.10,b)],ink,.035)
                    s.line([(a,b-.10),(a,b+.10)],ink,.035)
        else:
            tile=Image.new("RGB",s.image.size,"#232427")
            pen=ImageDraw.Draw(tile)
            for k in range(-4,12):
                u=x+k*.37
                for slope in [-1,1]:
                    pen.line([s.point(u,y),s.point(u+slope*1.08,y-1.08)],fill=ink,width=13)
            mask=Image.new("L",s.image.size)
            ImageDraw.Draw(mask).polygon([s.point(x,y),s.point(x+2,y),s.point(x+1,y-1)],fill=255)
            s.image.paste(tile,mask=mask)
    polygon=[(-2, .70),(-.66,.70),(0,.04),(.66,.70),(2,.70),(0,-1.30)]
    mask=Image.new("L",s.image.size)
    ImageDraw.Draw(mask).polygon([s.point(*p) for p in polygon], fill=255)
    grad=np.zeros((1,s.image.width,3),dtype=np.uint8)
    t=np.clip((np.arange(s.image.width)/s.scale-6)/4,0,1)
    for c,(a,b) in enumerate([(247,255),(69,199),(30,50)]):
        grad[0,:,c]=np.round(a+(b-a)*t)
    s.image.paste(Image.fromarray(grad).resize(s.image.size),mask=mask)
    wordmark(s,-1.88,-2.35,3.76,"#e6e7e7")
    s.save("preview_screen.jpg",96)


def contact_maps():
    # glTF lee el canal rojo de la AO como dato lineal. En el color base,
    # la sombra se codifica en sRGB para que también module la luz directa.
    for name in ("ao_case", "ao_keyboard"):
        gray = np.load(OUT / (name + ".npy"))
        Image.fromarray(gray).save(OUT / (name + ".jpg"), quality=93, optimize=True)
        if name == "ao_keyboard":
            contact = (gray.astype(np.float32) / 255) ** 1.55
            srgb = np.where(contact <= .0031308, contact * 12.92,
                            1.055 * contact ** (1 / 2.4) - .055)
            Image.fromarray(np.rint(srgb * 255).astype(np.uint8)).save(
                OUT / "key_contact.jpg", quality=95, optimize=True)


def composite(source,destination):
    image=np.asarray(Image.open(source).convert("RGBA"),dtype=np.float32)/255
    rgb=image[:,:,:3]
    alpha=image[:,:,3:4]
    background=np.array([245,245,247],dtype=np.float32)/255
    def decode(v):
        return np.where(v<=.04045,v/12.92,((v+.055)/1.055)**2.4)
    value=decode(rgb)*alpha+decode(background)*(1-alpha)
    value=np.where(value<=.0031308,value*12.92,1.055*value**(1/2.4)-.055)
    Image.fromarray(np.rint(np.clip(value,0,1)*255).astype(np.uint8)).save(destination)


if __name__=="__main__" and len(sys.argv)>1 and sys.argv[1]=="--compose":
    composite(sys.argv[2],sys.argv[3])
elif __name__=="__main__" and sys.argv[1:]==["--ao"]:
    contact_maps()
elif __name__=="__main__":
    deck()
    key_print()
    underside()
    side_print()
    wallpaper()
