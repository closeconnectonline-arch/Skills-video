#!/usr/bin/env python3
"""Analizador de referencias para kinetic-promo.

Extrae de un video de referencia los datos que definen su estilo de animación y sonido:
  - calidad de la fuente (resolución, fps, si es repost)
  - cortes y transiciones (corte seco, blur, zoom, deslizamiento, fundido) y su duración
  - curvas de movimiento reales (flujo óptico) -> easing más probable, duración, ataque, rebote
  - firmas de efectos (vidrio acanalado, mosaico/puntos, desenfoque, zoom radial, rotación, tecleo, contador)
  - paleta, claro/oscuro, saturación
  - tipografía y guion por OCR (tamaño relativo, palabras por segundo, mayúsculas, color)
  - audio: BPM, beats, golpes de subgrave, clicks/tecleo, silencios, loudness y sincronía con la imagen
Salida: carpeta con report.json, report.md (español), hoja de contacto y timeline.png.
Además registra el video en la biblioteca (biblioteca/library.json) para que learn.py actualice el perfil aprendido.

Uso: python3 analyze.py video.mp4 [--out analisis/<id>] [--source URL] [--style-hint aurora] [--ocr-fps 3] [--no-ocr]
"""
import argparse, json, math, os, re, subprocess, sys, hashlib, datetime
from pathlib import Path
import numpy as np
import cv2
sys.path.insert(0, str(Path(__file__).resolve().parent))
import tracker

HERE = Path(__file__).resolve().parent
LIB = HERE.parent / "biblioteca"

# ---------------------------------------------------------------- utilidades
def probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", path],
                       capture_output=True, text=True, check=True)
    j = json.loads(r.stdout)
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    a = next((s for s in j["streams"] if s["codec_type"] == "audio"), None)
    num, den = map(float, v.get("avg_frame_rate", "30/1").split("/"))
    return {"width": int(v["width"]), "height": int(v["height"]), "fps": round(num / den if den else 30, 3),
            "duration": float(j["format"]["duration"]), "vcodec": v["codec_name"],
            "bitrate_kbps": round(float(j["format"].get("bit_rate", 0)) / 1000),
            "has_audio": a is not None, "audio_sr": int(a["sample_rate"]) if a else None}

EASINGS = {
    "linear": lambda u: u,
    "inCubic": lambda u: u ** 3,
    "outQuad": lambda u: 1 - (1 - u) ** 2,
    "outCubic": lambda u: 1 - (1 - u) ** 3,
    "outQuint": lambda u: 1 - (1 - u) ** 5,
    "outExpo": lambda u: np.where(u >= 1, 1, 1 - 2 ** (-10 * u)),
    "inExpo": lambda u: np.where(u <= 0, 0, 2 ** (10 * u - 10)),
    "inOutCubic": lambda u: np.where(u < .5, 4 * u ** 3, 1 - (-2 * u + 2) ** 3 / 2),
    "inOutExpo": lambda u: np.where(u < .5, 2 ** (20 * u - 10) / 2, (2 - 2 ** (-20 * u + 10)) / 2),
}

EASE_FIT = dict(EASINGS)
EASE_FIT["outBack"] = lambda u: 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2
EASE_FIT["spring"] = lambda u: 1 - np.exp(-6 * u) * np.cos(11 * u)

def fit_motion(v, fps):
    """Ajusta (easing, duración D, inicio t0, amplitud) a la velocidad firmada v[k] (desplazamiento por frame).
    Robusto a colas invisibles (outExpo) porque compara el perfil completo, no un tramo recortado."""
    v = np.asarray(v, float); n = len(v)
    if n < 4 or np.abs(v).sum() == 0: return None
    if v.sum() < 0: v = -v
    k = np.arange(n + 1, dtype=float)
    pk = int(np.argmax(np.abs(v))); best = None
    nv = (v ** 2).sum()
    for name, f in EASE_FIT.items():
        for D in range(3, min(int(2.5 * fps), n + 25)):
            for t0 in range(max(-2, pk - D), pk + 1):
                u = np.clip((k - t0) / D, 0, 1)
                pos = f(u); p = np.diff(pos)
                pp = (p ** 2).sum()
                if pp <= 0: continue
                A = (v @ p) / pp
                if A <= 0: continue
                err = ((v - A * p) ** 2).sum() / nv
                if best is None or err < best[0]:
                    best = (err, name, D, t0, A)
    if not best: return None
    err, name, D, t0, A = best
    return {"easing": name, "dur": round(D / fps, 3), "t0_frame": t0, "error": round(float(err), 3), "ajuste": round(1 - float(err), 2)}

