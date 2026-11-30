# Pinta la serigrafía del frontal del Rigol DS1102D (303 × 143 mm, sin los pies) a partir de medidas tomadas de
# fotos de referencia. Coordenadas en mm desde la esquina de arriba a la izquierda del frontal.
# Salida: front.png (12 px/mm). Las teclas de goma se proyectan desde esta misma textura, así que aquí se pinta
# también su color y su leyenda, y alrededor de cada una la ranura oscura del panel.
import json, math, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W_MM, H_MM = 303.0, 143.0
SS = 24                     # px/mm al dibujar; se reduce a OUT
OUT = 12
FONTS = 'C:/Windows/Fonts/'

img = Image.new('RGB', (int(W_MM * SS), int(H_MM * SS)), '#dcdad2')
d = ImageDraw.Draw(img)

def P(v): return v * SS
def box(x0, y0, x1, y1): return [P(x0), P(y0), P(x1), P(y1)]
def rrect(x0, y0, x1, y1, r, fill=None, outline=None, width=0.0):
    d.rounded_rectangle(box(x0, y0, x1, y1), radius=P(r), fill=fill, outline=outline, width=max(1, int(P(width))) if outline else 0)
def font(name, cap_mm):
    # tamaño de letra para una altura de mayúscula dada (la altura de mayúscula ≈ 0,716 del cuerpo en Arial)
    return ImageFont.truetype(FONTS + name, max(4, int(P(cap_mm) / 0.716)))
def text(x, y, s, name='ARIALN.TTF', cap=2.0, fill='#3a3a3a', anchor='mm'):
    d.text((P(x), P(y)), s, font=font(name, cap), fill=fill, anchor=anchor)

BLUE = '#2f62a6'
INK = '#262626'
FAINT = '#c4c2bb'

# ── Mitad izquierda: placa del nombre, alrededor de la pantalla, USB y conector del analizador lógico ──
rrect(21.5, 4.6, 164.5, 14.9, 2.4, fill='#d1cfc7')
d.line([P(22), P(14.9), P(164), P(14.9)], fill='#e9e7e0', width=int(P(0.25)))
rrect(22.5, 5.8, 53.5, 13.9, 0.6, fill='#f2d01a')
text(38.0, 9.95, 'RIGOL', 'ROCKEB.TTF', 5.6, '#141414')
text(56.0, 10.9, 'DS1102D', 'arial.ttf', 4.4, '#3c3c3c', 'ls')
text(56.2, 13.6, 'DIGITAL   OSCILLOSCOPE', 'arial.ttf', 1.15, '#4a4a4a', 'ls')
text(161.0, 9.6, '2+16 Channel', 'ARIALN.TTF', 1.75, '#454545', 'rs')
text(161.0, 12.9, '100MHz  1GSa/s', 'ARIALN.TTF', 1.75, '#454545', 'rs')
# MENU ON/OFF, en relieve (casi del color del frontal)
text(172.8, 15.2, 'MENU', 'ARIALN.TTF', 1.7, FAINT)
text(172.8, 18.6, 'ON/OFF', 'ARIALN.TTF', 1.5, FAINT)
# Ranura alrededor del botón redondo y de las cinco teclas laterales
d.ellipse(box(172.8 - 4.1, 26.4 - 4.1, 172.8 + 4.1, 26.4 + 4.1), fill='#8d8c87')
d.ellipse(box(172.8 - 3.5, 26.4 - 3.5, 172.8 + 3.5, 26.4 + 3.5), fill='#f1f0ec')
for y in (41.0, 55.5, 69.4, 84.0, 98.6):
    rrect(172.8 - 6.6, y - 3.8, 172.8 + 6.6, y + 3.8, 2.9, fill='#2c3640')
    rrect(172.8 - 5.9, y - 3.1, 172.8 + 5.9, y + 3.1, 2.5, fill='#6f93ae')
