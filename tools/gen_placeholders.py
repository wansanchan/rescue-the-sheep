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

    def save(self, path: Path):
        write_png(path, self.size, self.size, lambda x, y: self.px[y][x])


CREAM = (255, 244, 220, 255)
PINK = (255, 170, 190, 255)
BROWN = (120, 78, 48, 255)
INK = (70, 50, 40, 255)
BLUSH = (255, 150, 160, 180)
HOOF = (232, 176, 122, 255)


def sheep(direction: str, state: str) -> Canvas:
    canvas = Canvas(128)
    body = (64, 78)
    canvas.fill_circle(64, 74, 36, CREAM)
    canvas.fill_circle(48, 70, 18, CREAM)
    canvas.fill_circle(80, 70, 18, CREAM)
    canvas.fill_circle(58, 90, 16, CREAM)
    canvas.fill_circle(74, 92, 16, CREAM)
    offsets = {"U": (64, 40), "D": (64, 100), "L": (34, 70), "R": (94, 70)}
    hx, hy = offsets[direction]
    canvas.fill_circle(hx, hy, 18, CREAM)
    ear = 8
    if direction == "U":
        canvas.fill_circle(hx - 12, hy - 6, ear, PINK)
        canvas.fill_circle(hx + 12, hy - 6, ear, PINK)
    elif direction == "D":
        canvas.fill_circle(hx - 14, hy - 4, ear, PINK)
        canvas.fill_circle(hx + 14, hy - 4, ear, PINK)
    elif direction == "L":
        canvas.fill_circle(hx + 4, hy - 14, ear, PINK)
        canvas.fill_circle(hx + 8, hy + 10, ear, PINK)
    else:
        canvas.fill_circle(hx - 4, hy - 14, ear, PINK)
        canvas.fill_circle(hx - 8, hy + 10, ear, PINK)
    eye = INK if state != "happy" else (0, 0, 0, 0)
    if state == "happy":
        canvas.fill_circle(hx - 6, hy - 1, 3, PINK)
        canvas.fill_circle(hx + 6, hy - 1, 3, PINK)
        canvas.fill_circle(hx, hy + 6, 3, (255, 120, 130, 255))
    elif state == "blocked":
        canvas.fill_round_rect(hx - 10, hy - 2, 8, 3, 1, INK)
        canvas.fill_round_rect(hx + 2, hy - 2, 8, 3, 1, INK)
        canvas.fill_circle(hx, hy + 7, 3, (180, 90, 80, 255))
    else:
        canvas.fill_circle(hx - 6, hy - 1, 2, eye)
        canvas.fill_circle(hx + 6, hy - 1, 2, eye)
        canvas.fill_circle(hx, hy + 6, 3, (255, 140, 150, 255))
    if state == "run":
        canvas.fill_circle(40, 108, 6, HOOF)
        canvas.fill_circle(88, 108, 6, HOOF)
    if state != "blocked":
        canvas.fill_circle(hx - 12, hy + 4, 4, BLUSH)
        canvas.fill_circle(hx + 12, hy + 4, 4, BLUSH)
    # facing nub so the four directions stay distinct even at a glance
    nub = {"U": (64, 22), "D": (64, 118), "L": (16, 70), "R": (112, 70)}
    nx, ny = nub[direction]
    canvas.fill_circle(nx, ny, 7, (255, 196, 84, 255))
    canvas.fill_circle(*body, 0, (0, 0, 0, 0))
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
    notes = [523.25, 587.33, 659.25, 783.99, 659.25, 587.33]
    def bgm(t):
        step = notes[int(t * 2) % len(notes)]
        return 0.18 * math.sin(2 * math.pi * step * t) + 0.05 * math.sin(2 * math.pi * step * 0.5 * t)
    write_wav(audio / "bgm.wav", 6.0, bgm)
    write_wav(audio / "baa.wav", 0.28, lambda t: 0.45 * math.sin(2 * math.pi * (540 - 180 * t) * t))
    write_wav(audio / "baa-soft.wav", 0.18, lambda t: 0.22 * math.sin(2 * math.pi * (420 - 80 * t) * t))
    write_wav(audio / "whoosh.wav", 0.22, lambda t: 0.3 * math.sin(2 * math.pi * (180 + 900 * t) * t) * (1 - t))
    def success(t):
        chord = [523.25, 659.25, 783.99, 1046.5][min(3, int(t / 0.16))]
        return 0.35 * math.sin(2 * math.pi * chord * t)
    write_wav(audio / "success.wav", 0.7, success)
    write_wav(audio / "tap.wav", 0.06, lambda t: 0.4 * math.sin(2 * math.pi * 880 * t))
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
    write_scene()


if __name__ == "__main__":
    main()
