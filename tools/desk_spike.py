"""Machbarkeits-Spike (P0): transparentes, klickdurchlässiges pywebview-Fenster.

Aufruf:  .venv\\Scripts\\python.exe tools\\desk_spike.py
Öffnet kurz ein magentafarbenes Referenzfenster (tkinter, eigener Prozess)
und darüber ein transparentes pywebview-Fenster mit einem Kreis. Bewegt den
Mauszeiger kurz (danach zurück), klickt einmal auf den Kreis und einmal
daneben. Ergebnis als JSON-Zeile "RESULT {...}" auf stdout. Beendet sich
nach spätestens ~25 s selbst.

Zweimal starten: der zweite Lauf meldet, ob localStorage überlebt hat.
"""

import ctypes
import json
import os
import subprocess
import sys
import threading
import time
from ctypes import wintypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

user32 = ctypes.WinDLL("user32", use_last_error=True)
gdi32 = ctypes.WinDLL("gdi32", use_last_error=True)
dwmapi = ctypes.WinDLL("dwmapi")

TK_RECT = (200, 200, 520, 520)          # physische px: x, y, w, h
WIN_POS = (260, 240)                    # physische px, Fenster-Ursprung
HTML_PORT = 8797
TIMEOUT_S = 25
SHOT_DIR = os.environ.get("SPIKE_SHOTS")          # optional: BMP-Ausschnitte speichern
TK_COLOR = os.environ.get("SPIKE_BG", "#FF00FF")

GWL_EXSTYLE = -20
WS_EX_TRANSPARENT = 0x20
WS_EX_LAYERED = 0x80000
WS_EX_NOACTIVATE = 0x08000000
LWA_ALPHA = 2
GA_ROOT = 2
SWP_NOSIZE, SWP_NOZORDER, SWP_NOACTIVATE, SWP_FRAMECHANGED = 0x1, 0x4, 0x10, 0x20


# ---------------------------------------------------------------- ctypes

def _sig(fn, res, *args):
    fn.restype = res
    fn.argtypes = args
    return fn


_sig(user32.GetWindowLongPtrW, ctypes.c_ssize_t, wintypes.HWND, ctypes.c_int)
_sig(user32.SetWindowLongPtrW, ctypes.c_ssize_t, wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t)
_sig(user32.SetLayeredWindowAttributes, wintypes.BOOL, wintypes.HWND, wintypes.COLORREF,
     wintypes.BYTE, wintypes.DWORD)
_sig(user32.WindowFromPoint, wintypes.HWND, wintypes.POINT)
_sig(user32.GetAncestor, wintypes.HWND, wintypes.HWND, wintypes.UINT)
_sig(user32.GetForegroundWindow, wintypes.HWND)
_sig(user32.SetWindowPos, wintypes.BOOL, wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int,
     ctypes.c_int, ctypes.c_int, wintypes.UINT)
_sig(user32.GetDpiForWindow, wintypes.UINT, wintypes.HWND)
_sig(user32.GetDC, wintypes.HDC, wintypes.HWND)
_sig(user32.ReleaseDC, ctypes.c_int, wintypes.HWND, wintypes.HDC)
_sig(user32.GetClassNameW, ctypes.c_int, wintypes.HWND, wintypes.LPWSTR, ctypes.c_int)
_sig(user32.GetWindowRect, wintypes.BOOL, wintypes.HWND, ctypes.POINTER(wintypes.RECT))
_sig(gdi32.CreateCompatibleDC, wintypes.HDC, wintypes.HDC)
_sig(gdi32.CreateCompatibleBitmap, wintypes.HBITMAP, wintypes.HDC, ctypes.c_int, ctypes.c_int)
_sig(gdi32.SelectObject, wintypes.HGDIOBJ, wintypes.HDC, wintypes.HGDIOBJ)
_sig(gdi32.BitBlt, wintypes.BOOL, wintypes.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_int,
     ctypes.c_int, wintypes.HDC, ctypes.c_int, ctypes.c_int, wintypes.DWORD)
