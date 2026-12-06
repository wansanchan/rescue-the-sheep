#!/usr/bin/env python3
"""Regenerate placeholder art, tones, Cocos metas, and the main scene."""

from __future__ import annotations

import json
import math
import struct
import uuid
import wave
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
NS = uuid.UUID("b7e4c1a2-9f30-4d55-8c17-6a2e9b0d4f88")
GAME_ROOT = "c3a1e5b0-7d24-4f88-9a61-2b8e4d6f0a11"
SCENE = "e8c4a1d2-6b37-4f90-9a55-1c7d3e5f8a20"
BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"


def uid(name: str) -> str:
    return str(uuid.uuid5(NS, name))


def compress_uuid(value: str) -> str:
    hex_str = value.replace("-", "")
    head, rest = hex_str[:5], hex_str[5:]
    out = [head]
    for index in range(0, len(rest), 3):
        number = int(rest[index : index + 3], 16)
        out.append(BASE64[(number >> 6) & 63])
        out.append(BASE64[number & 63])
    return "".join(out)


def write_png(path: Path, width: int, height: int, pixel) -> None:
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        for x in range(width):
            raw.extend(pixel(x, y))
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


def blend(dst, src, alpha):
    a = alpha / 255
    return tuple(int(dst[i] * (1 - a) + src[i] * a) for i in range(3)) + (min(255, dst[3] + alpha),)


class Canvas:
    def __init__(self, size: int):
        self.size = size
        self.px = [[(0, 0, 0, 0) for _ in range(size)] for _ in range(size)]

    def set(self, x: int, y: int, color):
        if 0 <= x < self.size and 0 <= y < self.size and color[3] > 0:
            self.px[y][x] = blend(self.px[y][x], color, color[3]) if False else color

    def fill_circle(self, cx, cy, r, color):
        r2 = r * r
        for y in range(int(cy - r - 1), int(cy + r + 2)):
            for x in range(int(cx - r - 1), int(cx + r + 2)):
                if (x - cx) ** 2 + (y - cy) ** 2 <= r2:
                    self.set(x, y, color)

    def fill_round_rect(self, x, y, w, h, radius, color):
        for yy in range(int(y), int(y + h)):
            for xx in range(int(x), int(x + w)):
                inside = True
                if xx < x + radius and yy < y + radius:
                    inside = (xx - (x + radius)) ** 2 + (yy - (y + radius)) ** 2 <= radius * radius
                elif xx > x + w - radius and yy < y + radius:
                    inside = (xx - (x + w - radius)) ** 2 + (yy - (y + radius)) ** 2 <= radius * radius
                elif xx < x + radius and yy > y + h - radius:
                    inside = (xx - (x + radius)) ** 2 + (yy - (y + h - radius)) ** 2 <= radius * radius
                elif xx > x + w - radius and yy > y + h - radius:
                    inside = (xx - (x + w - radius)) ** 2 + (yy - (y + h - radius)) ** 2 <= radius * radius
                if inside:
                    self.set(xx, yy, color)

    def fill_polygon(self, points, color):
        if len(points) < 3:
            return
        ys = [point[1] for point in points]
        y0, y1 = int(min(ys)), int(max(ys))
        for y in range(y0, y1 + 1):
            crossings = []
            for index, start in enumerate(points):
                end = points[(index + 1) % len(points)]
                y_a, y_b = start[1], end[1]
                if (y_a <= y < y_b) or (y_b <= y < y_a):
                    if y_b != y_a:
                        crossings.append(start[0] + (y - y_a) * (end[0] - start[0]) / (y_b - y_a))
            crossings.sort()
            for index in range(0, len(crossings) - 1, 2):
                x0, x1 = int(crossings[index]), int(crossings[index + 1])
                for x in range(x0, x1 + 1):
                    self.set(x, y, color)

    def save(self, path: Path):
        write_png(path, self.size, self.size, lambda x, y: self.px[y][x])


