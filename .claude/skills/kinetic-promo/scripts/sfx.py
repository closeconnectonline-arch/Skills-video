#!/usr/bin/env python3
"""Sound design procedural para kinetic-promo.

- SFX sintetizados (whoosh, swish, pop, blips con glide tonal, clicks de UI, tecleo, sub 808, shimmer…)
- Cama musical procedural: 'bright' (pop juguetón, estilo aurora) o 'dark' (tech-house 123 BPM, estilo midnight)
- O pista del usuario (--music): se recorta al primer beat, se hace ducking bajo los SFX.
- Mezcla final normalizada a -14 LUFS / -1 dBTP (dos pasadas de loudnorm en ffmpeg).
Se puede usar suelto: python3 sfx.py cues.json 20 salida.wav [--music pista.mp3] [--style dark]
"""
import json, subprocess, sys, tempfile, os
import numpy as np
from scipy import signal

SR = 48000
rng = np.random.default_rng(7)


def env_ad(n, a, d, curve=4.0):
    a = max(1, int(a * SR)); t = np.arange(n)
    e = np.ones(n)
    e[:a] = np.linspace(0, 1, a) ** 1.5 if a < n else np.linspace(0, 1, n)[: min(a, n)] ** 1.5
    if n > a:
        e[a:] = np.exp(-curve * (t[a:] - a) / max(1, d * SR))
    return e


def bp(x, lo, hi, order=2):
    sos = signal.butter(order, [lo / (SR / 2), min(hi, SR / 2 - 100) / (SR / 2)], btype="band", output="sos")
    return signal.sosfilt(sos, x)


def lp(x, f, order=2):
    sos = signal.butter(order, min(f, SR / 2 - 100) / (SR / 2), btype="low", output="sos"); return signal.sosfilt(sos, x)


def hp(x, f, order=2):
    sos = signal.butter(order, f / (SR / 2), btype="high", output="sos"); return signal.sosfilt(sos, x)


def sweep_filter(noise, f0, f1, q=1.5, steps=48):
    """Ruido filtrado pasa-banda con centro que barre f0->f1 (por bloques con crossfade)."""
    n = len(noise); out = np.zeros(n); blk = n // steps + 1
    for i in range(steps):
        f = f0 * (f1 / f0) ** (i / max(1, steps - 1)); bw = f / q
        seg = bp(noise[max(0, i * blk - blk): (i + 1) * blk + blk], max(30, f - bw / 2), f + bw / 2)
        s = i * blk; e = min(n, s + blk)
        off = blk if i > 0 else 0
        out[s:e] = seg[off: off + (e - s)]
    return out


def tone(freqs, n, harm=(1, 0.35, 0.15), phase_rand=False):
    ph = 2 * np.pi * np.cumsum(freqs) / SR
    return sum(a * np.sin(ph * (k + 1)) for k, a in enumerate(harm))


def stereo(m, pan=0.0, width=0.0):
    l = m * np.sqrt(0.5 * (1 - pan)); r = m * np.sqrt(0.5 * (1 + pan))
    if width:
        d = int(width * SR / 1000); r = np.concatenate([np.zeros(d), r[:-d]]) if d else r
    return np.stack([l, r], 1)


# ---------------- SFX ----------------
def s_whoosh(rev=False, dur=0.55, f0=250, f1=4500):
    n = int(dur * SR); x = rng.standard_normal(n)
    y = sweep_filter(x, f0, f1, q=1.2) if not rev else sweep_filter(x, f1 * 0.6, f0 * 2, q=1.2)
    t = np.linspace(0, 1, n)
    e = (np.sin(np.pi * t ** (0.6 if not rev else 1.8))) ** 2
    if rev:
        e = t ** 2.5 * (t < 0.97) + (t >= 0.97) * (1 - (t - 0.97) / 0.03)
    y = y * e; y /= np.abs(y).max() + 1e-9
    st = np.stack([y * np.linspace(1, 0.6, n), y * np.linspace(0.6, 1, n)], 1)
    return st * 0.8, (n if rev else 0)


def s_swish():
    a, _ = s_whoosh(False, 0.28, 900, 7000); return a * 0.55, 0


