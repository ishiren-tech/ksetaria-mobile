#!/usr/bin/env python3
"""Makes assets/sounds/portal-dive.wav, the sound of the portal's dive.

Timed to the dive on screen (PORTAL_DIVE_MS in src/lib/journey.tsx): rushing
air starts far off and closes in as the zoom speeds up, circling the listener
ever faster; a low hit as they pass through, just as the screen goes black;
then the space rings on while the app comes up.

It is placed around the head by what each ear would hear: the far ear a little
later, quieter and duller. Best on headphones. Standard library only.
"""
import math
import random
import struct
import wave
from pathlib import Path

RATE = 44100
DIVE = 1.15  # Seconds: PORTAL_DIVE_MS.
SECONDS = 2.5
PEAK = 0.6
OUT = Path(__file__).resolve().parent.parent / 'assets/sounds/portal-dive.wav'

COUNT = int(RATE * SECONDS)
TAU = 2 * math.pi
random.seed(7)  # The same file every time.


def closeness(t):
    """0 far off, 1 at the ring: the dive's own ease-in, then leaving it behind."""
    if t < DIVE:
        return (t / DIVE) ** 2.4
    return math.exp(-(t - DIVE) / 0.16)


class BandPass:
    """A state-variable filter whose centre can move every sample."""

    def __init__(self):
        self.a = self.b = 0.0

    def run(self, x, centre, width):
        g = math.tan(math.pi * centre / RATE)
        v = (x - self.b - (g + width) * self.a) / (1 + g * (g + width))
        band = g * v + self.a
        low = g * band + self.b
        self.a = g * v + band
        self.b = g * band + low
        return band * width


class Ears:
    """Puts a sound at an angle around the head (0 ahead, 90 degrees to the right)."""

    LATEST = 0.00065  # Seconds the far ear can lag.

    def __init__(self):
        self.past = [0.0] * 64
        self.at = 0
        self.dull = [0.0, 0.0]

    def hear(self, x, angle):
        self.at = (self.at + 1) % 64
        self.past[self.at] = x
        side = math.sin(angle)
        behind = 0.5 - 0.5 * math.cos(angle)
        heard = []
        for ear, facing in enumerate((-side, side)):  # left, right
            late = self.LATEST * RATE * (0.5 - 0.5 * facing)
            whole = int(late)
            part = late - whole
            y = self.past[(self.at - whole) % 64] * (1 - part)
            y += self.past[(self.at - whole - 1) % 64] * part
            # The head shades the far ear, and what is behind, of its brightness.
            open_ = 0.95 - 0.38 * (1 - facing) - 0.12 * behind
            self.dull[ear] += max(0.1, open_) * (y - self.dull[ear])
            heard.append(self.dull[ear] * (0.62 + 0.38 * facing))
        return heard


class Echo:
    """One ear's share of a large space: four combs, then two all-passes."""

    def __init__(self, shift):
        self.combs = [[0.0] * (n + shift) for n in (1557, 1617, 1491, 1422)]
        self.passes = [[0.0] * (n + shift) for n in (556, 341)]
        self.dull = [0.0] * 4

    def run(self, x, i):
        out = 0.0
        for k, line in enumerate(self.combs):
            at = i % len(line)
            y = line[at]
            self.dull[k] = y * 0.65 + self.dull[k] * 0.35
            line[at] = x + self.dull[k] * 0.86
            out += y * 0.25
        for line in self.passes:
            at = i % len(line)
            y = line[at]
            line[at] = out + y * 0.5
            out = y - out * 0.5
        return out


air = [BandPass(), BandPass()]
ears = [Ears(), Ears(), Ears()]
echoes = [Echo(0), Echo(37)]
hum = 0.0
hit = 0.0
frames = []
for i in range(COUNT):
    t = i / RATE
    near = closeness(t)
    loud = near**0.7  # Heard coming from early on, even on a phone's speaker.
    x = min(1.0, t / DIVE)
    # Two and a bit turns around the head, most of them in the last moments.
    angle = TAU * 2.25 * x**2.2 + (TAU * 0.35 * (t - DIVE) if t > DIVE else 0)

    # Air, from a low breath up to a bright rush, falling away once through.
    centre = 170 * (3400 / 170) ** near
    left_air = air[0].run(random.uniform(-1, 1), centre, 0.75) * (0.05 + 1.15 * loud)
    right_air = air[1].run(random.uniform(-1, 1), centre * 0.7, 0.9) * (0.05 + 0.9 * loud)

    # The portal's own note, sliding up two octaves on the way in.
    hum += TAU * 82 * 2 ** (2 * near) / RATE
    note = math.sin(hum) + 0.5 * math.sin(hum * 1.503) + 0.28 * math.sin(hum * 2.007)
    note *= 0.03 + 0.17 * loud

    # Passing through: a soft low hit, with enough above it for a phone's speaker.
    boom = 0.0
    if t > DIVE - 0.05:
        s = t - (DIVE - 0.05)
        hit += TAU * (46 + 90 * math.exp(-s / 0.06)) / RATE
        boom = (math.sin(hit) + 0.35 * math.sin(2 * hit)) * (1 - math.exp(-s / 0.006))
        boom *= 0.5 * math.exp(-s / 0.22)

    pair = [0.0, 0.0]
    for ear, (sound, where) in zip(
        ears, ((left_air, angle), (right_air, angle + math.pi), (note, -angle * 0.5))
    ):
        heard = ear.hear(sound, where)
        pair[0] += heard[0]
        pair[1] += heard[1]

    # Far off it is mostly echo; close by it is mostly itself.
    send = 0.55 - 0.25 * near
    # In and out of silence without a click.
    edge = min(1.0, t / 0.06, ((SECONDS - t) / 0.5) ** 1.5 if t > SECONDS - 0.5 else 1.0)
    frames.append(
        [
            (pair[c] + boom + echoes[c].run((pair[c] * 0.8 + boom * 0.3) * send, i)) * edge
            for c in (0, 1)
        ]
    )

scale = PEAK / max(abs(s) for frame in frames for s in frame)
with wave.open(str(OUT), 'wb') as out:
    out.setnchannels(2)
    out.setsampwidth(2)
    out.setframerate(RATE)
    out.writeframes(
        b''.join(struct.pack('<hh', *(round(s * scale * 32767) for s in frame)) for frame in frames)
    )