CREAM = (255, 248, 236, 255)
WOOL = (255, 252, 246, 255)
WOOL_SHADOW = (236, 214, 186, 255)
PINK = (255, 170, 190, 255)
FACE = (255, 228, 204, 255)
BROWN = (120, 78, 48, 255)
INK = (74, 52, 38, 255)
BLUSH = (255, 150, 160, 170)
HOOF = (196, 132, 78, 255)
ARROW = (255, 148, 48, 255)
ARROW_EDGE = (214, 106, 36, 255)


def _arrow(canvas: Canvas, direction: str, hx: float, hy: float) -> None:
    """A chunky chevron in front of the nose so the facing stays readable when small."""
    if direction == "R":
        tip = (hx + 30, hy)
        canvas.fill_polygon([(hx + 8, hy - 14), tip, (hx + 8, hy + 14)], ARROW_EDGE)
        canvas.fill_polygon([(hx + 11, hy - 10), (hx + 24, hy), (hx + 11, hy + 10)], ARROW)
    elif direction == "L":
        tip = (hx - 30, hy)
        canvas.fill_polygon([(hx - 8, hy - 14), tip, (hx - 8, hy + 14)], ARROW_EDGE)
        canvas.fill_polygon([(hx - 11, hy - 10), (hx - 24, hy), (hx - 11, hy + 10)], ARROW)
    elif direction == "U":
        canvas.fill_polygon([(hx - 14, hy - 8), (hx, hy - 30), (hx + 14, hy - 8)], ARROW_EDGE)
        canvas.fill_polygon([(hx - 10, hy - 11), (hx, hy - 24), (hx + 10, hy - 11)], ARROW)
    else:
        canvas.fill_polygon([(hx - 14, hy + 8), (hx, hy + 30), (hx + 14, hy + 8)], ARROW_EDGE)
        canvas.fill_polygon([(hx - 10, hy + 11), (hx, hy + 24), (hx + 10, hy + 11)], ARROW)


def sheep(direction: str, state: str) -> Canvas:
    canvas = Canvas(128)
    body = {"U": (64, 78), "D": (64, 58), "L": (74, 70), "R": (54, 70)}[direction]
    bx, by = body
    run = 6 if state == "run" else 0
    canvas.fill_circle(bx, by + 8, 34, WOOL_SHADOW)
    canvas.fill_circle(bx, by, 32, WOOL)
    canvas.fill_circle(bx - 18, by - 6, 16, WOOL)
    canvas.fill_circle(bx + 18, by - 4, 16, WOOL)
    canvas.fill_circle(bx - 10, by + 14, 14, WOOL)
    canvas.fill_circle(bx + 12, by + 14, 14, CREAM)
    canvas.fill_circle(bx, by - 16, 14, WOOL)
    # legs under the wool, trotting when running
    leg = [(bx - 16, by + 24), (bx - 4, by + 26), (bx + 8, by + 24), (bx + 18, by + 26)]
    for index, (lx, ly) in enumerate(leg):
        shift = run if index % 2 == 0 else -run
        canvas.fill_round_rect(lx + shift - 4, ly, 8, 16, 3, FACE)
        canvas.fill_round_rect(lx + shift - 5, ly + 12, 10, 6, 2, HOOF)
    heads = {"U": (64, 36), "D": (64, 96), "L": (30, 62), "R": (98, 62)}
    hx, hy = heads[direction]
    canvas.fill_circle(hx, hy, 18, BROWN)
    canvas.fill_circle(hx, hy, 16, FACE)
    if direction == "U":
        canvas.fill_circle(hx - 14, hy + 2, 7, PINK)
        canvas.fill_circle(hx + 14, hy + 2, 7, PINK)
        canvas.fill_circle(hx - 14, hy + 2, 4, (255, 214, 214, 255))
        canvas.fill_circle(hx + 14, hy + 2, 4, (255, 214, 214, 255))
    elif direction == "D":
        canvas.fill_circle(hx - 14, hy - 6, 7, PINK)
        canvas.fill_circle(hx + 14, hy - 6, 7, PINK)
        canvas.fill_circle(hx - 14, hy - 6, 4, (255, 214, 214, 255))
        canvas.fill_circle(hx + 14, hy - 6, 4, (255, 214, 214, 255))
    elif direction == "L":
        canvas.fill_circle(hx + 2, hy - 14, 7, PINK)
        canvas.fill_circle(hx + 6, hy + 12, 6, PINK)
    else:
        canvas.fill_circle(hx - 2, hy - 14, 7, PINK)
        canvas.fill_circle(hx - 6, hy + 12, 6, PINK)
    if state == "happy":
        canvas.fill_round_rect(hx - 8, hy - 2, 6, 3, 1, PINK)
        canvas.fill_round_rect(hx + 2, hy - 2, 6, 3, 1, PINK)
        canvas.fill_circle(hx, hy + 6, 3, (255, 120, 130, 255))
    elif state == "blocked":
        canvas.fill_round_rect(hx - 9, hy - 3, 7, 3, 1, INK)
        canvas.fill_round_rect(hx + 2, hy - 3, 7, 3, 1, INK)
        canvas.fill_circle(hx, hy + 7, 2, (180, 90, 80, 255))
    else:
        canvas.fill_circle(hx - 5, hy - 1, 2, INK)
        canvas.fill_circle(hx + 5, hy - 1, 2, INK)
        canvas.fill_circle(hx, hy + 6, 2, (255, 130, 140, 255))
    if state != "blocked":
        canvas.fill_circle(hx - 11, hy + 3, 3, BLUSH)
        canvas.fill_circle(hx + 11, hy + 3, 3, BLUSH)
    _arrow(canvas, direction, hx, hy)
    return canvas