# Hueco del USB y del conector, un poco más oscuros, y los rótulos en relieve
rrect(48.0, 123.0, 67.4, 142.0, 3.0, fill='#d0cec6')
rrect(86.5, 121.6, 156.5, 139.2, 3.0, fill='#d3d1c9')
for i, s in enumerate(('LOGIC', 'ANALYZER', 'IN')):
    text(162.2, 127.4 + i * 3.4, s, 'ARIALN.TTF', 1.6, FAINT)
# Icono USB en relieve
d.line([P(53.5), P(127.0), P(61.5), P(127.0)], fill=FAINT, width=int(P(0.35)))
d.polygon([(P(61.5), P(126.2)), (P(63.0), P(127.0)), (P(61.5), P(127.8))], fill=FAINT)
d.ellipse(box(52.6, 126.1, 54.4, 127.9), fill=FAINT)

# ── Panel de mandos (derecha): una pieza aparte, algo más fría ──
rrect(185.5, 4.0, 298.0, 140.0, 4.5, fill='#c9cbca')
rrect(185.8, 4.3, 297.7, 139.7, 4.3, fill='#e2e4e3')

def section(x0, y0, x1, y1, title, title_x=None):
    # Recuadro azul con el título sobre una barra gruesa arriba, como en el real
    lw = 0.38
    rrect(x0, y0, x1, y1, 2.2, outline=BLUE, width=lw)
    d.rectangle(box(x0 + 0.4, y0 - 0.55, x1 - 0.4, y0 + 0.55), fill=BLUE)
    tx = title_x if title_x is not None else (x0 + x1) / 2
    f = font('arialbd.ttf', 2.35)
    tw = d.textlength(title, font=f) / SS
    d.rectangle(box(tx - tw / 2 - 1.0, y0 - 1.3, tx + tw / 2 + 1.0, y0 + 1.3), fill='#e2e4e3')
    d.text((P(tx), P(y0 + 0.05)), title, font=f, fill=BLUE, anchor='mm')

def key(cx, cy, w, h, label, fill='#ecebe7', cap=1.95, ink=INK, r=None, name='ARIALN.TTF'):
    r = r if r is not None else h / 2
    rrect(cx - w / 2 - 0.65, cy - h / 2 - 0.65, cx + w / 2 + 0.65, cy + h / 2 + 0.65, r + 0.6, fill='#3d3f42')
    rrect(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, r, fill=fill)
    if label:
        text(cx, cy + 0.05, label, name, cap, ink)

# MENU y RUN CONTROL
section(204.5, 9.8, 258.0, 37.6, 'MENU')
section(259.2, 9.8, 297.0, 37.6, 'RUN CONTROL')
for row, y in ((('Measure', 'Acquire', 'Storage'), 18.0), (('Cursor', 'Display', 'Utility'), 30.8)):
    for x, s in zip((212.2, 229.1, 246.0), row):
        key(x, y, 12.6, 5.6, s, cap=1.75)
key(265.6, 23.2, 11.6, 6.0, 'AUTO', cap=1.6)
key(288.0, 23.2, 15.0, 6.0, 'RUN/STOP', fill='#eee9a6', cap=1.6)

# Mando de función: el icono de girar y el de pulsar
cx, cy = 194.0, 16.6
d.arc(box(cx - 2.6, cy - 2.6, cx + 2.6, cy + 2.6), start=-60, end=230, fill='#8a2c25', width=int(P(0.85)))
d.polygon([(P(cx - 3.6), P(cy - 1.6)), (P(cx - 1.0), P(cy - 2.4)), (P(cx - 2.6), P(cy + 0.2))], fill='#8a2c25')

def push_icon(x, y, label):
    # el «pulsar para» de los mandos: una mano estilizada sobre una flecha, y la palabra debajo
    d.line([P(x - 1.2), P(y - 2.4), P(x + 1.2), P(y - 3.2)], fill=INK, width=int(P(0.3)))
    d.rectangle(box(x - 0.9, y - 1.6, x + 0.9, y + 0.3), fill=INK)
    d.polygon([(P(x - 1.4), P(y + 0.3)), (P(x + 1.4), P(y + 0.3)), (P(x), P(y + 1.6))], fill=INK)
    d.rectangle(box(x - 1.7, y + 1.7, x + 1.7, y + 2.2), fill=INK)
    text(x, y + 3.3, label, 'ARIALN.TTF', 0.85, INK)

