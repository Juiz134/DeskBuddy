"""Lautstärke-Pegel des Standard-Ausgabegeräts (Windows Core Audio).

Damit tanzt DeskBuddy im echten Takt. Gemessen wird nur, solange Spotify
spielt. Klappt die COM-Schnittstelle nicht, liefert start() False und das
Gesicht erfindet selbst einen gemütlichen Takt.
"""

import threading
import time
import uuid

from .. import config
from .win32 import ctypes, wintypes

ole32 = ctypes.OleDLL("ole32")

CLSCTX_ALL = 0x17
E_RENDER, E_MULTIMEDIA = 0, 1


class GUID(ctypes.Structure):
    _fields_ = [("data", ctypes.c_ubyte * 16)]

    @classmethod
    def of(cls, text):
        g = cls()
        ctypes.memmove(g.data, uuid.UUID(text).bytes_le, 16)
        return g


CLSID_MMDeviceEnumerator = GUID.of("BCDE0395-E52F-467C-8E3D-C4579291692E")
IID_IMMDeviceEnumerator = GUID.of("A95664D2-9614-4F35-A746-DE8DB63617E6")
IID_IAudioMeterInformation = GUID.of("C02216F6-8C67-4B5B-9D00-D008E73E0064")


def _vcall(obj, index, *argtypes):
    """Methode Nummer `index` aus der vtable eines COM-Objekts."""
    vtbl = ctypes.cast(obj, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
    fn = ctypes.WINFUNCTYPE(ctypes.HRESULT, ctypes.c_void_p, *argtypes)(vtbl[index])
    return lambda *args: fn(obj, *args)


def _release(obj):
    if obj:
        vtbl = ctypes.cast(obj, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
        ctypes.WINFUNCTYPE(wintypes.ULONG, ctypes.c_void_p)(vtbl[2])(obj)


class Meter:
    def __init__(self):
        self.enum = ctypes.c_void_p()
        ole32.CoCreateInstance(
            ctypes.byref(CLSID_MMDeviceEnumerator), None, CLSCTX_ALL,
            ctypes.byref(IID_IMMDeviceEnumerator), ctypes.byref(self.enum))
        self.device = ctypes.c_void_p()
        self.meter = ctypes.c_void_p()
        self.connect()

    def connect(self):
        _release(self.meter.value)
        _release(self.device.value)
        self.device, self.meter = ctypes.c_void_p(), ctypes.c_void_p()
        _vcall(self.enum, 4, ctypes.c_int, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p))(
            E_RENDER, E_MULTIMEDIA, ctypes.byref(self.device))
        _vcall(self.device, 3, ctypes.POINTER(GUID), wintypes.DWORD, ctypes.c_void_p,
               ctypes.POINTER(ctypes.c_void_p))(
            ctypes.byref(IID_IAudioMeterInformation), CLSCTX_ALL, None, ctypes.byref(self.meter))
        self._peak = _vcall(self.meter, 3, ctypes.POINTER(ctypes.c_float))

    def peak(self):
        v = ctypes.c_float()
        self._peak(ctypes.byref(v))
        return v.value


def _run(hub, music, ready):
    try:
        ole32.CoInitializeEx(None, 0)
        meter = Meter()
        ready["ok"] = True
    except OSError:
        ready["ok"] = False
    ready["event"].set()
    if not ready["ok"]:
        return

    was_playing = False
    while True:
        if music.get("playing"):
            try:
                level = meter.peak()
            except OSError:          # z. B. Kopfhörer abgesteckt -> neues Standardgerät
                time.sleep(1)
                try:
                    meter.connect()
                except OSError:
                    pass
                continue
            hub.publish("level", {"v": round(level, 3)}, latest_only=True)
            was_playing = True
            time.sleep(1 / config.AUDIO_HZ)
        else:
            if was_playing:
                hub.publish("level", {"v": 0}, latest_only=True)
                was_playing = False
            time.sleep(0.25)


def start(hub, music):
    ready = {"ok": False, "event": threading.Event()}
    threading.Thread(target=_run, args=(hub, music, ready), daemon=True, name="audio").start()
    ready["event"].wait(3)
    return ready["ok"]