def rock() -> Canvas:
    canvas = Canvas(128)
    canvas.fill_circle(64, 72, 34, (168, 176, 186, 255))
    canvas.fill_circle(48, 66, 18, (196, 204, 214, 255))
    canvas.fill_circle(78, 60, 16, (150, 158, 170, 255))
    canvas.fill_circle(70, 58, 6, (230, 236, 240, 255))
    return canvas


def hay() -> Canvas:
    canvas = Canvas(128)
    canvas.fill_round_rect(34, 48, 60, 46, 16, (236, 196, 84, 255))
    canvas.fill_round_rect(42, 36, 48, 28, 12, (250, 214, 110, 255))
    canvas.fill_circle(64, 40, 8, (196, 140, 50, 255))
    return canvas


def pen() -> Canvas:
    canvas = Canvas(128)
    canvas.fill_round_rect(16, 28, 96, 78, 18, (255, 214, 140, 255))
    canvas.fill_round_rect(28, 18, 72, 28, 12, (214, 120, 86, 255))
    canvas.fill_circle(64, 70, 16, (255, 244, 220, 255))
    canvas.fill_circle(58, 66, 2, INK)
    canvas.fill_circle(70, 66, 2, INK)
    return canvas


def grass() -> Canvas:
    canvas = Canvas(128)
    canvas.fill_round_rect(8, 8, 112, 112, 22, (150, 214, 112, 255))
    canvas.fill_circle(40, 78, 8, (120, 190, 86, 255))
    canvas.fill_circle(86, 64, 6, (236, 220, 96, 255))
    return canvas


def finger() -> Canvas:
    canvas = Canvas(128)
    canvas.fill_round_rect(48, 18, 28, 70, 14, (255, 220, 186, 255))
    canvas.fill_circle(62, 96, 20, (255, 206, 170, 255))
    canvas.fill_circle(78, 40, 6, PINK)
    return canvas


def ui_round() -> Canvas:
    canvas = Canvas(64)
    canvas.fill_round_rect(2, 2, 60, 60, 18, (255, 255, 255, 255))
    return canvas


