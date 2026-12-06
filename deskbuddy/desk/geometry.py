"""Reine Rechenfunktionen fürs Desk-Fenster (ohne Windows-Aufrufe, testbar).

Koordinaten: physische Bildschirm-Pixel. u_l = Kopfbreite in logischen px
(config.DESK_SIZES), scale = DPI/96 des Monitors. Rechtecke sind Tupel
(left, top, right, bottom).
"""

import math

from .. import config


def window_size(u_l, scale):
    return (round(config.DESK_W_U * u_l * scale), round(config.DESK_H_U * u_l * scale))


def head_center(win_x, win_y, u_l, scale):
    us = u_l * scale
    return (win_x + config.DESK_W_U / 2 * us, win_y + config.DESK_HEAD_Y_U * us)


def origin_for_head(cx, cy, u_l, scale):
    """Fensterursprung, bei dem die Kopfmitte auf (cx, cy) liegt."""
    us = u_l * scale
    return (round(cx - config.DESK_W_U / 2 * us), round(cy - config.DESK_HEAD_Y_U * us))


def head_rect(win_x, win_y, u_l, scale, costume=True):
    """Kopf-Rechteck (statisch, bis JS die echte Lage meldet)."""
    us = u_l * scale
    cx, cy = head_center(win_x, win_y, u_l, scale)
    hw, hh = config.HEAD_W_U * us / 2, config.HEAD_H_U * us / 2
    extra = config.COSTUME_U * us if costume else 0
    return (cx - hw, cy - hh - extra, cx + hw, cy + hh)


def head_rect_from_css(origin, scale, box, costume_u=None):
    """Kopf-Rechteck aus der JS-Meldung head(cx, cy, w, h) (CSS px relativ zum Fenster)."""
    cx, cy, w, h = box
    ox, oy = origin
    extra = (costume_u if costume_u is not None else config.COSTUME_U) * w * scale
    return (ox + (cx - w / 2) * scale, oy + (cy - h / 2) * scale - extra,
            ox + (cx + w / 2) * scale, oy + (cy + h / 2) * scale)


def floor_y(win_y, u_l, scale):
    return win_y + config.FLOOR_U * u_l * scale


def default_pos(work, u_l, scale):
    """Standardplatz: rechts unten im Arbeitsbereich, Füße knapp über der Taskleiste."""
    us = u_l * scale
    head_right = config.DESK_W_U / 2 * us + config.HEAD_W_U / 2 * us
    x = work[2] - config.DESK_MARGIN_RIGHT * scale - head_right
    y = work[3] - config.DESK_MARGIN_BOTTOM * scale - config.FLOOR_U * us
    return (round(x), round(y))


def clamp_pos(x, y, u_l, scale, work):
    """Fenster so verschieben, dass Kopf (inkl. Kostüm) im Arbeitsbereich bleibt.

    Das Fenster selbst darf über den Rand ragen. Unten zählt die Bodenlinie.
    """
    left, top, right, _ = head_rect(x, y, u_l, scale)
    bottom = floor_y(y, u_l, scale)
    dx = dy = 0.0
    if right > work[2]:
        dx = work[2] - right
    if left + dx < work[0]:
        dx = work[0] - left
    if bottom > work[3]:
        dy = work[3] - bottom
    if top + dy < work[1]:
        dy = work[1] - top
    return (round(x + dx), round(y + dy))


def point_in(pt, rect):
    return rect[0] <= pt[0] < rect[2] and rect[1] <= pt[1] < rect[3]


def grow(rect, frac):
    w, h = rect[2] - rect[0], rect[3] - rect[1]
    return (rect[0] - w * frac, rect[1] - h * frac, rect[2] + w * frac, rect[3] + h * frac)


ENTER_MARGIN = 0.10
LEAVE_MARGIN = 0.18


RADIAL_LEAVE_PX = 4    # Hysterese an der Trefferscheibe des Radialmenüs (physische px)


def shapes_phys(origin, scale, shapes):
    """Formen des Radialmenüs (CSS px relativ zum Fenster) → physische Bildschirm-px."""
    ox, oy = origin
    out = []
    for s in shapes or ():
        if s[0] == "c":
            out.append(("c", ox + s[1] * scale, oy + s[2] * scale, s[3] * scale))
        elif s[0] == "r":
            out.append(("r", ox + s[1] * scale, oy + s[2] * scale, ox + s[3] * scale, oy + s[4] * scale))
    return out