def fit_easing(vel):
    """vel = perfil de velocidad de un evento. Ajusta la curva de progreso acumulado."""
    vel = np.clip(np.asarray(vel, float), 0, None)
    if vel.sum() <= 0 or len(vel) < 4:
        return None
    c = np.concatenate([[0], np.cumsum(vel)]) / vel.sum()
    u = np.linspace(0, 1, len(c))
    errs = {k: float(np.sqrt(np.mean((f(u) - c) ** 2))) for k, f in EASINGS.items()}
    best = min(errs, key=errs.get)
    pk = int(np.argmax(vel))
    attack = pk / max(1, len(vel) - 1)
    # rebote: segundo máximo después de que la velocidad bajó (resorte / outBack)
    after = vel[pk:]
    overshoot = False
    if len(after) > 5:
        mn = np.argmin(after[: max(2, len(after) * 2 // 3)])
        if mn > 1 and after[mn:].max() > 0.25 * vel[pk] and after[mn:].max() > after[mn] * 1.8:
            overshoot = True
    return {"easing": best, "rmse": round(errs[best], 4), "attack": round(attack, 2), "overshoot": overshoot,
            "ranking": sorted(errs, key=errs.get)[:3]}

def smooth(x, k=3):
    if len(x) < k:
        return x
    return np.convolve(x, np.ones(k) / k, mode="same")

def hexc(rgb):
    return "#%02X%02X%02X" % tuple(int(v) for v in rgb)

# ---------------------------------------------------------------- análisis visual
def visual_pass(path, meta, work_w=360):
    cap = cv2.VideoCapture(path)
    fps = meta["fps"] or 30
    prev = None; rows = []; thumbs = []
    H0, W0 = meta["height"], meta["width"]
    ww = work_w; hh = int(round(H0 * ww / W0 / 2) * 2)
    yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32)
    cx, cy = ww / 2, hh / 2
    rx, ry = xx - cx, yy - cy
    rn = np.sqrt(rx ** 2 + ry ** 2) + 1e-6
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    grays = []
    i = 0
    while True:
        ok, fr = cap.read()
        if not ok:
            break
        small = cv2.resize(fr, (ww, hh), interpolation=cv2.INTER_AREA)
        g = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
        row = {"t": i / fps, "luma": float(g.mean()), "sat": float(hsv[..., 1].mean()),
               "sharp": float(cv2.Laplacian(g, cv2.CV_32F).var())}
        if prev is not None:
            row["diff"] = float(np.abs(g.astype(np.int16) - prev.astype(np.int16)).mean())
            gb = cv2.GaussianBlur(g, (5, 5), 1.4)
            f = dis.calc(prevb, gb, None)
            # solo zonas con textura y que de verdad cambiaron (ignora grano y ruido de compresión)
            tex = (cv2.Laplacian(gb, cv2.CV_32F, ksize=3) ** 2 > 40) | (np.abs(gb.astype(np.int16) - prevb.astype(np.int16)) > 10)
            changed = np.abs(gb.astype(np.int16) - prevb.astype(np.int16)) > 6
            msk = tex & changed
            fx, fy = f[..., 0] * msk, f[..., 1] * msk
            mag = np.sqrt(fx ** 2 + fy ** 2)
            row["flow"] = float(mag.mean())
            row["dx"], row["dy"] = float(fx.mean()), float(fy.mean())
            row["div"] = float(((fx * rx + fy * ry) / rn).mean())     # + = zoom in / expansión
            row["curl"] = float(((fy * rx - fx * ry) / rn).mean())    # rotación
            # coherencia: cuánta del movimiento va en una sola dirección (deslizamiento/paneo)
            row["coh"] = float(np.hypot(row["dx"], row["dy"]) / (row["flow"] + 1e-6))
        else:
            row.update(diff=0.0, flow=0.0, dx=0.0, dy=0.0, div=0.0, curl=0.0, coh=0.0)
        # firmas de efecto
        gx = np.abs(cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3)).mean(0)
        spec = np.abs(np.fft.rfft(gx - gx.mean()))
        lo = max(3, ww // 60); hi = ww // 6
        band = spec[lo:hi]
        row["stripes"] = float(band.max() / (np.median(spec[1:]) + 1e-6)) if len(band) else 0.0
        row["stripe_period"] = float(ww / (lo + int(np.argmax(band)))) / ww if len(band) else 0.0
        # mosaico de puntos/píxeles: periodicidad en x e y a la vez
        gy = np.abs(cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)).mean(1)
        specy = np.abs(np.fft.rfft(gy - gy.mean()))
        bandy = specy[max(3, hh // 60): hh // 6]
        row["grid"] = float(min(row["stripes"], bandy.max() / (np.median(specy[1:]) + 1e-6) if len(bandy) else 0))
        rows.append(row)
        if i % max(1, int(round(fps / 2))) == 0:
            thumbs.append(cv2.resize(small, (64, int(64 * hh / ww))))
        grays.append(g); prev = g; prevb = cv2.GaussianBlur(g, (5, 5), 1.4); i += 1
    cap.release()
    return rows, thumbs, grays

def palette(thumbs, k=7):
    from sklearn.cluster import KMeans
    px = np.concatenate([cv2.cvtColor(t, cv2.COLOR_BGR2RGB).reshape(-1, 3) for t in thumbs]).astype(np.float32)
    if len(px) > 60000:
        px = px[np.random.default_rng(0).choice(len(px), 60000, replace=False)]
    km = KMeans(k, n_init=4, random_state=0).fit(px)
    cnt = np.bincount(km.labels_, minlength=k) / len(px)
    order = np.argsort(-cnt)
    cols = [{"hex": hexc(km.cluster_centers_[i]), "share": round(float(cnt[i]), 3)} for i in order]
    # acentos: los más saturados con al menos 1.5 %
    def sat(h):
        r, g, b = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        mx, mn = max(r, g, b), min(r, g, b)
        return 0 if mx == 0 else (mx - mn) / mx
    accents = sorted([c for c in cols if c["share"] > 0.015 and sat(c["hex"]) > 0.35], key=lambda c: -sat(c["hex"]))
    return cols, [c["hex"] for c in accents[:5]]

def detect_events(rows, fps, grays=None):
    t = np.array([r["t"] for r in rows])
    diff = np.array([r["diff"] for r in rows]); flow = np.array([r["flow"] for r in rows])
    sharp = np.array([r["sharp"] for r in rows]); div = np.array([r["div"] for r in rows])
    coh = np.array([r["coh"] for r in rows]); curl = np.array([r["curl"] for r in rows])
    dx = np.array([r["dx"] for r in rows]); dy = np.array([r["dy"] for r in rows])
    nd = diff / (np.percentile(diff, 97) + 1e-6); nf = flow / (np.percentile(flow, 97) + 1e-6)
    act = smooth(np.maximum(nd, nf), 3)
    base = np.percentile(act, 20)
    act = np.clip(act - base, 0, None); act /= (act.max() + 1e-6)
    # cortes secos: pico aislado de diferencia (1-2 frames) sin movimiento previo
    from scipy.signal import find_peaks
    pk, _ = find_peaks(diff, height=np.percentile(diff, 92), distance=max(3, int(fps * 0.2)))
    cuts = []
    for p in pk:
        width = int(np.sum(diff[max(0, p - 3): p + 4] > diff[p] * 0.5))
        sharp_ratio = sharp[max(0, p - 6): p + 6].min() / (np.median(sharp[max(0, p - 30): p + 30]) + 1e-6)
        kind = "corte" if width <= 2 else "transición"
        if kind == "transición":
            w = slice(max(0, p - 8), p + 8)
            if np.abs(div[w]).mean() > 0.35 * np.abs(flow[w]).mean() and np.abs(div[w]).mean() > 0.15:
                kind = "zoom-in" if div[w].mean() > 0 else "zoom-out"
            elif coh[w].mean() > 0.55 and flow[w].mean() > 0.3:
                ang = math.degrees(math.atan2(dy[w].mean(), dx[w].mean()))
                kind = "desliza-" + ("derecha" if -45 <= ang < 45 else "abajo" if 45 <= ang < 135 else "arriba" if -135 <= ang < -45 else "izquierda")
            elif sharp_ratio < 0.5:
                kind = "blur"
            elif abs(curl[w]).mean() > 0.2:
                kind = "giro"
            else:
                kind = "fundido/morph"
        cuts.append({"t": round(float(t[p]), 3), "tipo": kind, "intensidad": round(float(diff[p]), 2),
                     "blur_ratio": round(float(sharp_ratio), 2)})
    # eventos de movimiento: velocidad firmada en el modo dominante (dx, dy, zoom o giro), sin frames de corte
    cutf = set()
    for c in cuts:
        if c["tipo"] == "corte":
            f0 = int(round(c["t"] * fps)); cutf.update(range(f0 - 1, f0 + 2))
    modes = {"x": dx, "y": dy, "zoom": div, "giro": curl}
    ev = []
    from scipy.signal import find_peaks as _fp
    speed = smooth(np.where([i in cutf for i in range(len(flow))], 0, flow), 3)
    thr = max(0.15, np.percentile(speed, 60))
    pks, _ = _fp(speed, height=thr * 1.5, distance=int(fps * 0.25), prominence=thr)
    used = np.zeros(len(speed), bool)
    for p in pks:
        if used[p]: continue
        lo = p
        while lo > 0 and speed[lo - 1] > 0.04 * speed[p] and speed[lo - 1] <= speed[lo] * 1.25 and lo - 1 not in cutf: lo -= 1
        hi = p
        while hi < len(speed) - 1 and speed[hi + 1] > 0.03 * speed[p] and hi + 1 not in cutf and hi - p < 3 * fps: hi += 1
        lo = max(0, lo - 2); hi = min(len(speed) - 1, hi + 4)
        used[lo:hi + 1] = True
        win = slice(lo, hi + 1)
        mname = max(modes, key=lambda m: abs(modes[m][win].sum()) / (np.abs(modes[m][win]).sum() + 1e-6) * np.abs(modes[m][win]).sum())
        vsig = np.array([0 if (lo + i) in cutf else modes[mname][lo + i] for i in range(hi - lo + 1)])
        tr = None
        if grays is not None:
            hi2 = min(len(grays) - 1, hi + int(fps * 0.3))
            try:
                tr = tracker.track_event(grays, lo, hi2, fps)
            except Exception:
                tr = None
        if tr and tr["ajuste"] > 0.9 and tr["dur"] >= 0.15:
            ev.append({"t0": round(float(t[lo]) + tr["t0_frame"] / fps, 3), "modo": "posición-" + tr["eje"], "metodo": "rastreo",
                       **{k: v for k, v in tr.items() if k not in ("t0_frame", "eje")}})
            continue
        fit = fit_motion(vsig, fps)
        if fit and fit["ajuste"] > 0.6 and fit["dur"] >= 0.15:
            ev.append({"t0": round(float(t[lo]) + fit["t0_frame"] / fps, 3), "modo": mname, "metodo": "flujo (aprox.)",
                       **{k: v for k, v in fit.items() if k != "t0_frame"}, "velocidad_pico": round(float(speed[p]), 2)})
    return act, cuts, ev

def _old_events(act, t, fps, div, flow):
    on = act > 0.12; ev = []; i = 0; n = len(act)
    while i < n:
        if on[i]:
            j = i
            while j < n and (on[j] or (j + 2 < n and on[j + 1:j + 3].any())):
                j += 1
            if j - i >= 4:
                seg = act[i:j]
                fit = fit_easing(seg)
                ev.append({"t0": round(float(t[i]), 3), "t1": round(float(t[min(j, n - 1)]), 3),
                           "dur": round((j - i) / fps, 3), **(fit or {}),
                           "zoom": round(float(div[i:j].mean()), 3), "flujo": round(float(flow[i:j].mean()), 3)})
            i = j
        else:
            i += 1
    return act, cuts, ev

def signatures(rows, fps):
    """Detecta firmas de efectos por ventanas de 0.5 s."""
    t = np.array([r["t"] for r in rows]); out = []
    st = np.array([r["stripes"] for r in rows]); gr = np.array([r["grid"] for r in rows])
    sh = np.array([r["sharp"] for r in rows]); dv = np.array([r["div"] for r in rows]); cu = np.array([r["curl"] for r in rows])
    med_sh = np.median(sh)
    win = max(1, int(fps / 2))
    for s in range(0, len(rows), win):
        sl = slice(s, s + win); tags = []
        if np.median(sh[sl]) < 0.35 * med_sh: tags.append("desenfoque fuerte")
        if np.abs(dv[sl]).mean() > 0.6: tags.append("zoom radial")
        if tags:
            out.append({"t": round(float(t[s]), 2), "tags": tags})
    # fusionar ventanas consecutivas con mismas tags
    merged = []
    for o in out:
        if merged and set(merged[-1]["tags"]) == set(o["tags"]) and o["t"] - merged[-1]["t1"] <= 0.55:
            merged[-1]["t1"] = o["t"] + 0.5
        else:
            merged.append({"t0": o["t"], "t1": o["t"] + 0.5, "tags": o["tags"]})
    return merged

# ---------------------------------------------------------------- OCR
def ocr_pass(path, meta, ocr_fps=3, langs="spa+eng"):
    import pytesseract
    cap = cv2.VideoCapture(path); fps = meta["fps"]; step = max(1, int(round(fps / ocr_fps)))
    H = meta["height"]; frames = []; i = 0
    while True:
        ok, fr = cap.read()
        if not ok: break
        if i % step == 0:
            scale = 1080 / max(fr.shape[:2]) if max(fr.shape[:2]) > 1080 else 1.0
            img = cv2.resize(fr, None, fx=scale, fy=scale) if scale != 1 else fr
            g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            words = []
            for inv in (False, True):  # texto oscuro sobre claro y claro sobre oscuro
                src = 255 - g if inv else g
                d = pytesseract.image_to_data(src, lang=langs, config="--psm 11", output_type=pytesseract.Output.DICT)
                for k, w in enumerate(d["text"]):
                    w = w.strip(); conf = float(d["conf"][k])
                    if len(w) >= 2 and conf > 70 and re.search(r"[A-Za-zÁÉÍÓÚÑáéíóúñ0-9]", w):
                        x0, y0, ww, hh = d["left"][k], d["top"][k], d["width"][k], d["height"][k]
                        patch = g[y0:y0 + hh, x0:x0 + ww]
                        words.append({"w": w, "h": hh / g.shape[0], "x": (x0 + ww / 2) / g.shape[1], "y": (y0 + hh / 2) / g.shape[0],
                                      "claro": bool(inv), "conf": conf})
            # deduplicar por palabra+posición
            seen = {}
            for w in words:
                key = (w["w"].lower(), round(w["x"], 1), round(w["y"], 1))
                if key not in seen or seen[key]["conf"] < w["conf"]:
                    seen[key] = w
            frames.append({"t": round(i / fps, 3), "words": list(seen.values())})
        i += 1
    cap.release()
    return frames

def text_stats(frames, dur):
    if not frames: return {}
    cnt = {}
    for f in frames:
        for w in {x["w"].lower() for x in f["words"]}: cnt[w] = cnt.get(w, 0) + 1
    marca = {w for w, c in cnt.items() if c > 0.35 * len(frames)}
    for k, f in enumerate(frames):  # estable = aparece también en la muestra vecina
        near = set()
        for j in (k - 1, k + 1):
            if 0 <= j < len(frames): near |= {x["w"].lower() for x in frames[j]["words"]}
        f["words"] = [w for w in f["words"] if w["w"].lower() not in marca and w["w"].lower() in near]
    allw = [w for f in frames for w in f["words"]]
    if not allw: return {"palabras_detectadas": 0}
    hs = np.array([w["h"] for w in allw])
    # apariciones: primera vez que se ve cada palabra (por posición aproximada)
    first = {}
    for f in frames:
        for w in f["words"]:
            key = (w["w"].lower(), round(w["x"], 1))
            first.setdefault(key, f["t"])
    times = sorted(first.values())
    gaps = np.diff(times) if len(times) > 1 else np.array([])
    # tecleo: un texto en el mismo lugar que crece sin cambiar el inicio
    typing = []; counter = []
    for a, b in zip(frames, frames[1:]):
        for wa in a["words"]:
            for wb in b["words"]:
                if abs(wa["y"] - wb["y"]) < 0.03 and abs(wa["h"] - wb["h"]) < 0.02:
                    if len(wb["w"]) > len(wa["w"]) and wb["w"].lower().startswith(wa["w"].lower()):
                        typing.append(b["t"])
                    na, nb = re.sub(r"\D", "", wa["w"]), re.sub(r"\D", "", wb["w"])
                    if len(na) >= 2 and len(nb) >= 2 and na != nb and abs(wa["x"] - wb["x"]) < 0.15:
                        counter.append(b["t"])
    script, last = [], None
    for f in frames:
        line = " ".join(w["w"] for w in sorted(f["words"], key=lambda w: (round(w["y"], 1), w["x"])) if w["h"] > 0.02)
        if line and line != last:
            script.append({"t": f["t"], "texto": line}); last = line
    upper = np.mean([w["w"].isupper() for w in allw if w["w"].isalpha()] or [0])
    head = [max(w["h"] for w in f["words"]) for f in frames if f["words"]]
    return {"palabras_detectadas": len(first), "marca_de_agua_ignorada": sorted(marca)[:6],
            "titular_altura_mediana": round(float(np.median(head)), 3) if head else None,
            "altura_texto_mediana": round(float(np.median(hs)), 3), "altura_texto_max": round(float(np.percentile(hs, 95)), 3),
            "palabras_por_segundo": round(len(first) / max(1, dur), 2),
            "separacion_entre_palabras_s": round(float(np.median(gaps)), 2) if len(gaps) else None,
            "proporcion_mayusculas": round(float(upper), 2),
            "texto_claro_sobre_oscuro": round(float(np.mean([w["claro"] for w in allw])), 2),
            "tecleo_detectado_en": sorted(set(round(x, 1) for x in typing))[:20],
            "contador_detectado_en": sorted(set(round(x, 1) for x in counter))[:20],
            "guion": script[:80]}

# ---------------------------------------------------------------- audio
def audio_pass(path, dur):
    import librosa
    tmp = "/tmp/_kp_audio.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", path, "-ac", "1", "-ar", "22050", tmp], check=True)
    y, sr = librosa.load(tmp, sr=22050)
    tempo, beats = librosa.beat.beat_track(y=y, sr=sr)
    tempo = float(np.atleast_1d(tempo)[0]); bt = librosa.frames_to_time(beats, sr=sr)
    S = np.abs(librosa.stft(y, hop_length=512)); f = librosa.fft_frequencies(sr=sr)
    tt = librosa.times_like(S, sr=sr, hop_length=512)
    def band_onsets(lo, hi, delta):
        env = librosa.onset.onset_strength(S=librosa.amplitude_to_db(S[(f >= lo) & (f < hi)]), sr=sr)
        return librosa.onset.onset_detect(onset_envelope=env, sr=sr, units="time", delta=delta)
    sub = band_onsets(20, 120, 0.3); hfx = band_onsets(3000, 11000, 0.2)
    on = librosa.onset.onset_detect(y=y, sr=sr, units="time", delta=0.25)
    rms = librosa.feature.rms(y=y, hop_length=512)[0]; db = librosa.amplitude_to_db(rms, ref=rms.max())
    gaps = []; st = None
    for x, d in zip(tt, db):
        if d < -35 and st is None: st = x
        elif d >= -35 and st is not None:
            if x - st > 0.08: gaps.append([round(float(st), 2), round(float(x), 2)])
            st = None
    lowe = S[f < 120].mean(0); low_db = librosa.amplitude_to_db(lowe, ref=lowe.max() + 1e-9)
    # ¿intro filtrada? (sin graves al inicio y luego aparecen)
    first_bass = next((float(x) for x, d in zip(tt, low_db) if d > -20), None)
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    I = re.findall(r"I:\s+(-?[\d.]+) LUFS", r); P = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", r)
    cent = float(librosa.feature.spectral_centroid(y=y, sr=sr).mean())
    return {"bpm": round(tempo, 1), "beats": [round(float(x), 3) for x in bt],
            "beat_s": round(60 / tempo, 3) if tempo else None,
            "golpes_subgrave": [round(float(x), 2) for x in sub],
            "transientes_agudos(clicks/tecleo/hats)": len(hfx), "transientes_agudos_t": [round(float(x), 2) for x in hfx][:200],
            "onsets": [round(float(x), 3) for x in on],
            "silencios": gaps, "graves_entran_en_s": round(first_bass, 2) if first_bass is not None else None,
            "lufs": float(I[-1]) if I else None, "pico_dbfs": float(P[-1]) if P else None,
            "centroide_hz": round(cent)}

def sync_score(events_t, ref_t, tol=0.067):
    if not len(events_t) or not len(ref_t): return None
    ref = np.array(ref_t)
    hits = [np.min(np.abs(ref - e)) <= tol for e in events_t]
    return round(float(np.mean(hits)), 2)

# ---------------------------------------------------------------- salida
def contact_sheet(path, out, meta, fps_sheet=2):
    w = 256 if meta["width"] >= meta["height"] else 160
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", path, "-vf",
                    f"fps={fps_sheet},scale={w}:-1,drawtext=text='%{{pts\\:flt}}':x=3:y=3:fontsize=12:fontcolor=yellow:box=1:boxcolor=black,tile=8x{math.ceil(meta['duration'] * fps_sheet / 8)}",
                    "-frames:v", "1", str(out)], check=True)