def write_wav(path: Path, seconds: float, sample_fn, rate: int = 22050) -> None:
    count = int(seconds * rate)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "w") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        frames = bytearray()
        for index in range(count):
            t = index / rate
            env = min(1.0, index / 80.0, (count - index) / 200.0)
            value = max(-1.0, min(1.0, sample_fn(t) * env))
            frames += struct.pack("<h", int(value * 32767))
        handle.writeframes(frames)


def image_meta(path: Path, image_uuid: str, size: int, border: int = 0) -> None:
    half = size / 100 / 2
    meta = {
        "ver": "1.0.27",
        "importer": "image",
        "imported": True,
        "uuid": image_uuid,
        "files": [".json", ".png"],
        "subMetas": {
            "6c48a": {
                "importer": "texture",
                "uuid": f"{image_uuid}@6c48a",
                "displayName": path.stem,
                "id": "6c48a",
                "name": "texture",
                "userData": {
                    "wrapModeS": "clamp-to-edge",
                    "wrapModeT": "clamp-to-edge",
                    "minfilter": "linear",
                    "magfilter": "linear",
                    "mipfilter": "none",
                    "anisotropy": 0,
                    "isUuid": True,
                    "imageUuidOrDatabaseUri": image_uuid,
                    "visible": False,
                },
                "ver": "1.0.22",
                "imported": True,
                "files": [".json"],
                "subMetas": {},
            },
            "f9941": {
                "importer": "sprite-frame",
                "uuid": f"{image_uuid}@f9941",
                "displayName": path.stem,
                "id": "f9941",
                "name": "spriteFrame",
                "userData": {
                    "trimThreshold": 1,
                    "rotated": False,
                    "offsetX": 0,
                    "offsetY": 0,
                    "trimX": 0,
                    "trimY": 0,
                    "width": size,
                    "height": size,
                    "rawWidth": size,
                    "rawHeight": size,
                    "borderTop": border,
                    "borderBottom": border,
                    "borderLeft": border,
                    "borderRight": border,
                    "packable": True,
                    "pixelsToUnit": 100,
                    "pivotX": 0.5,
                    "pivotY": 0.5,
                    "meshType": 0,
                    "vertices": {
                        "rawPosition": [-half, -half, 0, half, -half, 0, -half, half, 0, half, half, 0],
                        "indexes": [0, 1, 2, 2, 1, 3],
                        "uv": [0, 1, 1, 1, 0, 0, 1, 0],
                        "nuv": [0, 0, 1, 0, 0, 1, 1, 1],
                        "minPos": [-half, -half, 0],
                        "maxPos": [half, half, 0],
                    },
                    "isUuid": True,
                    "imageUuidOrDatabaseUri": f"{image_uuid}@6c48a",
                    "atlasUuid": "",
                    "trimType": "auto",
                },
                "ver": "1.0.12",
                "imported": True,
                "files": [".json"],
                "subMetas": {},
            },
        },
        "userData": {
            "type": "sprite-frame",
            "fixAlphaTransparencyArtifacts": False,
            "hasAlpha": True,
            "redirect": f"{image_uuid}@6c48a",
        },
    }
    path.with_suffix(path.suffix + ".meta").write_text(json.dumps(meta, indent=2) + "\n")


def directory_meta(path: Path) -> None:
    meta = {
        "ver": "1.2.0",
        "importer": "directory",
        "imported": True,
        "uuid": uid(f"dir:{path.relative_to(ROOT).as_posix()}"),
        "files": [],
        "subMetas": {},
        "userData": {},
    }
    Path(str(path) + ".meta").write_text(json.dumps(meta, indent=2) + "\n")


def script_meta(path: Path, script_uuid: str) -> None:
    meta = {
        "ver": "4.0.24",
        "importer": "typescript",
        "imported": True,
        "uuid": script_uuid,
        "files": [],
        "subMetas": {},
        "userData": {},
    }
    path.with_suffix(path.suffix + ".meta").write_text(json.dumps(meta, indent=2) + "\n")


