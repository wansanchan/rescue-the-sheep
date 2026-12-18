#!/usr/bin/env python3
"""Warm, soft sound set. Loops land on a zero crossing so the pasture music has no click."""

from __future__ import annotations

import json
import math
import struct
import uuid
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "assets" / "resources" / "audio"
NS = uuid.UUID("b7e4c1a2-9f30-4d55-8c17-6a2e9b0d4f88")
RATE = 22050


def uid(name: str) -> str:
    return str(uuid.uuid5(NS, name))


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


def write_wav(path: Path, samples: list[float]) -> None:
    peak = max(1e-6, max(abs(sample) for sample in samples))
    gain = min(1.0, 0.72 / peak)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "w") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(RATE)
        frames = bytearray()
        last = len(samples) - 1
        for index, sample in enumerate(samples):
            edge = min(1.0, index / 24, (last - index) / 24)
            value = max(-1.0, min(1.0, sample * gain * edge))
            frames += struct.pack("<h", int(value * 32767))
        handle.writeframes(frames)


def env_ahds(t: float, dur: float, attack: float = 0.02, release: float = 0.08) -> float:
    if t < 0 or t > dur:
        return 0.0
    if t < attack:
        return t / attack
    if t > dur - release:
        return max(0.0, (dur - t) / release)
    return 1.0


def sine(t: float, freq: float) -> float:
    return math.sin(2 * math.pi * freq * t)


def soft_tone(t: float, freq: float) -> float:
    return sine(t, freq) + 0.28 * sine(t, freq * 2) + 0.08 * sine(t, freq * 3)


def noise(t: float, salt: float) -> float:
    return math.sin(t * 9173 + salt) * math.sin(t * 5311 + salt * 1.7)


def baa(dur: float, base: float, drop: float) -> list[float]:
    count = int(dur * RATE)
    out = []
    phase = 0.0
    for index in range(count):
        t = index / RATE
        vibrato = base + 14 * math.sin(2 * math.pi * 5.2 * t) - drop * t
        phase += 2 * math.pi * vibrato / RATE
        voice = math.sin(phase) + 0.26 * math.sin(phase * 2) + 0.07 * math.sin(phase * 3)
        form = 0.7 + 0.3 * math.sin(2 * math.pi * 3.1 * t)
        out.append(0.58 * voice * form * env_ahds(t, dur, 0.035, 0.1))
    return out


def tap() -> list[float]:
    dur = 0.07
    count = int(dur * RATE)
    out = []
    for index in range(count):
        t = index / RATE
        pop = math.exp(-t * 46) * sine(t, 660)
        tick = math.exp(-t * 140) * noise(t, 0.2)
        out.append(0.7 * pop + 0.18 * tick)
    return out


def trot() -> list[float]:
    dur = 0.5
    count = int(dur * RATE)
    out = [0.0] * count
    for click in (0.02, 0.14, 0.26, 0.38):
        for index in range(count):
            t = index / RATE - click
            if t < 0 or t > 0.09:
                continue
            thud = math.exp(-t * 38) * sine(t, 150 + 40 * math.exp(-t * 30))
            dust = math.exp(-t * 90) * noise(t, click * 10)
            out[index] += 0.55 * thud + 0.12 * dust
    return out


def whoosh() -> list[float]:
    dur = 0.28
    count = int(dur * RATE)
    out = []
    for index in range(count):
        t = index / RATE
        freq = 520 + 280 * math.sin(math.pi * t / dur)
        air = noise(t, 1.4) * math.exp(-((t - 0.08) ** 2) / 0.012)
        tone = sine(t, freq) * 0.25
        out.append((0.45 * air + tone) * env_ahds(t, dur, 0.04, 0.12))
    return out


def enter() -> list[float]:
    dur = 0.42
    notes = [(0.0, 784.0, 0.22), (0.12, 1046.5, 0.26)]
    count = int(dur * RATE)
    out = [0.0] * count
    for start, freq, length in notes:
        for index in range(count):
            t = index / RATE
            local = t - start
            if local < 0:
                continue
            bell = soft_tone(local, freq) * math.exp(-local * 7.5)
            out[index] += 0.42 * bell * env_ahds(local, length, 0.008, 0.08)
    return out


def success() -> list[float]:
    dur = 1.05
    notes = [(0.0, 523.25), (0.16, 659.25), (0.32, 783.99), (0.5, 1046.5)]
    count = int(dur * RATE)
    out = [0.0] * count
    for index, (start, freq) in enumerate(notes):
        for sample in range(count):
            t = sample / RATE
            local = t - start
            if local < 0:
                continue
            voice = soft_tone(local, freq) * math.exp(-local * 3.4)
            sparkle = 0.15 * sine(local, freq * 2.01) * math.exp(-local * 6)
            out[sample] += (0.34 + index * 0.02) * (voice + sparkle)
    return out


def bgm() -> list[float]:
    """8s loop. Drone frequencies complete whole cycles so the join is silent."""
    seconds = 8.0
    count = int(seconds * RATE)
    # f * 8 is an integer, so sin phase matches at the loop point.
    drone_a = 220.0  # 1760 cycles
    drone_b = 261.625  # 2093 cycles
    melody = [
        (0.15, 329.5, 0.42),
        (0.6, 392.0, 0.42),
        (1.05, 440.0, 0.5),
        (1.6, 392.0, 0.4),
        (2.05, 329.5, 0.55),
        (2.7, 293.625, 0.5),
        (3.3, 329.5, 0.45),
        (3.85, 392.0, 0.7),
        (4.6, 440.0, 0.4),
        (5.05, 523.25, 0.45),
        (5.55, 440.0, 0.4),
        (6.05, 392.0, 0.55),
        (6.7, 329.5, 0.7),
    ]
    out = []
    for index in range(count):
        t = index / RATE
        bed = 0.11 * sine(t, drone_a) + 0.06 * sine(t, drone_b) + 0.04 * sine(t, drone_a * 2)
        # A tiny breath so the bed is not a flat hum.
        bed *= 0.92 + 0.08 * sine(t, 0.25)
        voice = 0.0
        for start, freq, length in melody:
            local = t - start
            if 0 <= local <= length:
                voice += 0.2 * soft_tone(t, freq) * env_ahds(local, length, 0.04, 0.12)
        out.append(bed + voice)
    return out


def main() -> None:
    files = {
        "baa.wav": baa(0.34, 420, 90),
        "baa-soft.wav": baa(0.22, 340, 40),
        "tap.wav": tap(),
        "trot.wav": trot(),
        "whoosh.wav": whoosh(),
        "enter.wav": enter(),
        "success.wav": success(),
        "bgm.wav": bgm(),
    }
    for name, samples in files.items():
        path = AUDIO / name
        write_wav(path, samples)
        audio_meta(path)
        print(name, path.stat().st_size)


if __name__ == "__main__":
    main()