def transition_strips(path, cuts, outdir, meta, maxn=40):
    d = Path(outdir) / "transiciones"; d.mkdir(exist_ok=True)
    w = 240 if meta["width"] >= meta["height"] else 150
    for c in cuts[:maxn]:
        t0 = max(0, c["t"] - 0.4)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t0:.3f}", "-i", path, "-t", "0.8", "-vf",
                        f"fps=10,scale={w}:-1,tile=8x1", "-frames:v", "1", str(d / f"{c['t']:07.2f}_{c['tipo']}.jpg")])

def timeline_png(rows, act, cuts, ev, au, sig, out):
    import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
    t = [r["t"] for r in rows]
    fig, ax = plt.subplots(4, 1, figsize=(16, 9), sharex=True)
    ax[0].plot(t, act, lw=.8, c="k"); ax[0].set_ylabel("actividad")
    for e in ev: ax[0].axvspan(e["t0"], e["t0"] + e["dur"], color="C1", alpha=.15)
    for c in cuts: ax[0].axvline(c["t"], color="r" if c["tipo"] == "corte" else "C0", lw=.8)
    sh = np.array([r["sharp"] for r in rows]); ax[1].plot(t, sh / sh.max(), c="C2", lw=.8); ax[1].set_ylabel("nitidez")
    ax[2].plot(t, [r["div"] for r in rows], lw=.8, label="zoom"); ax[2].plot(t, [r["curl"] for r in rows], lw=.8, label="giro")
    ax[2].plot(t, np.array([r["stripes"] for r in rows]) / 20, lw=.8, label="franjas/20"); ax[2].legend(loc="upper right", fontsize=7)
    if au:
        for b in au["beats"]: ax[3].axvline(b, color="0.8", lw=.6)
        for s in au["golpes_subgrave"]: ax[3].axvline(s, color="purple", lw=1.2)
        ax[3].plot(au["transientes_agudos_t"], [0.5] * len(au["transientes_agudos_t"]), "|", c="C3")
        for c in cuts: ax[3].axvline(c["t"], color="r", lw=.6, ls="--")
        ax[3].set_ylabel("beats / sub / clicks")
    ax[3].set_xlabel("segundos"); plt.tight_layout(); plt.savefig(out, dpi=90); plt.close()