_sig(gdi32.GetPixel, wintypes.COLORREF, wintypes.HDC, ctypes.c_int, ctypes.c_int)
_sig(gdi32.DeleteObject, wintypes.BOOL, wintypes.HGDIOBJ)
_sig(gdi32.DeleteDC, wintypes.BOOL, wintypes.HDC)
_sig(gdi32.CreateRectRgn, wintypes.HRGN, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int)
_sig(dwmapi.DwmSetWindowAttribute, ctypes.HRESULT, wintypes.HWND, wintypes.DWORD,
     ctypes.c_void_p, wintypes.DWORD)


class DWM_BLURBEHIND(ctypes.Structure):
    _fields_ = [("dwFlags", wintypes.DWORD), ("fEnable", wintypes.BOOL),
                ("hRgnBlur", wintypes.HRGN), ("fTransitionOnMaximized", wintypes.BOOL)]


_sig(dwmapi.DwmEnableBlurBehindWindow, ctypes.HRESULT, wintypes.HWND, ctypes.POINTER(DWM_BLURBEHIND))


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD),
                ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD),
                ("dwExtraInfo", ctypes.c_size_t)]


class INPUT(ctypes.Structure):
    class _U(ctypes.Union):
        _fields_ = [("mi", MOUSEINPUT), ("_pad", ctypes.c_byte * 32)]
    _anonymous_ = ("u",)
    _fields_ = [("type", wintypes.DWORD), ("u", _U)]


_sig(user32.SendInput, wintypes.UINT, wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int)
MOUSEEVENTF_MOVE, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP = 0x1, 0x2, 0x4


def make_dpi_aware():
    try:
        if user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4)):
            return "PMv2"
    except AttributeError:
        pass
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
        return "PM"
    except Exception:
        user32.SetProcessDPIAware()
        return "system"


def class_name(hwnd):
    buf = ctypes.create_unicode_buffer(256)
    user32.GetClassNameW(hwnd, buf, 256)
    return buf.value


def cursor():
    p = wintypes.POINT()
    user32.GetCursorPos(ctypes.byref(p))
    return p.x, p.y


def pixel(x, y):
    """Farbe des Bildschirms an (x, y) per BitBlt (mit CAPTUREBLT)."""
    sdc = user32.GetDC(None)
    mdc = gdi32.CreateCompatibleDC(sdc)
    bmp = gdi32.CreateCompatibleBitmap(sdc, 1, 1)
    old = gdi32.SelectObject(mdc, bmp)
    gdi32.BitBlt(mdc, 0, 0, 1, 1, sdc, x, y, 0x00CC0020 | 0x40000000)
    c = gdi32.GetPixel(mdc, 0, 0)
    gdi32.SelectObject(mdc, old)
    gdi32.DeleteObject(bmp)
    gdi32.DeleteDC(mdc)
    user32.ReleaseDC(None, sdc)
    return (c & 0xFF, (c >> 8) & 0xFF, (c >> 16) & 0xFF)


def save_bmp(path, x, y, w, h):
    """Bildschirmausschnitt als 24-bit-BMP speichern (Diagnose)."""
    import struct
    sdc = user32.GetDC(None)
    mdc = gdi32.CreateCompatibleDC(sdc)
    bmp = gdi32.CreateCompatibleBitmap(sdc, w, h)
    old = gdi32.SelectObject(mdc, bmp)
    gdi32.BitBlt(mdc, 0, 0, w, h, sdc, x, y, 0x00CC0020 | 0x40000000)
    stride = (w * 3 + 3) & ~3
    hdr = struct.pack("<IiiHHIIiiII", 40, w, h, 1, 24, 0, stride * h, 0, 0, 0, 0)
    buf = ctypes.create_string_buffer(stride * h)
    gdi32.GetDIBits.argtypes = (wintypes.HDC, wintypes.HBITMAP, wintypes.UINT, wintypes.UINT,
                                ctypes.c_void_p, ctypes.c_void_p, wintypes.UINT)
    bi = ctypes.create_string_buffer(hdr + bytes(16))
    gdi32.SelectObject(mdc, old)
    gdi32.GetDIBits(mdc, bmp, 0, h, buf, bi, 0)
    gdi32.DeleteObject(bmp)
    gdi32.DeleteDC(mdc)
    user32.ReleaseDC(None, sdc)
    with open(path, "wb") as f:
        f.write(b"BM" + struct.pack("<IHHI", 14 + 40 + len(buf.raw), 0, 0, 54) + hdr + buf.raw)


