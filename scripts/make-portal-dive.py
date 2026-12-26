#!/usr/bin/env python3
"""Makes assets/sounds/portal-dive.wav, the sound of the portal's dive.

Deep, with no rush of air. Timed to the dive on screen (PORTAL_DIVE_MS in
src/lib/journey.tsx): a low drone swells and sinks an octave as the zoom speeds
up, throbbing faster and drifting around the listener; then one heavy "doom"
as they pass through, just as the screen goes black; then the dark space rings
on while the app comes up.

A phone's speaker plays almost nothing under 200 Hz, so the low notes are
driven hard enough to grow overtones: the ear fills in the depth from those.
Standard library only.
"""
import math
import struct
import wave
from pathlib import Path

RATE = 44100
DIVE = 1.15  # Seconds: PORTAL_DIVE_MS.
SECONDS = 3.2
PEAK = 0.85
OUT = Path(__file__).resolve().parent.parent / 'assets/sounds/portal-dive.wav'

COUNT = int(RATE * SECONDS)
TAU = 2 * math.pi


class LowPass:
    """Two poles, so what is above the cutoff goes quickly."""

    def __init__(self):
        self.a = self.b = 0.0

    def run(self, x, cutoff):
        k = 1 - math.exp(-TAU * cutoff / RATE)
        self.a += k * (x - self.a)
        self.b += k * (self.a - self.b)
        return self.b


class Echo:
    """One ear's share of a huge dark space: four damped combs, then two all-passes."""

    def __init__(self, shift):
        self.combs = [[0.0] * (n + shift) for n in (3541, 3907, 4271, 4787)]
        self.passes = [[0.0] * (n + shift) for n in (1051, 337)]
        self.dull = [0.0] * 4

    def run(self, x, i):
        out = 0.0
        for k, line in enumerate(self.combs):
            at = i % len(line)
            y = line[at]
            self.dull[k] += 0.16 * (y - self.dull[k])
            line[at] = x + self.dull[k] * 0.84
            out += y * 0.25
        for line in self.passes:
            at = i % len(line)
            y = line[at]
            line[at] = out + y * 0.5
            out = y - out * 0.5
        return out


def saw(phase):
    """A soft saw: its first eight overtones."""
    return sum(math.sin(n * phase) / n for n in range(1, 9))


# The drone: a root and its fifth, each voice a hair out of tune with the next
# and leaning to its own side.
VOICES = [(1.0, -0.5, 1.0), (1.006, 0.5, 1.0), (0.501, 0.0, 0.9), (1.498, -0.8, 0.35), (1.507, 0.8, 0.35)]
phases = [k * 1.3 for k in range(len(VOICES))]
filters = [LowPass(), LowPass()]
echoes = [Echo(0), Echo(61)]
throb = 0.0
doom = 0.0
frames = []
for i in range(COUNT):
    t = i / RATE
    x = min(1.0, t / DIVE)
    near = x**1.8
    after = max(0.0, t - DIVE)

    # The drone sinks an octave on the way in, and is swallowed by the hit.
    pitch = 110 * 2 ** (-near)
    level = (0.12 + 0.88 * near) * math.exp(-after / 0.10)
    # A slow throb that quickens, like something enormous drawing near.
    throb += TAU * (3 + 9 * near) / RATE
    level *= 1 - 0.38 * (0.5 + 0.5 * math.cos(throb))
    # The whole of it drifts from one side to the other and back.
    drift = 0.45 * math.sin(TAU * 1.25 * x**1.6)
    pair = [0.0, 0.0]
    if level > 1e-4:
        for k, (ratio, side, gain) in enumerate(VOICES):
            phases[k] += TAU * pitch * ratio / RATE
            tone = saw(phases[k]) * gain
            lean = max(-1.0, min(1.0, side + drift))
            pair[0] += tone * math.sqrt(0.5 - 0.5 * lean)
            pair[1] += tone * math.sqrt(0.5 + 0.5 * lean)
    # Opening up as it nears, yet always dark.
    pair = [filters[c].run(pair[c], 220 + 700 * near) * level for c in (0, 1)]

    # DOOM: a struck, falling low note, with the dark partials of something
    # huge and hollow, which are what a phone's speaker can carry.
    hit = 0.0
    if t > DIVE - 0.02:
        s = t - (DIVE - 0.02)
        doom += TAU * (49 + 95 * math.exp(-s / 0.075)) / RATE
        body = math.sin(doom) * math.exp(-s / 0.62)
        skin = math.sin(2 * doom + 0.4) * math.exp(-s / 0.34)
        growl = sum(math.sin(n * doom + n) / n**0.5 for n in range(3, 9)) * math.exp(-s / 0.4)
        shell = sum(
            gain * math.sin(TAU * hz * s) * math.exp(-s / ring)
            for hz, gain, ring in ((173, 1.0, 0.75), (236, 0.8, 0.6), (311, 0.6, 0.45), (418, 0.35, 0.3))
        )
        hit = 1.1 * body + 0.8 * skin + 0.42 * growl + 0.55 * shell
        hit *= 1 - math.exp(-s / 0.004)

    # Driven: this is where the overtones a small speaker can play come from.
    dry = [math.tanh(1.5 * pair[c] * 0.55 + 1.35 * hit) for c in (0, 1)]
    wet = [echoes[c].run(dry[c] * 0.5, i) for c in (0, 1)]
    # Partly shared, so no note rings on in one ear alone.
    wet = [0.62 * wet[c] + 0.38 * wet[1 - c] for c in (0, 1)]
    edge = min(1.0, t / 0.08, ((SECONDS - t) / 0.9) ** 1.5 if t > SECONDS - 0.9 else 1.0)
    frames.append([(dry[c] * 0.8 + wet[c] * 0.6) * edge for c in (0, 1)])

scale = PEAK / max(abs(s) for frame in frames for s in frame)
with wave.open(str(OUT), 'wb') as out:
    out.setnchannels(2)
    out.setsampwidth(2)
    out.setframerate(RATE)
    out.writeframes(
        b''.join(struct.pack('<hh', *(round(s * scale * 32767) for s in frame)) for frame in frames)
    )