def json_meta(path: Path) -> None:
    meta = {
        "ver": "1.0.4",
        "importer": "json",
        "imported": True,
        "uuid": uid(f"json:{path.relative_to(ROOT).as_posix()}"),
        "files": [".json"],
        "subMetas": {},
        "userData": {},
    }
    path.with_suffix(path.suffix + ".meta").write_text(json.dumps(meta, indent=2) + "\n")


def audio_meta(path: Path) -> None:
    meta = {
        "ver": "1.0.0",
        "importer": "audio-clip",
        "imported": True,
        "uuid": uid(f"audio:{path.name}"),
        "files": [".json", ".wav"],
        "subMetas": {},
        "userData": {"downloadMode": 0},
    }
    path.with_suffix(path.suffix + ".meta").write_text(json.dumps(meta, indent=2) + "\n")


def vec3(x=0, y=0, z=0):
    return {"__type__": "cc.Vec3", "x": x, "y": y, "z": z}


def write_scene() -> None:
    compressed = compress_uuid(GAME_ROOT)
    scene = [
        {"__type__": "cc.SceneAsset", "_name": "Main", "_objFlags": 0, "__editorExtras__": {}, "_native": "", "scene": {"__id__": 1}},
        {
            "__type__": "cc.Scene",
            "_name": "Main",
            "_objFlags": 0,
            "__editorExtras__": {},
            "_parent": None,
            "_children": [{"__id__": 2}, {"__id__": 7}],
            "_active": True,
            "_components": [],
            "_prefab": None,
            "_lpos": vec3(),
            "_lrot": {"__type__": "cc.Quat", "x": 0, "y": 0, "z": 0, "w": 1},
            "_lscale": vec3(1, 1, 1),
            "_mobility": 0,
            "_layer": 1073741824,
            "_euler": vec3(),
            "autoReleaseAssets": False,
            "_globals": {"__id__": 8},
            "_id": SCENE,
        },
        {
            "__type__": "cc.Node",
            "_name": "Canvas",
            "_objFlags": 0,
            "__editorExtras__": {},
            "_parent": {"__id__": 1},
            "_children": [],
            "_active": True,
            "_components": [{"__id__": 3}, {"__id__": 4}, {"__id__": 5}],
            "_prefab": None,
            "_lpos": vec3(360, 640, 0),
            "_lrot": {"__type__": "cc.Quat", "x": 0, "y": 0, "z": 0, "w": 1},
            "_lscale": vec3(1, 1, 1),
            "_mobility": 0,
            "_layer": 33554432,
            "_euler": vec3(),
            "_id": "canvas-node-rescue",
        },
        {
            "__type__": "cc.UITransform",
            "_name": "",
            "_objFlags": 0,
            "__editorExtras__": {},
            "node": {"__id__": 2},
            "_enabled": True,
            "__prefab": None,
            "_contentSize": {"__type__": "cc.Size", "width": 720, "height": 1280},
            "_anchorPoint": {"__type__": "cc.Vec2", "x": 0.5, "y": 0.5},
            "_id": "canvas-ui-rescue",
        },
        {
            "__type__": "cc.Canvas",
            "_name": "",
            "_objFlags": 0,
            "__editorExtras__": {},
            "node": {"__id__": 2},
            "_enabled": True,
            "__prefab": None,
            "_cameraComponent": {"__id__": 6},
            "_alignCanvasWithScreen": True,
            "_id": "canvas-comp-rescue",
        },
        {
            "__type__": compressed,
            "_name": "",
            "_objFlags": 0,
            "__editorExtras__": {},
            "node": {"__id__": 2},
            "_enabled": True,
            "__prefab": None,
            "_id": "game-root-rescue",
        },
        {
            "__type__": "cc.Camera",
            "_name": "",
            "_objFlags": 0,
            "__editorExtras__": {},
            "node": {"__id__": 7},
            "_enabled": True,
            "__prefab": None,
            "_projection": 0,
            "_priority": 0,
            "_fov": 45,
            "_fovAxis": 0,
            "_orthoHeight": 640,
            "_near": 1,
            "_far": 2000,
            "_color": {"__type__": "cc.Color", "r": 186, "g": 224, "b": 255, "a": 255},
            "_depth": 1,
            "_stencil": 0,
            "_clearFlags": 7,
            "_rect": {"__type__": "cc.Rect", "x": 0, "y": 0, "width": 1, "height": 1},
            "_aperture": 19,
            "_shutter": 7,
            "_iso": 0,
            "_screenScale": 1,
            "_visibility": 1108344832,
            "_targetTexture": None,
            "_postProcess": None,
            "_usePostProcess": False,
            "_cameraType": -1,
            "_trackingType": 0,
            "_id": "camera-comp-rescue",
        },
        {
            "__type__": "cc.Node",
            "_name": "Camera",
            "_objFlags": 0,
            "__editorExtras__": {},
            "_parent": {"__id__": 1},
            "_children": [],
            "_active": True,
            "_components": [{"__id__": 6}],
            "_prefab": None,
            "_lpos": vec3(360, 640, 1000),
            "_lrot": {"__type__": "cc.Quat", "x": 0, "y": 0, "z": 0, "w": 1},
            "_lscale": vec3(1, 1, 1),
            "_mobility": 0,
            "_layer": 1073741824,
            "_euler": vec3(),
            "_id": "camera-node-rescue",
        },
    ]
    globals_block = json.loads(Path("/tmp/cocos-ref/Main.scene").read_text())
    # Sample globals start at index 17. Reindex __id__ by -9 so 17 becomes 8.
    extra = globals_block[17:]
    def shift(value):
        if isinstance(value, dict):
            if set(value.keys()) == {"__id__"}:
                return {"__id__": value["__id__"] - 9}
            return {key: shift(item) for key, item in value.items()}
        if isinstance(value, list):
            return [shift(item) for item in value]
        return value
    scene.extend(shift(extra))
    out = ASSETS / "scenes" / "Main.scene"
    out.write_text(json.dumps(scene, indent=2) + "\n")
    meta = {
        "ver": "1.1.50",
        "importer": "scene",
        "imported": True,
        "uuid": SCENE,
        "files": [".json"],
        "subMetas": {},
        "userData": {},
    }
    out.with_suffix(out.suffix + ".meta").write_text(json.dumps(meta, indent=2) + "\n")
    build = {
        "name": "解救小羊",
        "platform": "wechatgame",
        "buildPath": "project://build",
        "debug": False,
        "md5Cache": False,
        "sourceMaps": False,
        "startScene": SCENE,
        "scenes": [{"url": "db://assets/scenes/Main.scene", "uuid": SCENE}],
        "packages": {
            "wechatgame": {
                "appid": "wx6ac3f5090a6b99c5",
                "orientation": "portrait",
                "separateEngine": False,
                "buildOpenDataContextTemplate": False,
                "highPerformanceMode": False,
            }
        },
    }
    (ROOT / "tools" / "wechatgame.build.json").write_text(json.dumps(build, indent=2) + "\n")
    print("scene", compressed)