def point_in_shapes(pt, shapes, margin=0):
    """Liegt pt in einer der Formen (('c', cx, cy, r) / ('r', l, t, r, b)), um margin vergrößert?"""
    x, y = pt
    for s in shapes or ():
        if s[0] == "c" and math.hypot(x - s[1], y - s[2]) <= s[3] + margin:
            return True
        if s[0] == "r" and s[1] - margin <= x < s[3] + margin and s[2] - margin <= y < s[4] + margin:
            return True
    return False


def want_interactive(cursor, head, buttons_down, dragging, menu_open, prev, radial=None, work=None, win=None):
    """Soll das Fenster Mausereignisse bekommen (sonst klickdurchlässig)?

    - Ziehen oder offenes natives Menü: immer interaktiv.
    - Rein, wenn der Zeiger im Kopf (+10 %) ist und dabei keine Taste gedrückt ist
      (wer mit gedrückter Taste hereinfährt, zieht gerade etwas anderes).
    - Raus erst, wenn er den Kopf +18 % verlässt (Hysterese).
    - Radialmenü offen (radial = Formen in physischen px): zusätzlich in der Trefferscheibe, soweit sie
      im Arbeitsbereich (work) und im Fenster (win) liegt; Hysterese 4 px.
    """
    if dragging or menu_open:
        return True
    if radial is not None:
        inside = point_in(cursor, grow(head, LEAVE_MARGIN if prev else ENTER_MARGIN)) or (
            point_in_shapes(cursor, radial, RADIAL_LEAVE_PX if prev else 0)
            and (work is None or point_in(cursor, work)) and (win is None or point_in(cursor, win)))
        return inside and (prev or not buttons_down)
    if prev:
        return point_in(cursor, grow(head, LEAVE_MARGIN))
    return point_in(cursor, grow(head, ENTER_MARGIN)) and not buttons_down


def normalize_virtual(px, py, virt):
    """Zeiger auf 0..1 über den ganzen virtuellen Bildschirm (virt = x, y, w, h)."""
    vx, vy, vw, vh = virt
    nx = min(1.0, max(0.0, (px - vx) / max(1, vw)))
    ny = min(1.0, max(0.0, (py - vy) / max(1, vh)))
    return round(nx, 4), round(ny, 4)


def cursor_payload(pt, origin, scale, virt):
    """SSE cursor: x/y wie bisher (0..1), wx/wy in CSS px relativ zur Fensterecke."""
    x, y = normalize_virtual(pt[0], pt[1], virt)
    return {"x": x, "y": y,
            "wx": round((pt[0] - origin[0]) / scale, 1),
            "wy": round((pt[1] - origin[1]) / scale, 1)}


def desk_payload(origin, scale, work):
    """SSE desk: Mitte (mcx, mcy) und Ränder (wl, wt, wr, wb) des Arbeitsbereichs, CSS px relativ zum Fenster."""
    ox, oy = origin
    return {"scale": round(scale, 3),
            "mcx": round(((work[0] + work[2]) / 2 - ox) / scale, 1),
            "mcy": round(((work[1] + work[3]) / 2 - oy) / scale, 1),
            "wl": round((work[0] - ox) / scale, 1), "wt": round((work[1] - oy) / scale, 1),
            "wr": round((work[2] - ox) / scale, 1), "wb": round((work[3] - oy) / scale, 1)}


def ema(prev, sample, dt, tau=None):
    """Exponentielle Glättung mit Zeitkonstante tau (s), unabhängig von der Taktrate."""
    tau = config.DRAG_EMA_S if tau is None else tau
    if dt <= 0:
        return prev
    a = 1 - math.exp(-dt / tau)
    return prev + (sample - prev) * a


# ---------------------------------------------------------------- Vollbild (P7)

QUNS_FULLSCREEN = (2, 3, 4)     # QUNS_BUSY, QUNS_RUNNING_D3D_FULL_SCREEN, QUNS_PRESENTATION_MODE
SHELL_CLASSES = ("Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd")


def fullscreen_hide(quns, fg_own, fg_class, fg_rect, fg_monitor, same_monitor):
    """Soll Funke wegen einer Vollbild-Anwendung verschwinden?

    quns: Ergebnis von SHQueryUserNotificationState (None = unbekannt).
    Sonst: Vordergrundfenster (nicht unseres, nicht Desktop/Taskleiste) deckt
    genau seinen Monitor (rcMonitor) – und das ist Funkes Monitor.
    """
    if quns in QUNS_FULLSCREEN:
        return True
    if fg_own or fg_class in SHELL_CLASSES or not fg_rect or not fg_monitor:
        return False
    return bool(same_monitor) and tuple(fg_rect) == tuple(fg_monitor)