def summarize(meta, cuts, ev, sig, pal, acc, tx, au, rows):
    dur = meta["duration"]
    eas = {}
    for e in ev:
        if e.get("easing"): eas[e["easing"]] = eas.get(e["easing"], 0) + 1
    big = [e for e in ev if e["dur"] <= 2.0]
    tipos = {}
    for c in cuts: tipos[c["tipo"]] = tipos.get(c["tipo"], 0) + 1
    luma = np.mean([r["luma"] for r in rows]); sat = np.mean([r["sat"] for r in rows])
    tags = {}
    for s in sig:
        for tg in s["tags"]: tags[tg] = round(tags.get(tg, 0) + (s["t1"] - s["t0"]), 1)
    vis_ev = [c["t"] for c in cuts] + [e["t0"] for e in ev]
    q = []
    if max(meta["width"], meta["height"]) < 1080: q.append("resolución baja (< 1080p): probable repost; los detalles finos (blur, grano, degradados) se pierden")
    if meta["fps"] < 29: q.append("menos de 30 fps: las curvas de movimiento serán menos precisas")
    if meta["bitrate_kbps"] and meta["bitrate_kbps"] < 1500: q.append("bitrate bajo: compresión fuerte")
    return {
        "calidad_fuente": {"ok": not q, "avisos": q},
        "estilo": {"fondo": "claro" if luma > 140 else "oscuro" if luma < 70 else "mixto", "luma_media": round(float(luma)),
                   "saturacion_media": round(float(sat)), "paleta": pal, "acentos": acc},
        "ritmo": {"cambios_visuales": len(cuts), "segundos_por_cambio": round(dur / max(1, len(cuts)), 2),
                  "tipos_de_transicion": tipos, "eventos_de_movimiento": len(ev),
                  "duracion_mediana_animacion_s": round(float(np.median([e["dur"] for e in big])), 2) if big else None,
                  "easings": dict(sorted(eas.items(), key=lambda x: -x[1])),
                  "ajuste_medio": round(float(np.mean([e.get("ajuste", 0) for e in ev])), 2) if ev else None,
                  "metodos": {m: sum(1 for e in ev if e.get("metodo") == m) for m in ("rastreo", "flujo (aprox.)")},
                  "rebotes(resorte/outBack)": sum(1 for e in ev if e.get("easing") in ("outBack", "spring"))},
        "efectos_detectados_s": tags,
        "texto": {k: v for k, v in (tx or {}).items() if k != "guion"},
        "audio": None if not au else {k: au[k] for k in ("bpm", "beat_s", "lufs", "pico_dbfs", "graves_entran_en_s", "centroide_hz")} | {
            "golpes_subgrave": len(au["golpes_subgrave"]), "silencios": len(au["silencios"]),
            "transientes_agudos": au["transientes_agudos(clicks/tecleo/hats)"],
            "sincronia_imagen_beat": sync_score(vis_ev, au["beats"]),
            "sincronia_al_azar": round(min(1, 2 * 0.067 / (au["beat_s"] or 1)), 2),
            "sincronia_imagen_sonido": sync_score(vis_ev, au["onsets"] + au["golpes_subgrave"])},
    }