def note_env(t: float, start: float, dur: float) -> float:
    local = t - start
    if local < 0 or local > dur:
        return 0.0
    attack, release = 0.03, min(0.12, dur * 0.45)
    if local < attack:
        return local / attack
    if local > dur - release:
        return max(0.0, (dur - local) / release)
    return 1.0


def tone(t: float, freq: float) -> float:
    return (
        math.sin(2 * math.pi * freq * t)
        + 0.35 * math.sin(2 * math.pi * freq * 2 * t)
        + 0.12 * math.sin(2 * math.pi * freq * 3 * t)
    )


def pasture_bgm(t: float) -> float:
    """Original 12s pastoral loop: pentatonic flute over a soft drone. Not a commercial tune."""
    beat = 0.5
    melody = [
        (0, 659.25, 1), (1, 783.99, 1), (2, 880.00, 1), (3, 783.99, 1),
        (4, 659.25, 1), (5, 587.33, 1), (6, 523.25, 2),
        (8, 659.25, 1), (9, 783.99, 1), (10, 1046.50, 1), (11, 880.00, 1),
        (12, 783.99, 1), (13, 659.25, 1), (14, 587.33, 2),
        (16, 587.33, 1), (17, 659.25, 1), (18, 783.99, 1), (19, 880.00, 1),
        (20, 783.99, 2), (22, 659.25, 1), (23, 523.25, 1),
    ]
    voice = 0.0
    for start, freq, length in melody:
        voice += 0.22 * tone(t, freq) * note_env(t, start * beat, length * beat)
    drones = [(0, 8, 196.00, 261.63), (8, 8, 174.61, 220.00), (16, 8, 196.00, 246.94)]
    bed = 0.0
    for start, length, root, fifth in drones:
        gate = note_env(t, start * beat, length * beat)
        bed += 0.08 * math.sin(2 * math.pi * root * t) * gate
        bed += 0.05 * math.sin(2 * math.pi * fifth * t) * gate
    return voice + bed


