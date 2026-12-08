# The sound of Soroka's cards (build/card.wav, toast.ts ding), synthesized here from scratch, no recordings:
# three wooden marimba-like notes going up a major chord (G5, B5, D6), 115 ms apart, in a small room.
# python tools/card-sound.py   (writes build/card.wav)
import math, os, struct, wave

RATE = 44100
G5, B5, D6 = 783.99, 987.77, 1174.66
WOOD = [(1.0, 1.0, 4.6), (3.98, 0.22, 26.0), (9.9, 0.05, 70.0)]  # partial: ratio, level, decay per second

def mallet(f, ms, attack_ms=3):
    n = int(RATE * ms / 1000); a = max(1, int(RATE * attack_ms / 1000))
    return [min(1.0, i / a) * sum(amp * math.exp(-dec * i / RATE) * math.sin(2 * math.pi * f * r * i / RATE) for r, amp, dec in WOOD)
            for i in range(n)]

def reverb(x, wet):
    # Schroeder: four damped combs in parallel, two allpasses in series (Freeverb's tunings)
    def comb(x, d, fb=0.72, damp=0.35):
        y = [0.0] * len(x); st = 0.0; line = [0.0] * d; p = 0
        for i, v in enumerate(x):
            o = line[p]; st = o * (1 - damp) + st * damp; line[p] = v + st * fb; p = (p + 1) % d; y[i] = o
        return y
    def allpass(x, d, g=0.5):
        y = [0.0] * len(x); line = [0.0] * d; p = 0
        for i, v in enumerate(x):
            b = line[p]; y[i] = -v + b; line[p] = v + b * g; p = (p + 1) % d
        return y
    combs = [comb(x, d) for d in (1116, 1188, 1277, 1356)]
    r = allpass(allpass([sum(c[i] for c in combs) / 4 for i in range(len(x))], 556), 441)
    return [(1 - wet) * a + wet * b for a, b in zip(x, r)]

gap = 115
s = [0.0] * int(RATE * (gap * 2 + 1400) / 1000)
for k, (f, g) in enumerate(((G5, 1.0), (B5, 0.85), (D6, 0.8))):
    o = int(RATE * k * gap / 1000)
    for i, v in enumerate(mallet(f, 1300)):
        if o + i < len(s): s[o + i] += v * g
s = reverb(s, 0.26)
fade = int(RATE * 0.04)
for i in range(fade): s[-1 - i] *= i / fade  # no click at the end
peak = max(abs(v) for v in s); gain = 10 ** (-14 / 20) / peak  # -14 dB at its loudest
with wave.open(os.path.join(os.path.dirname(__file__), '..', 'build', 'card.wav'), 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
    w.writeframes(b''.join(struct.pack('<h', int(v * gain * 32767)) for v in s))