def s_swell(dur=1.1):
    n = int(dur * SR); t = np.arange(n) / SR
    f = 220 * 2 ** (np.array([0, 4, 7, 11]) / 12)
    pad = sum(np.sin(2 * np.pi * fi * t * (1 + 0.002 * k)) for k, fi in enumerate(f)) / 4
    noise = hp(rng.standard_normal(n), 3000) * 0.08
    e = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2
    y = (lp(pad, 2500) + noise) * e
    return stereo(y / (np.abs(y).max() + 1e-9) * 0.45, 0, 8), 0


def s_blip(f0=520, f1=780, dur=0.16, gain=0.55):
    """Blip tonal con glide de pitch (los 'stacks' armónicos del video de referencia)."""
    n = int(dur * SR); f = np.geomspace(f0, f1, n)
    y = tone(f, n, (1, 0.5, 0.25, 0.12)) * env_ad(n, 0.004, dur * 0.6, 3)
    y = lp(y, 5000)
    return stereo(y / np.abs(y).max() * gain, rng.uniform(-0.3, 0.3)), 0


def s_pop():
    n = int(0.09 * SR); f = np.geomspace(900, 180, n)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(n, 0.001, 0.05, 5)
    y += bp(rng.standard_normal(n), 2000, 6000) * env_ad(n, 0.0005, 0.008, 6) * 0.3
    return stereo(y / np.abs(y).max() * 0.6), 0


def s_tick(gain=0.35):
    n = int(0.025 * SR); y = bp(rng.standard_normal(n), 3000, 9000) * env_ad(n, 0.0003, 0.006, 6)
    y += np.sin(2 * np.pi * 2400 * np.arange(n) / SR) * env_ad(n, 0.0003, 0.01, 6) * 0.4
    return stereo(y / np.abs(y).max() * gain, rng.uniform(-0.2, 0.2)), 0


def s_type():
    n = int(0.045 * SR); c = rng.uniform(1800, 3200)
    y = bp(rng.standard_normal(n), c * 0.6, c * 1.6) * env_ad(n, 0.0005, 0.012, 5)
    y += bp(rng.standard_normal(n), 150, 400) * env_ad(n, 0.0005, 0.02, 5) * 0.6
    return stereo(y / np.abs(y).max() * rng.uniform(0.25, 0.38), rng.uniform(-0.25, 0.25)), 0


def s_click():
    a = s_tick(0.5)[0]; b = s_tick(0.35)[0]; n = int(0.06 * SR)
    out = np.zeros((n, 2)); out[: len(a)] += a; d = int(0.035 * SR); out[d: d + len(b)] += b[: n - d]
    return out, 0


def s_sub(dur=1.3):
    n = int(dur * SR); f = 42 + (120 - 42) * np.exp(-np.arange(n) / (0.045 * SR))
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(n, 0.002, dur * 0.55, 3)
    y = np.tanh(y * 1.8) / np.tanh(1.8)
    y += bp(rng.standard_normal(n), 1500, 8000) * env_ad(n, 0.0005, 0.01, 6) * 0.25
    return stereo(y * 0.9), 0


def s_shimmer(dur=1.2):
    n = int(dur * SR); t = np.arange(n) / SR; y = np.zeros(n)
    for k, f in enumerate([1568, 2093, 2637, 3136, 4186]):
        y += np.sin(2 * np.pi * f * t + k) * env_ad(n, 0.01 + k * 0.03, dur * 0.5, 3) * (0.9 ** k)
    y *= 0.6 + 0.4 * np.sin(2 * np.pi * 9 * t)
    return stereo(y / np.abs(y).max() * 0.22, 0, 12), 0


def s_toggle():
    a = s_pop()[0] * 0.7; b = s_blip(700, 1050, 0.12, 0.35)[0]; n = max(len(a), len(b) + 2000)
    o = np.zeros((n, 2)); o[: len(a)] += a; o[2000: 2000 + len(b)] += b; return o, 0


def s_success():
    o = np.zeros((int(0.5 * SR), 2))
    for i, f in enumerate([660, 880, 1320]):
        b = s_blip(f, f * 1.01, 0.22, 0.32)[0]; s = int(i * 0.07 * SR); o[s: s + len(b)] += b
    return o, 0


def s_burst():
    a = s_whoosh(False, 0.7, 200, 6000)[0]; o = a.copy()
    for i in range(6):
        b = s_pop()[0] * 0.35; s = int((0.03 + i * 0.035) * SR); o[s: s + len(b)] += b
    return o, 0


