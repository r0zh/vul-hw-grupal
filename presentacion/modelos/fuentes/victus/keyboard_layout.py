"""Distribución ISO española en milímetros, compartida por malla y serigrafía."""

MAIN_LEFT = -169.25
PITCH = 17.75
PAD_LEFT = 100.85
PAD_PITCH = 17.0
ROWS = (68.5, 52.6, 34.45, 16.3, -1.85, -20.0)
KEY_BOUNDS = (-171.5, -30.0, 171.5, 75.5)
DECK_BOUNDS = (-178.95, -127.5, 178.95, 127.5)


def make_layout():
    keys = []

    def add(name, label, x, y, w, h, shape="rect"):
        keys.append(dict(name=name, label=label, x=x, y=y, w=w, h=h, shape=shape))

    def row(index, items):
        pos = MAIN_LEFT
        for number, item in enumerate(items):
            label, units = item if isinstance(item, tuple) else (item, 1)
            width = units * PITCH
            if label is not None:
                add(f"r{index}_{number:02d}", label, pos + width / 2,
                    ROWS[index], width - 1.48, 10.9 if index == 0 else 16.55)
            pos += width
        assert abs(pos - MAIN_LEFT - 15 * PITCH) < 0.01

    row(0, ["esc", "F1|?", "F2|sun-", "F3|sun+", "F4|screen", "F5|light",
            "F6|mute", "F7|vol-", "F8|vol+", "F9|prev", "F10|play",
            "F11|next", "F12|plane", "power", "supr"])
    row(1, ["ª|º", "!|1", '"|2|@', "·|3|#", "$|4", "%|5", "&|6|¬", "/|7",
            "(|8", ")|9", "=|0", "?|'", "¿|¡", ("back", 2)])
    row(2, [("tab", 1.5), *"QWERTYUIOP", "^|`|[", "*|+|]", (None, 1.5)])
    row(3, [("bloq mayús", 1.75), *"ASDFGHJKLÑ", "¨|´|{", "Ç|}", (None, 1.25)])
    row(4, [("shift", 1.25), ">|<", *"ZXCVBNM", ";|,", ":|.", "_|-", ("shift", 2.75)])
    row(5, [("ctrl", 1.15), "fn", "windows", "alt", ("", 5.45),
            ("alt gr", 1.05), ("ctrl", 1.35), "left", (None, 1), "right"])
    center = MAIN_LEFT + 13.5 * PITCH
    add("arrow_up", "up", center, ROWS[5] + 4.4, PITCH - 1.48, 7.73)
    add("arrow_down", "down", center, ROWS[5] - 4.4, PITCH - 1.48, 7.73)
    add("iso_enter", "enter", MAIN_LEFT + 14.25 * PITCH, (ROWS[2] + ROWS[3]) / 2,
        1.5 * PITCH - 1.48, 34.7, "iso")

    pad = [
        ["diamond", "calc", "insert", "imp pnt"],
        ["bloq num", "/", "×", "−"],
        ["7|inicio", "8|↑", "9|re pág", None],
        ["4|←", "5", "6|→", None],
        ["1|fin", "2|↓", "3|av pág", None],
        [None, None, ".|supr", None],
    ]
    for r, labels in enumerate(pad):
        for c, label in enumerate(labels):
            if label:
                add(f"pad_{r}_{c}", label, PAD_LEFT + (c + .5) * PAD_PITCH,
                    ROWS[r], PAD_PITCH - 1.48, 10.9 if r == 0 else 16.55)
    for r, label in [(2, "+"), (4, "intro")]:
        add("pad_tall_" + str(r), label, PAD_LEFT + 3.5 * PAD_PITCH,
            (ROWS[r] + ROWS[r + 1]) / 2, PAD_PITCH - 1.48, 34.7)
    add("pad_zero", "0|ins", PAD_LEFT + PAD_PITCH, ROWS[5], 2 * PAD_PITCH - 1.48, 16.55)
    return keys