def hoof_trot(t: float) -> float:
    value = 0.0
    for click in (0.02, 0.12, 0.22):
        delta = t - click
        if 0 <= delta < 0.06:
            value += math.exp(-delta * 70) * math.sin(2 * math.pi * 160 * delta) * 0.7
            value += math.exp(-delta * 140) * math.sin(2 * math.pi * 720 * delta) * 0.35
    return value


def main() -> None:
    textures = ASSETS / "resources" / "textures"
    for direction in "UDLR":
        for state in ("idle", "run", "blocked", "happy"):
            name = f"sheep_{state}_{direction}"
            path = textures / f"{name}.png"
            sheep(direction, state).save(path)
            image_meta(path, uid(f"tex:{name}"), 128)
    for name, drawer, size, border in (
        ("obstacle_rock", rock, 128, 0),
        ("obstacle_hay", hay, 128, 0),
        ("pen", pen, 128, 0),
        ("grass_cell", grass, 128, 0),
        ("finger", finger, 128, 0),
        ("ui_round", ui_round, 64, 16),
    ):
        path = textures / f"{name}.png"
        drawer().save(path)
        image_meta(path, uid(f"tex:{name}"), size, border)

    audio = ASSETS / "resources" / "audio"
    write_wav(audio / "bgm.wav", 12.0, pasture_bgm)
    write_wav(audio / "baa.wav", 0.28, lambda t: 0.45 * math.sin(2 * math.pi * (540 - 180 * t) * t))
    write_wav(audio / "baa-soft.wav", 0.18, lambda t: 0.22 * math.sin(2 * math.pi * (420 - 80 * t) * t))
    write_wav(audio / "whoosh.wav", 0.22, lambda t: 0.3 * math.sin(2 * math.pi * (180 + 900 * t) * t) * (1 - t))
    def success(t):
        chord = [523.25, 659.25, 783.99, 1046.5][min(3, int(t / 0.16))]
        return 0.35 * math.sin(2 * math.pi * chord * t)
    write_wav(audio / "success.wav", 0.7, success)
    write_wav(audio / "tap.wav", 0.06, lambda t: 0.4 * math.sin(2 * math.pi * 880 * t))
    write_wav(audio / "trot.wav", 0.36, hoof_trot)
    for path in audio.glob("*.wav"):
        audio_meta(path)

    for path in ASSETS.rglob("*.ts"):
        script_uuid = GAME_ROOT if path.name == "GameRoot.ts" else uid(f"script:{path.relative_to(ROOT).as_posix()}")
        script_meta(path, script_uuid)
    for path in (ASSETS / "resources").rglob("*.json"):
        if path.name.endswith(".meta"):
            continue
        json_meta(path)
    dirs = {ASSETS}
    for path in ASSETS.rglob("*"):
        if path.is_dir():
            dirs.add(path)
    for path in sorted(dirs):
        directory_meta(path)
    if Path("/tmp/cocos-ref/Main.scene").exists():
        write_scene()


if __name__ == "__main__":
    main()