def s_sparkle():
    o = np.zeros((int(0.7 * SR), 2))
    for i in range(14):
        b = s_blip(rng.uniform(1500, 3500), rng.uniform(1500, 4000), 0.05, 0.18)[0]; s = int(rng.uniform(0, 0.6) * SR)
        o[s: s + len(b)] += b[: len(o) - s]
    return o, 0


SFX = {
    "whoosh": lambda: s_whoosh(False), "whooshRev": lambda: s_whoosh(True, 0.7), "swish": s_swish, "swell": s_swell,
    "blip": lambda: s_blip(rng.uniform(480, 620), rng.uniform(640, 760)), "blipUp": lambda: s_blip(380, 900, 0.2),
    "blipDown": lambda: s_blip(900, 420, 0.18), "pop": s_pop, "tick": s_tick, "type": s_type, "click": s_click,
    "sub": s_sub, "shimmer": s_shimmer, "toggle": s_toggle, "success": s_success, "burst": s_burst, "sparkle": s_sparkle,
}


# ---------------- música procedural ----------------
def kick(n_len=0.45):
    n = int(n_len * SR); f = 48 + 160 * np.exp(-np.arange(n) / (0.03 * SR))
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(n, 0.001, 0.25, 4)
    return np.tanh(y * 2) * 0.9


def clap():
    n = int(0.25 * SR); y = bp(rng.standard_normal(n), 900, 4000) * env_ad(n, 0.001, 0.08, 5)
    return y / np.abs(y).max() * 0.45


def hat(open_=False):
    n = int((0.18 if open_ else 0.05) * SR); y = hp(rng.standard_normal(n), 7000) * env_ad(n, 0.0005, 0.05 if open_ else 0.012, 5)
    return y / np.abs(y).max() * (0.18 if open_ else 0.14)


def pluck(f, dur):
    n = int(dur * SR); t = np.arange(n) / SR
    y = (signal.sawtooth(2 * np.pi * f * t) * 0.5 + np.sin(2 * np.pi * f * t)) * env_ad(n, 0.003, 0.18, 3)
    return lp(y, 2600) * 0.16


def bass(f, dur):
    n = int(dur * SR); t = np.arange(n) / SR
    y = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t)
    return np.tanh(y * 1.4) * env_ad(n, 0.005, dur * 0.8, 2) * 0.32


def pad(freqs, dur):
    n = int(dur * SR); t = np.arange(n) / SR
    y = sum(signal.sawtooth(2 * np.pi * f * (1 + d) * t) for f in freqs for d in (-0.003, 0.003))
    y = lp(y / (len(freqs) * 2), 1400) * np.minimum(1, np.minimum(t / 0.3, (dur - t) / 0.3 + 0.01))
    return y * 0.12


def place(buf, x, t, gain=1.0):
    s = int(t * SR)
    if s >= len(buf) or s + len(x) <= 0:
        return
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    a = max(0, -s); s = max(0, s); e = min(len(buf), s + len(x) - a)
    buf[s:e] += x[a: a + (e - s)] * gain