def is_magenta(rgb):
    r, g, b = rgb
    return r > 200 and g < 60 and b > 200


def root_at(x, y):
    h = user32.WindowFromPoint(wintypes.POINT(x, y))
    return h, user32.GetAncestor(h, GA_ROOT) if h else None


def apply_transparency(hwnd):
    """DWM-Fix aus pywebview-Master (PR #1903)."""
    v = ctypes.c_int(1)   # DWMSBT_NONE
    hr1 = dwmapi.DwmSetWindowAttribute(hwnd, 38, ctypes.byref(v), 4)
    bb = DWM_BLURBEHIND(dwFlags=0x1 | 0x2, fEnable=True,
                        hRgnBlur=gdi32.CreateRectRgn(0, 0, -1, -1), fTransitionOnMaximized=False)
    hr2 = dwmapi.DwmEnableBlurBehindWindow(hwnd, ctypes.byref(bb))
    return hr1, hr2


def set_ex(hwnd, add=0, remove=0):
    ex = user32.GetWindowLongPtrW(hwnd, GWL_EXSTYLE)
    new = (ex | add) & ~remove
    user32.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new)
    return new


def send_mouse(flags, dx=0, dy=0):
    i = INPUT(type=0)
    i.mi = MOUSEINPUT(dx, dy, 0, flags, 0, 0)
    user32.SendInput(1, ctypes.byref(i), ctypes.sizeof(INPUT))


def safe_click(allowed_roots):
    """Klickt nur, wenn unter dem Zeiger eines der eigenen Testfenster liegt.

    Bewegt der Nutzer die Maus währenddessen, landet der Klick sonst in
    einer fremden Anwendung.
    """
    root = root_at(*cursor())[1]
    if root not in allowed_roots:
        return False
    send_mouse(MOUSEEVENTF_LEFTDOWN)
    time.sleep(0.08)
    send_mouse(MOUSEEVENTF_LEFTUP)
    return True


# ---------------------------------------------------------------- Seiten

