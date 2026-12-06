"""Erzeugt web/funke.ico (32×32 und 16×16, 32-bit BGRA) – nur Standardbibliothek.

Funke-Gesicht: dunkler, abgerundeter Kopf mit zwei hellblauen Kapsel-Augen.
Einmalig ausführen:  .venv\\Scripts\\python.exe tools\\make_icon.py
"""

import struct
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "web" / "funke.ico"
SUPER = 4   # Unterabtastung je Achse (weiche Kanten)

HEAD_TOP, HEAD_BOTTOM = (0x2B, 0x2E, 0x38), (0x14, 0x16, 0x1C)
RIM = (0x55, 0x5A, 0x68)
EYE_TOP, EYE_BOTTOM = (0xEA, 0xF6, 0xFF), (0x7C, 0xC4, 0xFF)


def in_round_rect(x, y, cx, cy, hw, hh, r):
    dx = max(abs(x - cx) - (hw - r), 0.0)
    dy = max(abs(y - cy) - (hh - r), 0.0)
    return dx * dx + dy * dy <= r * r


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def sample(x, y):
    """Farbe (r, g, b, a) an Position x, y in Einheiten 0..1."""
    # Augen (Kapseln: Breite 0.13, Höhe 0.30, Mitte leicht über der Kopfmitte)
    for ex in (0.34, 0.66):
        if in_round_rect(x, y, ex, 0.48, 0.065, 0.15, 0.065):
            return (*mix(EYE_TOP, EYE_BOTTOM, (y - 0.33) / 0.30), 255)
    # Kopf: abgerundetes Rechteck, oben heller, dünner Rand
    if in_round_rect(x, y, 0.5, 0.5, 0.47, 0.41, 0.22):
        if not in_round_rect(x, y, 0.5, 0.5, 0.47 - 0.035, 0.41 - 0.035, 0.22 - 0.035):
            return (*RIM, 255)
        return (*mix(HEAD_TOP, HEAD_BOTTOM, (y - 0.09) / 0.82), 255)
    return (0, 0, 0, 0)


def render(size):
    """BGRA-Zeilen von unten nach oben (BMP-Reihenfolge)."""
    rows = []
    n = SUPER * SUPER
    for py in range(size):
        row = bytearray()
        for px in range(size):
            acc = [0.0, 0.0, 0.0, 0.0]
            for sy in range(SUPER):
                for sx in range(SUPER):
                    r, g, b, a = sample((px + (sx + 0.5) / SUPER) / size, (py + (sy + 0.5) / SUPER) / size)
                    acc[0] += r * a
                    acc[1] += g * a
                    acc[2] += b * a
                    acc[3] += a
            a = acc[3] / n
            if a > 0:
                r, g, b = (acc[i] / acc[3] for i in range(3))
            else:
                r = g = b = 0
            row += bytes((round(b), round(g), round(r), round(a)))
        rows.append(bytes(row))
    return b"".join(reversed(rows))


def image_entry(size):
    pixels = render(size)
    mask_stride = ((size + 31) // 32) * 4
    mask = bytes(mask_stride * size)          # alles 0: Alpha entscheidet
    header = struct.pack("<IiiHHIIiiII", 40, size, size * 2, 1, 32, 0, len(pixels) + len(mask), 0, 0, 0, 0)
    return header + pixels + mask


def build(sizes=(32, 16)):
    images = [image_entry(s) for s in sizes]
    out = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    for s, img in zip(sizes, images):
        out += struct.pack("<BBBBHHII", s, s, 0, 0, 1, 32, len(img), offset)
        offset += len(img)
    return out + b"".join(images)


if __name__ == "__main__":
    OUT.write_bytes(build())
    print(f"geschrieben: {OUT} ({OUT.stat().st_size} Bytes)")