def write_md(out, vid, meta, S, cuts, ev, sig, tx):
    L = [f"# Análisis: {vid}", "", f"- Fuente: {meta.get('source') or meta['file']}",
         f"- {meta['width']}×{meta['height']} · {meta['fps']} fps · {meta['duration']:.1f} s · {meta['bitrate_kbps']} kbps"]
    if S["calidad_fuente"]["avisos"]:
        L += ["", "**Avisos de calidad:** " + "; ".join(S["calidad_fuente"]["avisos"])]
    e = S["estilo"]; r = S["ritmo"]
    L += ["", "## Estilo", f"- Fondo {e['fondo']} (luma {e['luma_media']}), saturación {e['saturacion_media']}",
          f"- Paleta: " + ", ".join(f"{c['hex']} ({c['share']*100:.0f}%)" for c in e["paleta"]),
          f"- Acentos: {', '.join(e['acentos']) or '—'}",
          "", "## Ritmo y movimiento",
          f"- {r['cambios_visuales']} cambios visuales → uno cada {r['segundos_por_cambio']} s",
          f"- Transiciones: {r['tipos_de_transicion']}",
          f"- Animaciones: mediana {r['duracion_mediana_animacion_s']} s · ajuste medio {r['ajuste_medio']} · método {r['metodos']}",
          f"- Easings medidos: {r['easings']} · rebotes: {r['rebotes(resorte/outBack)']}",
          "", "## Efectos (segundos en pantalla)", f"- {S['efectos_detectados_s'] or '—'}"]
    if S["texto"]:
        t = S["texto"]
        L += ["", "## Texto (OCR)", f"- {t.get('palabras_detectadas')} palabras · {t.get('palabras_por_segundo')} por segundo · separación mediana {t.get('separacion_entre_palabras_s')} s",
              f"- Titular (texto más grande en pantalla): mediana {t.get('titular_altura_mediana')} del alto · texto general {t.get('altura_texto_mediana')} · máx {t.get('altura_texto_max')}",
              f"- Mayúsculas {t.get('proporcion_mayusculas')} · texto claro sobre oscuro {t.get('texto_claro_sobre_oscuro')}",
              f"- Tecleo en: {t.get('tecleo_detectado_en') or '—'} · contador en: {t.get('contador_detectado_en') or '—'}"]
    if S["audio"]:
        a = S["audio"]
        L += ["", "## Audio", f"- {a['bpm']} BPM (beat {a['beat_s']} s) · {a['lufs']} LUFS · pico {a['pico_dbfs']} dBFS · centroide {a['centroide_hz']} Hz",
              f"- Subgraves: {a['golpes_subgrave']} · silencios: {a['silencios']} · transientes agudos: {a['transientes_agudos']} · graves entran en {a['graves_entran_en_s']} s",
              f"- Sincronía imagen↔beat: {a['sincronia_imagen_beat']} (al azar sería {a['sincronia_al_azar']}) · imagen↔sonido: {a['sincronia_imagen_sonido']} (proporción de cambios a ±2 frames)"]
    L += ["", "## Línea de tiempo de cambios", ""] + [f"- {c['t']:6.2f} s · {c['tipo']}" for c in cuts[:60]]
    if tx and tx.get("guion"):
        L += ["", "## Guion leído en pantalla", ""] + [f"- {g['t']:6.2f} s · {g['texto']}" for g in tx["guion"][:60]]
    Path(out).write_text("\n".join(L))

