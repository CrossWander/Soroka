# The sound of Soroka's cards (build/card.wav, toast.ts ding), synthesized here from scratch, no recordings: one soft
# wooden tap (A4), ~250 ms. By the guides for a sound heard often: short, warm and quiet, a single plain note, a natural
# timbre, the middle register, nothing in the 2–5 kHz band people find unpleasant (low-passed at 1.5 kHz).
# python tools/card-sound.py   (writes build/card.wav)
import math, os, struct, wave

RATE = 44100
A4 = 440.0

def wood(f, ms, attack_ms=3, decay=9.0, knock=0.08):
    # the fundamental, and a marimba's 4th partial ("knock") kept faint and short
    parts = [(1.0, 1.0, decay), (3.98, knock, decay * 5)]
    n = int(RATE * ms / 1000); a = max(1, int(RATE * attack_ms / 1000))
    return [(0.5 - 0.5 * math.cos(math.pi * min(1.0, i / a))) * sum(amp * math.exp(-d * i / RATE) * math.sin(2 * math.pi * f * r * i / RATE) for r, amp, d in parts)
            for i in range(n)]

def lowpass(x, cut):
    a = math.exp(-2 * math.pi * cut / RATE); y = []; p = 0.0
    for v in x: p = (1 - a) * v + a * p; y.append(p)
    return y

def reverb(x, wet):
    # Schroeder: four damped combs in parallel, two allpasses in series
    def comb(x, d, fb=0.78, damp=0.5):
        y = [0.0] * len(x); st = 0.0; line = [0.0] * d; p = 0
        for i, v in enumerate(x):
            o = line[p]; st = o * (1 - damp) + st * damp; line[p] = v + st * fb; p = (p + 1) % d; y[i] = o
        return y
    def allpass(x, d, g=0.5):
        y = [0.0] * len(x); line = [0.0] * d; p = 0
        for i, v in enumerate(x):
            b = line[p]; y[i] = -v + b; line[p] = v + b * g; p = (p + 1) % d
        return y
    r = [sum(c) / 4 for c in zip(*(comb(x, d) for d in (1557, 1617, 1491, 1422)))]
    r = allpass(allpass(r, 556), 441)
    return [(1 - wet) * a + wet * b for a, b in zip(x, r)]

s = [0.0] * int(RATE * 0.38)
for i, v in enumerate(wood(A4, 300)): s[i] += v
s = reverb(lowpass(s, 1500), 0.15)
fade = int(RATE * 0.12)
for i in range(fade): s[-1 - i] *= (i / fade) ** 2  # no click at the end
peak = max(abs(v) for v in s); gain = 10 ** (-20 / 20) / peak  # -20 dB at its loudest
with wave.open(os.path.join(os.path.dirname(__file__), '..', 'build', 'card.wav'), 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
    w.writeframes(b''.join(struct.pack('<h', int(v * gain * 32767)) for v in s))
