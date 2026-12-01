"""Medición de easing por rastreo de posición (robusto a saltos grandes de outExpo/outBack)."""
import cv2, numpy as np

EASE = {
    "linear": lambda u: u, "inCubic": lambda u: u ** 3, "outQuad": lambda u: 1 - (1 - u) ** 2,
    "outCubic": lambda u: 1 - (1 - u) ** 3, "outQuint": lambda u: 1 - (1 - u) ** 5,
    "outExpo": lambda u: np.where(u >= 1, 1, 1 - 2 ** (-10 * u)),
    "inExpo": lambda u: np.where(u <= 0, 0, 2 ** (10 * u - 10)),
    "inOutCubic": lambda u: np.where(u < .5, 4 * u ** 3, 1 - (-2 * u + 2) ** 3 / 2),
    "inOutExpo": lambda u: np.where(u <= 0, 0, np.where(u >= 1, 1, np.where(u < .5, 2 ** (20 * u - 10) / 2, (2 - 2 ** (-20 * u + 10)) / 2))),
    "outBack": lambda u: 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2,
    "spring": lambda u: 1 - np.exp(-6 * u) * np.cos(11 * u),
}

def fit_progress(p, fps):
    """p: progreso medido 0..1 por frame (puede pasar de 1 si hay rebote). Devuelve easing, duración, inicio."""
    p = np.asarray(p, float); n = len(p); k = np.arange(n, dtype=float); best = None
    var = ((p - p.mean()) ** 2).sum() + 1e-9
    for name, f in EASE.items():
        for D in range(2, int(2.5 * fps)):
            for t0 in range(-2, n - 1):
                if t0 + D > n + 4: break
                pred = f(np.clip((k - t0) / D, 0, 1))
                err = ((pred - p) ** 2).sum() / var
                if best is None or err < best[0]:
                    best = (err, name, D, t0)
    err, name, D, t0 = best
    ranking = []
    return {"easing": name, "dur": round(D / fps, 3), "t0_frame": t0, "ajuste": round(1 - float(err), 3)}

def track_event(frames, lo, hi, fps, min_area=0.002):
    """frames: lista de grises (resolución de trabajo). Rastrea el objeto que cambió entre lo y hi.
    Devuelve dict con eje dominante, desplazamiento y ajuste, o None."""
    a = frames[lo]
    stack = np.stack(frames[lo:hi + 1]).astype(np.int16)
    bgm = np.median(stack, axis=0)                      # fondo: lo que más tiempo permanece en cada píxel
    fg = (np.abs(a.astype(np.int16) - bgm) > 22).astype(np.uint8)
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(fg)
    H, W = a.shape
    best = None
    for i in range(1, n):
        x, y, w, h, ar = st[i]
        if ar < min_area * H * W or w < 6 or h < 6: continue
        # debe moverse: el objeto ya no está ahí en el último frame
        gone = np.abs(frames[hi][y:y + h, x:x + w].astype(np.int16) - a[y:y + h, x:x + w]).mean()
        if gone < 10: continue
        score = ar * (1 + gone)
        if best is None or score > best[0]: best = (score, (x, y, w, h))
    if not best: return None
    x, y, w, h = best[1]
    tpl = a[y:y + h, x:x + w]
    pos = []
    for k in range(lo, hi + 1):
        r = cv2.matchTemplate(frames[k], tpl, cv2.TM_CCOEFF_NORMED)
        _, mv, _, ml = cv2.minMaxLoc(r)
        pos.append((ml[0], ml[1], mv))
    P = np.array(pos, float)
    if np.median(P[:, 2]) < 0.45: return None   # el objeto cambia de forma (escala/blur): no es traslación pura
    dxy = P[-1, :2] - P[0, :2]
    if np.hypot(*dxy) < 4: return None
    ax = 0 if abs(dxy[0]) >= abs(dxy[1]) else 1
    prog = (P[:, ax] - P[0, ax]) / (dxy[ax])
    fit = fit_progress(prog, fps)
    fit.update({"eje": "x" if ax == 0 else "y", "desplazamiento_rel": round(float(np.hypot(*dxy) / max(W, H)), 3),
                "confianza_match": round(float(np.median(P[:, 2])), 2)})
    return fit