push_icon(200.2, 22.6, '')
section(186.5, 40.8, 239.6, 106.0, 'VERTICAL')
section(239.6, 40.8, 270.4, 106.0, 'HORIZONTAL')
section(270.4, 40.8, 297.0, 106.0, 'TRIGGER')

# Botones de canal sobre sus fondos de color
chans = (('CH1', 43.0, 53.5, '#f2cf17', '#f6f3cf'), ('CH2', 55.5, 66.0, '#2fb2e2', '#eaf4d6'),
         ('MATH', 68.0, 78.5, '#2c3788', '#a3acc9'), ('REF', 80.5, 91.7, '#e7e8ee', '#b9bfcd'),
         ('LA', 93.0, 104.0, '#86c23c', '#f1f0cf'))
for name, y0, y1, bg, pill in chans:
    rrect(187.2, y0, 202.6, y1, 1.6, fill=bg)
for name, y0, y1, bg, pill in chans:
    key(195.6, (y0 + y1) / 2, 12.6, 6.0, name, fill=pill, cap=2.1)
# La llave que une los botones y sigue hasta OFF
lw = int(P(0.28))
d.line([P(201.9), P(48.2), P(206.5), P(48.2)], fill=INK, width=lw)
d.line([P(206.5), P(48.2), P(206.5), P(98.6)], fill=INK, width=lw)
for y in (60.75, 86.1, 98.6):
    d.line([P(201.9), P(y), P(206.5), P(y)], fill=INK, width=lw)
d.line([P(201.9), P(73.25), P(217.0), P(73.25)], fill=INK, width=lw)

def updown(x, y):
    d.polygon([(P(x - 1.0), P(y - 0.3)), (P(x + 1.0), P(y - 0.3)), (P(x), P(y - 1.6))], outline=INK, width=int(P(0.18)))
    d.polygon([(P(x - 1.0), P(y + 0.3)), (P(x + 1.0), P(y + 0.3)), (P(x), P(y + 1.6))], outline=INK, width=int(P(0.18)))
def leftright(x, y):
    d.polygon([(P(x - 0.3), P(y - 1.0)), (P(x - 0.3), P(y + 1.0)), (P(x - 1.6), P(y))], outline=INK, width=int(P(0.18)))
    d.polygon([(P(x + 0.3), P(y - 1.0)), (P(x + 0.3), P(y + 1.0)), (P(x + 1.6), P(y))], outline=INK, width=int(P(0.18)))

# Vertical
updown(215.8, 49.1); text(225.8, 49.1, 'POSITION', 'ARIALN.TTF', 1.5)
push_icon(234.6, 53.6, 'Zero')
key(223.2, 73.25, 11.6, 5.6, 'OFF', cap=1.7)
updown(215.8, 84.3); text(223.6, 84.3, 'SCALE', 'ARIALN.TTF', 1.5)
push_icon(234.6, 87.6, 'Vernier')
text(212.4, 104.0, 'V', 'ARIALN.TTF', 1.6); text(234.0, 104.0, 'mV', 'ARIALN.TTF', 1.6)
for sx, a0, a1 in ((214.6, 110, 160), (232.6, 20, 70)):
    d.arc(box(223.7 - 11.6, 93.0 - 11.6, 223.7 + 11.6, 93.0 + 11.6), start=a0, end=a1, fill='#3a6fb3', width=int(P(0.35)))
