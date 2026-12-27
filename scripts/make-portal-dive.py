#!/usr/bin/env python3
"""Makes assets/sounds/portal-dive.wav, the sound of the portal's dive.

Sparkling, with nothing low in it at all. Timed to the dive on screen
(PORTAL_DIVE_MS in src/lib/journey.tsx): tiny bells glint around the listener,
more of them and higher as the zoom speeds up; a high, soft chord swells in as
they pass through, just as the screen goes black; then the last glints scatter
and ring away while the app comes up. Standard library only.

Not in the app for now: to have it back, run this, then load and play the file
with modules/ksetaria-sounds as the dive begins.
"""
import math
import random
import struct
import wave
from pathlib import Path

RATE = 44100
DIVE = 1.15  # Seconds: PORTAL_DIVE_MS.
SECONDS = 2.55  # Rings on a little after Home has faded in.
PEAK = 0.45  # High notes carry: louder would be piercing.
OUT = Path(__file__).resolve().parent.parent / 'assets/sounds/portal-dive.wav'

COUNT = int(RATE * SECONDS)
TAU = 2 * math.pi
random.seed(11)  # The same file every time.

left = [0.0] * COUNT
right = [0.0] * COUNT

D4 = 293.66
# D major with no fourth or seventh: any of these ring well together.
SCALE = [D4 * 2 ** (step / 12) for step in (0, 2, 4, 7, 9)]


def note(index):
    """The scale's notes in order, climbing through the octaves from D4."""
    return SCALE[index % 5] * 2 ** (index // 5)


def bell(start, hz, gain, ring, pan):
    """A small bell: a pure note, and a fainter one above it that goes sooner."""
    first = int(start * RATE)
    gl = gain * math.sqrt(0.5 - 0.5 * pan)
    gr = gain * math.sqrt(0.5 + 0.5 * pan)
    # The far ear hears it a moment later.
    lag_l, lag_r = int(max(0, pan) * 24), int(max(0, -pan) * 24)
    for i in range(int(min(ring * 5, SECONDS - start) * RATE) - 30):
        t = i / RATE
        s = math.sin(TAU * hz * t) * math.exp(-t / ring)
        if hz < 5000:
            s += 0.3 * math.sin(TAU * hz * 2.76 * t) * math.exp(-t / (ring * 0.35))
        s *= 1 - math.exp(-t / 0.0015)
        left[first + i + lag_l] += s * gl
        right[first + i + lag_r] += s * gr


def swell(start, rise, hz, gain, ring, pan):
    """A note with no strike: it fades in over `rise` seconds, then rings away."""
    first = int(start * RATE)
    gl = gain * math.sqrt(0.5 - 0.5 * pan)
    gr = gain * math.sqrt(0.5 + 0.5 * pan)
    for i in range(COUNT - first):
        t = i / RATE
        if t < rise:
            shape = 0.5 - 0.5 * math.cos(math.pi * t / rise)
        else:
            shape = math.exp(-(t - rise) / ring)
        s = math.sin(TAU * hz * t) * shape
        left[first + i] += s * gl
        right[first + i] += s * gr


# The way in: glints circling the listener, quicker, higher and brighter.
t = 0.02
while t < DIVE - 0.02:
    near = (t / DIVE) ** 1.8
    around = math.sin(TAU * 1.6 * (t / DIVE) ** 1.5)
    index = round(12 + 9 * near + random.uniform(-2.5, 2.5))
    gain = (0.10 + 0.20 * near) * random.uniform(0.7, 1.2)
    pan = max(-0.95, min(0.95, 0.8 * around + random.uniform(-0.25, 0.25)))
    bell(t, note(index), gain, 0.09 + 0.10 * random.random(), pan)
    t += random.uniform(0.7, 1.3) / (12 + 40 * near)

# Passing through: the chord fades in around the moment, spread wide, its high
# notes a little after its low ones.
for index, gain, pan in (
    (7, 0.14, -0.35),
    (8, 0.16, 0.35),
    (10, 0.24, 0.6),
    (13, 0.20, -0.15),
    (15, 0.18, 0.8),
    (17, 0.14, -0.8),
    (20, 0.10, 0.2),
):
    swell(DIVE - 0.4 + 0.012 * index, 0.6, note(index), gain * 0.7, 0.36, pan)

# The last glints, thinning out as they drift down.
for k in range(22):
    p = k / 21
    index = round(21 - 6 * p + random.uniform(-2, 2))
    pan = (1 if k % 2 else -1) * random.uniform(0.3, 0.95)
    bell(DIVE + 0.04 + 0.85 * p**1.3, note(index), 0.17 * (1 - 0.7 * p), 0.16, pan)


class Echo:
    """One ear's share of a bright, airy space: four combs, then two all-passes."""

    def __init__(self, shift):
        self.combs = [[0.0] * (n + shift) for n in (1687, 1931, 2153, 2371)]
        self.passes = [[0.0] * (n + shift) for n in (556, 225)]
        self.dull = [0.0] * 4

    def run(self, x, i):
        out = 0.0
        for k, line in enumerate(self.combs):
            at = i % len(line)
            y = line[at]
            self.dull[k] += 0.7 * (y - self.dull[k])
            line[at] = x + self.dull[k] * 0.82
            out += y * 0.25
        for line in self.passes:
            at = i % len(line)
            y = line[at]
            line[at] = out + y * 0.5
            out = y - out * 0.5
        return out


echoes = [Echo(0), Echo(41)]
frames = []
for i in range(COUNT):
    t = i / RATE
    dry = (left[i], right[i])
    wet = [echoes[c].run(dry[c] * 0.5, i) for c in (0, 1)]
    edge = min(1.0, ((SECONDS - t) / 0.5) ** 1.5 if t > SECONDS - 0.5 else 1.0)
    # Partly shared, so no note rings on in one ear alone.
    frames.append(
        [(dry[c] + 0.5 * (0.65 * wet[c] + 0.35 * wet[1 - c])) * edge for c in (0, 1)]
    )

scale = PEAK / max(abs(s) for frame in frames for s in frame)
OUT.parent.mkdir(exist_ok=True)
with wave.open(str(OUT), 'wb') as out:
    out.setnchannels(2)
    out.setsampwidth(2)
    out.setframerate(RATE)
    out.writeframes(
        b''.join(struct.pack('<hh', *(round(s * scale * 32767) for s in frame)) for frame in frames)
    )