def music_bed(dur, style="bright", bpm=None, hits=()):
    bpm = bpm or (123 if style == "dark" else 100)
    beat = 60 / bpm; out = np.zeros((int((dur + 2) * SR), 2))
    if style == "dark":
        roots = [55.0, 55.0, 43.65, 49.0]  # A1 A1 F1 G1
        chords = [[220, 261.6, 329.6], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]]
    else:
        roots = [87.3, 65.4, 73.4, 58.3]  # F C D Bb
        chords = [[349.2, 440, 523.3], [261.6, 329.6, 392], [293.7, 349.2, 440], [233.1, 293.7, 349.2]]
    drop = hits[0] if hits else 0.0
    nb = int(dur / beat) + 2
    for b in range(nb):
        t = b * beat; bar = (b // 4) % 4; intro = t < drop - 0.05
        if style == "dark":
            if not intro:
                place(out, kick(), t)
                if b % 2 == 1: place(out, clap(), t)
                place(out, bass(roots[bar], beat * 0.4), t + beat * 0.5)
            place(out, hat(), t + beat * 0.5)
            if b % 4 == 0: place(out, stereo(pad(chords[bar], beat * 4), 0, 10), t, 0.6 if intro else 1)
        else:
            if not intro:
                if b % 2 == 0: place(out, kick(0.35) * 0.8, t)
                if b % 2 == 1: place(out, clap() * 0.8, t)
                place(out, bass(roots[bar], beat * 0.9), t)
            for k in range(2):
                f = chords[bar][(b * 2 + k) % 3] * (2 if (b + k) % 3 == 0 else 1)
                place(out, stereo(pluck(f, beat * 0.5), 0.3 if k else -0.3), t + k * beat / 2, 0.7 if intro else 1)
            place(out, hat(), t + beat * 0.5)
    if drop > 0:  # intro filtrada (filtro pasa-bajos que se abre hacia el drop)
        n = int(drop * SR)
        if n > 2000:
            seg = out[:n].copy(); lpd = np.stack([lp(seg[:, 0], 700), lp(seg[:, 1], 700)], 1)
            mixc = np.linspace(1, 0, n)[:, None] ** 2
            out[:n] = lpd * mixc + seg * (1 - mixc)
    return out[: int(dur * SR)]


def load_music(path, dur, offset):
    tmp = tempfile.mktemp(suffix=".wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(offset), "-i", path, "-t", str(dur + 0.5), "-ac", "2", "-ar", str(SR), tmp], check=True)
    from scipy.io import wavfile
    sr, d = wavfile.read(tmp); os.remove(tmp)
    d = d.astype(np.float32) / (32768.0 if d.dtype == np.int16 else 1.0)
    out = np.zeros((int(dur * SR), 2)); out[: min(len(d), len(out))] = d[: len(out)]
    n = int(1.2 * SR); out[-n:] *= np.linspace(1, 0, n)[:, None]  # fade out final
    return out


def build_mix(cues, dur, out_wav, music=None, music_offset=0.0, style="bright", bpm=None, hits=()):
    N = int(dur * SR); sfx = np.zeros((N + SR, 2))
    for c in sorted(cues, key=lambda c: c["t"]):
        f = SFX.get(c["type"])
        if not f:
            continue
        x, pre = f()
        place(sfx, x, c["t"] - pre / SR, c.get("gain", 1.0))
    sfx = sfx[:N]
    if music:
        mus = load_music(music, dur, music_offset) * 0.8
    elif style:
        mus = music_bed(dur, style, bpm, hits)
        mus /= np.abs(mus).max() + 1e-9; mus *= 0.5
    else:
        mus = np.zeros_like(sfx)
    # micro-silencio antes de cada golpe (truco 'stop-drop' de las referencias)
    for h in hits[1:] if not music else []:
        a, b = int((h - 0.22) * SR), int(h * SR)
        if 0 < a < b < len(mus):
            mus[a:b] *= np.linspace(1, 0.05, b - a)[:, None] ** 0.5
    # ducking: la música baja hasta -5 dB cuando suenan SFX
    envs = np.abs(sfx).max(1); envs = signal.filtfilt(*signal.butter(1, 12 / (SR / 2)), envs)
    duck = 1 - 0.45 * np.clip(envs / (envs.max() + 1e-9) * 2, 0, 1)
    mixd = mus * duck[:, None] + sfx * 0.9
    mixd = np.tanh(mixd * 1.1) / 1.1
    from scipy.io import wavfile
    raw = out_wav + ".raw.wav"; wavfile.write(raw, SR, (mixd * 0.9).astype(np.float32))
    loudnorm(raw, out_wav); os.remove(raw)


def loudnorm(src, dst, I=-14, TP=-1, LRA=11):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", src, "-af", f"loudnorm=I={I}:TP={TP}:LRA={LRA}:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
    j = json.loads(r[r.rfind("{"): r.rfind("}") + 1])
    af = (f"loudnorm=I={I}:TP={TP}:LRA={LRA}:measured_I={j['input_i']}:measured_TP={j['input_tp']}:"
          f"measured_LRA={j['input_lra']}:measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-af", af, "-ar", str(SR), dst], check=True)


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser(); ap.add_argument("cues"); ap.add_argument("dur", type=float); ap.add_argument("out")
    ap.add_argument("--music"); ap.add_argument("--style", default="bright"); ap.add_argument("--bpm", type=float)
    a = ap.parse_args(); cues = json.load(open(a.cues))
    build_mix(cues, a.dur, a.out, a.music, 0, a.style, a.bpm, [c["t"] for c in cues if c["type"] == "sub"])