# Horizontal
leftright(244.6, 49.1); text(255.2, 49.1, 'POSITION', 'ARIALN.TTF', 1.5); leftright(265.8, 49.1)
push_icon(266.0, 53.6, 'Zero')
key(254.4, 73.25, 11.6, 5.6, 'MENU', cap=1.7)
leftright(244.6, 84.3); text(255.2, 84.3, 'SCALE', 'ARIALN.TTF', 1.5); leftright(265.8, 84.3)
push_icon(266.0, 87.6, 'Zoom')
text(244.4, 104.0, 'S', 'ARIALN.TTF', 1.6); text(266.0, 104.0, 'nS', 'ARIALN.TTF', 1.6)
for a0, a1 in ((110, 160), (20, 70)):
    d.arc(box(255.0 - 11.6, 93.0 - 11.6, 255.0 + 11.6, 93.0 + 11.6), start=a0, end=a1, fill='#3a6fb3', width=int(P(0.35)))
# Trigger
updown(278.4, 49.1); text(285.6, 49.1, 'LEVEL', 'ARIALN.TTF', 1.5)
push_icon(294.0, 53.6, 'Zero')
key(284.2, 73.25, 11.0, 5.6, 'MENU', cap=1.7)
key(284.2, 86.0, 11.0, 5.6, '50%', cap=1.7)
key(284.2, 98.6, 11.0, 5.6, 'FORCE', cap=1.6)
text(293.4, 98.9, 'Local', 'ARIALN.TTF', 1.45, '#5a6f8e')

# Fila de BNC: rótulos, rayas de color y los platos alrededor de cada toma
for x, label, color in ((202.0, 'CH 1', '#f2cf17'), (234.0, 'CH 2', '#2fb2e2'), (266.5, 'EXT TRIG', None)):
    text(x, 109.2, label, 'ARIALN.TTF', 2.0, INK)
    if color:
        for side in (-1, 1):
            d.rectangle(box(x + side * 6.2 - 2.0, 108.9, x + side * 6.2 + 2.0, 109.6), fill=color)
    d.ellipse(box(x - 10.4, 123.0 - 10.4, x + 10.4, 123.0 + 10.4), fill='#d4d6d5')
    d.ellipse(box(x - 9.8, 123.0 - 9.8, x + 9.8, 123.0 + 9.8), fill='#eceeed')
text(188.4, 124.4, 'X', 'arialbd.ttf', 2.3, INK)
text(220.4, 124.4, 'Y', 'arialbd.ttf', 2.3, INK)
tx, ty = 250.2, 121.6
d.polygon([(P(tx), P(ty - 2.2)), (P(tx - 2.4), P(ty + 1.8)), (P(tx + 2.4), P(ty + 1.8))], outline=INK, width=int(P(0.25)))
text(tx, ty + 0.4, '!', 'arialbd.ttf', 1.4, INK)
for i, s in enumerate(('All Inputs', '1MΩ//15pF', '300V RMS', 'CAT I')):
    text(tx, ty + 4.6 + i * 2.6, s, 'ARIALN.TTF', 1.3, INK)
# Compensación de la sonda
rrect(282.4, 113.6, 290.2, 135.0, 1.6, fill='#c5c7c6')
rrect(283.0, 114.2, 289.6, 134.4, 1.3, fill='#d9dbda')
sx, sy = 294.6, 118.3
d.line([(P(sx - 2.0), P(sy + 1.2)), (P(sx - 1.0), P(sy + 1.2)), (P(sx - 1.0), P(sy - 1.2)), (P(sx + 0.8), P(sy - 1.2)),
        (P(sx + 0.8), P(sy + 1.2)), (P(sx + 2.0), P(sy + 1.2))], fill=INK, width=int(P(0.3)))
gx, gy = 294.6, 130.6
d.line([P(gx), P(gy - 2.0), P(gx), P(gy)], fill=INK, width=int(P(0.3)))
for i, w in enumerate((2.0, 1.3, 0.6)):
    d.line([P(gx - w), P(gy + i * 0.8), P(gx + w), P(gy + i * 0.8)], fill=INK, width=int(P(0.3)))

out = img.resize((int(W_MM * OUT), int(H_MM * OUT)), Image.LANCZOS)
out.save(sys.argv[1] if len(sys.argv) > 1 else 'front.png')
print('ok', out.size)
