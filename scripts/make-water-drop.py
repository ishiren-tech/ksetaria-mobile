#!/usr/bin/env python3
"""Makes assets/sounds/water-drop.wav, the sound of a button being pressed.

A drop is heard as the air bubble it pulls under: a pure tone that dies away
quickly while its pitch slides up. A tick of the surface breaking comes first,
and a second, smaller bubble just after. Standard library only.
"""
import math
import struct
import wave
from pathlib import Path

RATE = 44100
SECONDS = 0.2
PEAK = 0.4  # Quiet: it is heard many times a day.
OUT = Path(__file__).resolve().parent.parent / 'assets/sounds/water-drop.wav'


def bubble(t, start, low, high, rise, decay, level):
    """One bubble's sound at time t: from `low` up towards `high` Hz."""
    t -= start
    if t < 0:
        return 0.0
    # The pitch is high - (high - low) * e^(-t / rise); its phase is the integral.
    phase = high * t - (high - low) * rise * (1 - math.exp(-t / rise))
    attack = 1 - math.exp(-t / 0.0012)
    return level * attack * math.exp(-t / decay) * math.sin(2 * math.pi * phase)


def sample(t):
    drop = bubble(t, 0.0, 520, 1500, 0.045, 0.034, 1.0)
    echo = bubble(t, 0.062, 900, 2100, 0.030, 0.018, 0.28)
    tick = 0.10 * math.exp(-t / 0.0016) * math.sin(2 * math.pi * 3400 * t)
    # Down to true silence by the end, so it never stops with a click.
    fade = min(1.0, (SECONDS - t) / 0.03)
    return (drop + echo + tick) * fade


samples = [sample(i / RATE) for i in range(int(RATE * SECONDS))]
scale = PEAK / max(abs(s) for s in samples)
with wave.open(str(OUT), 'wb') as out:
    out.setnchannels(1)
    out.setsampwidth(2)
    out.setframerate(RATE)
    out.writeframes(b''.join(struct.pack('<h', round(s * scale * 32767)) for s in samples))