PAGE = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:transparent;overflow:hidden}
#c{position:absolute;left:50%;top:50%;width:140px;height:140px;margin:-70px 0 0 -70px;
border-radius:50%;background:#20c040}
#h{position:absolute;left:8px;bottom:8px;width:40px;height:40px;background:rgba(0,0,255,.5)}
</style></head><body><div id="c"></div><div id="h"></div><script>
const rep = d => window.pywebview && window.pywebview.api.report(d);
function boot(){
  let prev = null; try { prev = localStorage.getItem('probe'); localStorage.setItem('probe', String(Date.now())); }
  catch(e){ prev = 'ERR ' + e; }
  let ac = null, st = 'none';
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); st = ac.state; } catch(e){ st = 'ERR ' + e; }
  rep({kind:'boot', probe: prev, audio0: st});
  setTimeout(() => rep({kind:'audio', audio: ac ? ac.state : st}), 800);
  let moves = 0;
  addEventListener('pointermove', e => { if (++moves % 5 === 1) rep({kind:'move', x:e.clientX, y:e.clientY, n:moves}); });
  addEventListener('pointerdown', e => rep({kind:'down', x:e.clientX, y:e.clientY, b:e.button}));
  addEventListener('pointerup', e => rep({kind:'up', x:e.clientX, y:e.clientY}));
}
if (window.pywebview && window.pywebview.api && window.pywebview.api.report) boot();
else addEventListener('pywebviewready', boot);
</script></body></html>"""


class PageHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = PAGE.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


# ---------------------------------------------------------------- tk-Referenz

def run_tk():
    make_dpi_aware()
    import tkinter as tk
    x, y, w, h = TK_RECT
    root = tk.Tk()
    root.overrideredirect(True)
    root.geometry(f"{w}x{h}+{x}+{y}")
    root.configure(bg=TK_COLOR)
    root.attributes("-topmost", True)
    root.bind("<Button-1>", lambda e: print(f"TKCLICK {e.x_root} {e.y_root}", flush=True))
    root.after(TIMEOUT_S * 1000 + 3000, root.destroy)
    print("TKREADY", flush=True)
    root.mainloop()


# ---------------------------------------------------------------- Spike

class Api:
    def __init__(self):
        self.lock = threading.Lock()
        self.reports = []

    def report(self, d):
        with self.lock:
            self.reports.append((round(time.time(), 2), d))

    def of(self, kind):
        with self.lock:
            return [d for _, d in self.reports if d.get("kind") == kind]


def main():
    dpi_mode = make_dpi_aware()
    os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = (
        "--autoplay-policy=no-user-gesture-required --disable-features=ElasticOverscroll")
    start_cursor = cursor()
    res = {"dpi_mode": dpi_mode, "start_cursor": start_cursor}
    fg0 = user32.GetForegroundWindow()
    res["fg_before"] = [fg0, class_name(fg0)]

    tk_proc = subprocess.Popen([sys.executable, __file__, "--tk"], stdout=subprocess.PIPE,
                               text=True, bufsize=1)
    tk_lines = []

    def read_tk():
        for line in tk_proc.stdout:
            tk_lines.append(line.strip())
    threading.Thread(target=read_tk, daemon=True).start()
    t0 = time.time()
    while "TKREADY" not in tk_lines and time.time() - t0 < 8:
        time.sleep(0.05)
    time.sleep(0.4)

    srv = ThreadingHTTPServer(("127.0.0.1", HTML_PORT), PageHandler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    import webview   # erst nach DPI und Env-Variable

    api = Api()
    win = webview.create_window(
        "FunkeSpike", url=f"http://127.0.0.1:{HTML_PORT}/", js_api=api, width=286, height=312,
        x=WIN_POS[0], y=WIN_POS[1], transparent=True, frameless=True, on_top=True,
        easy_drag=False, focus=False, resizable=False, shadow=False, background_color="#000000")

    def finish():
        user32.SetCursorPos(*start_cursor)
        try:
            win.destroy()
        except Exception as e:
            res.setdefault("errors", []).append(f"destroy: {e!r}")

    def watchdog():
        time.sleep(TIMEOUT_S)
        user32.SetCursorPos(*start_cursor)
        res["timeout"] = True
        print("RESULT " + json.dumps(res, default=str), flush=True)
        tk_proc.kill()
        os._exit(3)
    threading.Thread(target=watchdog, daemon=True).start()

    def probe():
        try:
            spike(win, api, res, tk_lines)
        except Exception as e:
            import traceback
            res.setdefault("errors", []).append(traceback.format_exc())
        finally:
            finish()

    webview.start(probe, private_mode=False, gui="edgechromium",
                  storage_path=str(Path(os.environ["LOCALAPPDATA"]) / "DeskBuddy" / "spike"))
    user32.SetCursorPos(*start_cursor)
    tk_proc.kill()
    srv.shutdown()
    res["tk_lines"] = tk_lines
    res["end_cursor"] = cursor()
    res["threads_left"] = [t.name for t in threading.enumerate() if not t.daemon]
    print("RESULT " + json.dumps(res, default=str), flush=True)
    boot = (res.get("boot") or [{}])[0]
    audio = (res.get("audio") or [{}])[-1].get("audio")
    variant = "A" if res.get("A_ok") else "B" if res.get("B_ok") else "KEINE"
    print(f"SUMMARY Variante={variant} A_ok={res.get('A_ok')} B_ok={res.get('B_ok')} "
          f"Fokus_ok={res.get('focus_unchanged')} Klick_an={bool(res.get('downs'))} "
          f"Durchlass_Klick={res.get('corner_click_tk')} Audio={audio} "
          f"Persistenz={'ok' if boot.get('probe') else 'erster Lauf/leer'}", flush=True)
    os._exit(0)   # pythonnet/WinForms hält den Prozess sonst am Leben


def spike(win, api, res, tk_lines):
    win.events.loaded.wait(15)
    t0 = time.time()
    while not api.of("boot") and time.time() - t0 < 5:
        time.sleep(0.05)
    try:
        hwnd = int(win.native.Handle.ToInt64())
    except Exception as e:
        res["handle_err"] = repr(e)
        hwnd = user32.FindWindowW(None, "FunkeSpike")
    res["hwnd"] = hwnd
    res["fg_after_show"] = [user32.GetForegroundWindow(), class_name(user32.GetForegroundWindow())]
    res["ex_initial"] = hex(user32.GetWindowLongPtrW(hwnd, GWL_EXSTYLE))
    res["dwm_fix_hr"] = apply_transparency(hwnd)
    if os.environ.get("SPIKE_BLACK", "1") == "1":
        # Formular schwarz: DWM mischt vormultipliziert, Alpha 0 + Schwarz = unsichtbar.
        # Ohne das scheint die Standard-Formularfarbe (240,240,240) additiv durch.
        try:
            from System import Action
            from System.Drawing import Color
            form = win.native
            form.Invoke(Action(lambda: setattr(form, "BackColor", Color.Black)))
            res["form_black"] = True
        except Exception as e:
            res["form_black"] = repr(e)

    scale = user32.GetDpiForWindow(hwnd) / 96
    w, h = round(286 * scale), round(312 * scale)
    x0, y0 = WIN_POS
    user32.SetWindowPos(hwnd, None, x0, y0, w, h, SWP_NOZORDER | SWP_NOACTIVATE)
    r = wintypes.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(r))
    res["scale"] = scale
    res["rect"] = [r.left, r.top, r.right, r.bottom]
    corner = (r.left + 12, r.top + 12)
    side = (r.left + round(30 * scale), (r.top + r.bottom) // 2)
    center = ((r.left + r.right) // 2, (r.top + r.bottom) // 2)
    outside = (TK_RECT[0] + 10, TK_RECT[1] + 10)   # Magenta ohne Fenster drüber
    time.sleep(1.5)

    def pix(label):
        if SHOT_DIR:
            save_bmp(os.path.join(SHOT_DIR, f"{label}.bmp"), TK_RECT[0], TK_RECT[1], TK_RECT[2], TK_RECT[3])
        res[f"pix_{label}"] = {"corner": pixel(*corner), "side": pixel(*side),
                               "center": pixel(*center), "ref": pixel(*outside),
                               "half": pixel(r.left + round(28 * scale), r.bottom - round(28 * scale))}
        p = res[f"pix_{label}"]
        return is_magenta(p["corner"]) and is_magenta(p["side"]) and not is_magenta(p["center"])

    def wfp(label):
        own = lambda pt: root_at(*pt)[1] == hwnd     # noqa: E731
        res[f"wfp_{label}"] = {"corner_root": root_at(*corner)[1], "center_root": root_at(*center)[1],
                               "corner_cls": class_name(root_at(*corner)[0] or 0),
                               "center_cls": class_name(root_at(*center)[0] or 0)}
        return own(corner), own(center)

    # Grundzustand (ohne LAYERED)
    res["base_visual"] = pix("base")
    res["base_wfp_own"] = wfp("base")

    # Variante A: LAYERED dauerhaft, TRANSPARENT umschalten
    set_ex(hwnd, add=WS_EX_LAYERED)
    res["A_slwa"] = bool(user32.SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA))
    time.sleep(0.8)
    a_vis_inter = pix("A_interactive")
    set_ex(hwnd, add=WS_EX_TRANSPARENT)
    time.sleep(0.5)
    a_vis_pass = pix("A_pass")
    a_corner_own_pass, a_center_own_pass = wfp("A_pass")
    res["ex_A_pass"] = hex(user32.GetWindowLongPtrW(hwnd, GWL_EXSTYLE))
    set_ex(hwnd, remove=WS_EX_TRANSPARENT)
    time.sleep(0.3)
    _, a_center_own_inter = wfp("A_interactive")
    res["A"] = {"visual_interactive": a_vis_inter, "visual_pass": a_vis_pass,
                "corner_passes": not a_corner_own_pass, "center_own_interactive": a_center_own_inter}
    res["A_ok"] = a_vis_inter and a_vis_pass and not a_corner_own_pass and a_center_own_inter

    # Variante B: interaktiv ohne LAYERED, durchlässig mit LAYERED|TRANSPARENT
    set_ex(hwnd, remove=WS_EX_LAYERED | WS_EX_TRANSPARENT)
    apply_transparency(hwnd)
    time.sleep(0.8)
    b_vis_inter = pix("B_interactive")
    _, b_center_own_inter = wfp("B_interactive")
    set_ex(hwnd, add=WS_EX_LAYERED | WS_EX_TRANSPARENT)
    user32.SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA)
    time.sleep(0.8)
    b_vis_pass = pix("B_pass")
    b_corner_own_pass, _ = wfp("B_pass")
    res["B"] = {"visual_interactive": b_vis_inter, "visual_pass": b_vis_pass,
                "corner_passes": not b_corner_own_pass, "center_own_interactive": b_center_own_inter}
    res["B_ok"] = b_vis_inter and b_vis_pass and not b_corner_own_pass and b_center_own_inter

    # Für Maus-Test: gewählte Variante, interaktiver Zustand
    variant = "A" if res["A_ok"] else "B"
    res["mouse_variant"] = variant
    if variant == "A":
        set_ex(hwnd, add=WS_EX_LAYERED, remove=WS_EX_TRANSPARENT)
        user32.SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA)
    else:
        set_ex(hwnd, remove=WS_EX_LAYERED | WS_EX_TRANSPARENT)
        apply_transparency(hwnd)
    time.sleep(0.5)

    fg_before_click = user32.GetForegroundWindow()
    res["fg_before_click"] = [fg_before_click, class_name(fg_before_click)]
    user32.SetCursorPos(center[0] - 40, center[1])
    time.sleep(0.15)
    for _ in range(20):
        send_mouse(MOUSEEVENTF_MOVE, 4, 0)
        time.sleep(0.02)
    time.sleep(0.3)
    res["moves_hover"] = len(api.of("move"))
    tk_root = root_at(TK_RECT[0] + 5, TK_RECT[1] + 5)[1]
    res["click_center_done"] = safe_click({hwnd})
    time.sleep(0.6)
    fg_after = user32.GetForegroundWindow()
    res["fg_after_click"] = [fg_after, class_name(fg_after)]
    res["focus_unchanged"] = fg_after == fg_before_click
    res["downs"] = api.of("down")
    res["ups"] = api.of("up")

    # Echter Klick daneben im Durchlass-Zustand -> muss beim tk-Fenster ankommen
    if variant == "A":
        set_ex(hwnd, add=WS_EX_TRANSPARENT)
    else:
        set_ex(hwnd, add=WS_EX_LAYERED | WS_EX_TRANSPARENT)
        user32.SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA)
    time.sleep(0.4)
    n_down = len(api.of("down"))
    user32.SetCursorPos(*corner)
    time.sleep(0.15)
    res["click_corner_done"] = safe_click({tk_root})
    time.sleep(0.6)
    res["corner_click_tk"] = any(l.startswith("TKCLICK") for l in tk_lines)
    res["corner_click_reached_webview"] = len(api.of("down")) > n_down
    res["pix_final"] = {"corner": pixel(*corner), "center": pixel(*center)}

    res["boot"] = api.of("boot")
    res["audio"] = api.of("audio")
    res["fg_end"] = [user32.GetForegroundWindow(), class_name(user32.GetForegroundWindow())]


if __name__ == "__main__":
    if "--tk" in sys.argv:
        run_tk()
    else:
        main()