def register(vid, meta, S, args, outdir):
    LIB.mkdir(parents=True, exist_ok=True)
    lp = LIB / "library.json"
    lib = json.loads(lp.read_text()) if lp.exists() else {"videos": []}
    lib["videos"] = [v for v in lib["videos"] if v["id"] != vid]
    lib["videos"].append({"id": vid, "fecha": datetime.date.today().isoformat(), "fuente": args.source or meta["file"],
                          "estilo_hint": args.style_hint, "meta": {k: meta[k] for k in ("width", "height", "fps", "duration")},
                          "resumen": S, "carpeta": str(outdir)})
    lp.write_text(json.dumps(lib, ensure_ascii=False, indent=1))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video"); ap.add_argument("--out"); ap.add_argument("--source"); ap.add_argument("--style-hint")
    ap.add_argument("--ocr-fps", type=float, default=3); ap.add_argument("--no-ocr", action="store_true")
    ap.add_argument("--no-register", action="store_true")
    a = ap.parse_args()
    p = str(Path(a.video).resolve())
    vid = Path(p).stem[:40] + "_" + hashlib.md5(open(p, "rb").read(2_000_000)).hexdigest()[:6]
    out = Path(a.out or f"analisis/{vid}"); out.mkdir(parents=True, exist_ok=True)
    meta = probe(p); meta["file"] = Path(p).name; meta["source"] = a.source
    print(f"[1/5] visual ({meta['width']}x{meta['height']} {meta['fps']} fps {meta['duration']:.1f}s)…", flush=True)
    rows, thumbs, grays = visual_pass(p, meta)
    act, cuts, ev = detect_events(rows, meta["fps"], grays); sig = signatures(rows, meta["fps"])
    pal, acc = palette(thumbs)
    tx = {}
    if not a.no_ocr:
        print("[2/5] OCR…", flush=True)
        try: tx = text_stats(ocr_pass(p, meta, a.ocr_fps), meta["duration"])
        except Exception as e: print("   OCR falló:", e)
    au = None
    if meta["has_audio"]:
        print("[3/5] audio…", flush=True)
        try: au = audio_pass(p, meta["duration"])
        except Exception as e: print("   audio falló:", e)
    print("[4/5] gráficas…", flush=True)
    contact_sheet(p, out / "hoja.jpg", meta); transition_strips(p, cuts, out, meta); timeline_png(rows, act, cuts, ev, au, sig, out / "timeline.png")
    S = summarize(meta, cuts, ev, sig, pal, acc, tx, au, rows)
    full = {"id": vid, "meta": meta, "resumen": S, "cortes": cuts, "eventos": ev, "firmas": sig, "texto": tx, "audio": au}
    (out / "report.json").write_text(json.dumps(full, ensure_ascii=False, indent=1))
    write_md(out / "report.md", vid, meta, S, cuts, ev, sig, tx)
    if not a.no_register: register(vid, meta, S, a, out)
    print(f"[5/5] listo → {out}/report.md")

if __name__ == "__main__":
    main()
