#!/usr/bin/env python3
"""Render de un storyboard kinetic-promo a MP4 (video + sound design).

Uso:
  python3 render.py story.json --out salidas/marca_promo_v1.mp4            # render completo
  python3 render.py story.json --out salidas/preview_v1.mp4 --preview 10   # primeros 10 s
  python3 render.py story.json --sheet salidas/hoja.jpg                    # contact sheet (QA visual)
  python3 render.py story.json --stills 1.2,3.5 --sheet-dir salidas/stills # frames sueltos
Opciones: --fps 30 --workers 4 --music pista.mp3 --no-audio --music-style auto|bright|dark|none
"""
import argparse, base64, json, math, mimetypes, os, shutil, subprocess, sys, tempfile, concurrent.futures as cf
from pathlib import Path

HERE = Path(__file__).resolve().parent
ENGINE = HERE.parent / "engine" / "engine.js"


def data_uri(path: Path) -> str:
    mt = mimetypes.guess_type(str(path))[0] or ("font/otf" if str(path).lower().endswith((".otf", ".ttf", ".woff2")) else "image/png")
    return f"data:{mt};base64," + base64.b64encode(path.read_bytes()).decode()


def embed_assets(story: dict, base: Path) -> dict:
    b = story.setdefault("brand", {})
    def res(p):
        if not p or str(p).startswith("data:"):
            return p
        q = (base / p) if not os.path.isabs(p) else Path(p)
        if not q.exists():
            print(f"[aviso] no existe el asset {q}", file=sys.stderr)
            return None
        return data_uri(q)
    if b.get("fontFile"):
        b["fontFile"] = res(b["fontFile"])
    for k in ("logo", "product"):
        if b.get(k):
            b[k] = res(b[k])
    for k in ("images", "icons"):
        if b.get(k):
            b[k] = [x for x in (res(p) for p in b[k]) if x]
    return story


def html_for(story: dict) -> str:
    fonts = ""
    ff = story.get("brand", {}).get("fontFile")
    if ff:
        fonts = f"@font-face{{font-family:'{story['brand']['font']}';src:url('{ff}');}}"
    return f"""<!doctype html><html><head><meta charset=utf-8><style>{fonts}html,body{{margin:0;background:#000}}</style></head>
<body><canvas id=c></canvas><script>{ENGINE.read_text()}</script></body></html>"""


def snap_to_music(story: dict, music: str):
    """Ajusta bpm del storyboard al de la pista (para escenas definidas en 'beats')."""
    try:
        import librosa
        y, sr = librosa.load(music, sr=22050, mono=True, duration=90)
        tempo, beats = librosa.beat.beat_track(y=y, sr=sr)
        bt = librosa.frames_to_time(beats, sr=sr)
        bpm = float(tempo if not hasattr(tempo, "__len__") else tempo[0])
        story["bpm"] = story.get("bpm") or bpm
        story.setdefault("music", {})["offset"] = float(bt[0]) if len(bt) else 0.0
        print(f"[música] bpm={bpm:.1f} primer beat={story['music']['offset']:.2f}s")
    except Exception as e:
        print("[música] sin análisis de beats:", e)


def launch(pw):
    chrome = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chromium-browser")
    args = ["--disable-web-security", "--allow-file-access-from-files", "--force-color-profile=srgb"]
    if chrome:
        return pw.chromium.launch(executable_path=chrome, args=args)
    return pw.chromium.launch(args=args)


def worker(story_html_path, story, times, outdir, wid):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        br = launch(pw)
        pg = br.new_page(viewport={"width": 400, "height": 400})
        pg.goto(Path(story_html_path).as_uri())
        pg.evaluate("s => K.init(s)", story)
        for idx, t in times:
            d = pg.evaluate(f"K.frame({t:.5f})")
            (outdir / f"f{idx:06d}.jpg").write_bytes(base64.b64decode(d.split(",", 1)[1]))
        br.close()
    return len(times)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("story")
    ap.add_argument("--out", default=None)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--workers", type=int, default=max(1, min(6, (os.cpu_count() or 2))))
    ap.add_argument("--preview", type=float, default=0)
    ap.add_argument("--sheet", default=None, help="genera hoja de contacto JPG (4 fps) en vez de video")
    ap.add_argument("--sheet-fps", type=float, default=4)
    ap.add_argument("--stills", default=None)
    ap.add_argument("--sheet-dir", default=None)
    ap.add_argument("--music", default=None)
    ap.add_argument("--music-style", default="auto")
    ap.add_argument("--no-audio", action="store_true")
    a = ap.parse_args()

    sp = Path(a.story).resolve()
    story = json.loads(sp.read_text())
    music = a.music or story.get("music", {}).get("file")
    if music and not os.path.isabs(music):
        music = str((sp.parent / music).resolve())
    if music:
        snap_to_music(story, music)
    story = embed_assets(story, sp.parent)

    tmp = Path(tempfile.mkdtemp(prefix="kp_"))
    hp = tmp / "index.html"
    hp.write_text(html_for(story))

    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        br = launch(pw)
        pg = br.new_page()
        pg.goto(hp.as_uri())
        info = pg.evaluate("s => K.init(s)", story)
        scenes = pg.evaluate("K.scenes()")
        br.close()
    dur = info["duration"]
    print(f"[timeline] duración {dur:.2f}s, {len(scenes)} escenas, {len(info['cues'])} cues de sonido")
    for s in scenes:
        print(f"   {s['start']:6.2f}-{s['end']:6.2f}  {s['type']}")

    fdir = tmp / "frames"; fdir.mkdir()
    if a.sheet or a.stills:
        if a.stills:
            times = [float(x) for x in a.stills.split(",")]
        else:
            n = int(dur * a.sheet_fps)
            times = [i / a.sheet_fps for i in range(n)]
        jobs = list(enumerate(times))
        chunks = [jobs[i::a.workers] for i in range(a.workers)]
        with cf.ProcessPoolExecutor(a.workers) as ex:
            list(ex.map(worker, [str(hp)] * len(chunks), [story] * len(chunks), chunks, [fdir] * len(chunks), range(len(chunks))))
        if a.stills:
            od = Path(a.sheet_dir or ".")
            od.mkdir(parents=True, exist_ok=True)
            for i, t in jobs:
                shutil.copy(fdir / f"f{i:06d}.jpg", od / f"still_{t:06.2f}.jpg")
            print("[stills] ->", od)
        else:
            cols = 6
            rows = math.ceil(len(times) / cols)
            w = 256 if story.get("width", 1080) >= story.get("height", 1920) else 180
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", "1", "-i", str(fdir / "f%06d.jpg"), "-vf",
                            f"scale={w}:-1,drawtext=text='%{{n}}':x=3:y=3:fontsize=12:fontcolor=yellow:box=1:boxcolor=black,tile={cols}x{rows}",
                            "-frames:v", "1", a.sheet], check=True)
            print(f"[sheet] {a.sheet}  (número = índice; tiempo = índice/{a.sheet_fps})")
        shutil.rmtree(tmp, ignore_errors=True)
        return

    if a.preview:
        dur = min(dur, a.preview)
    n = int(round(dur * a.fps))
    jobs = [(i, i / a.fps) for i in range(n)]
    chunks = [jobs[i::a.workers] for i in range(a.workers)]
    print(f"[render] {n} frames con {a.workers} workers…")
    with cf.ProcessPoolExecutor(a.workers) as ex:
        list(ex.map(worker, [str(hp)] * len(chunks), [story] * len(chunks), chunks, [fdir] * len(chunks), range(len(chunks))))

    out = Path(a.out or "salidas/promo_v1.mp4")
    out.parent.mkdir(parents=True, exist_ok=True)
    silent = tmp / "video.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(a.fps), "-i", str(fdir / "f%06d.jpg"),
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-r", str(a.fps), str(silent)], check=True)
    if a.no_audio:
        shutil.move(silent, out)
    else:
        sys.path.insert(0, str(HERE))
        import sfx
        wav = tmp / "mix.wav"
        style = a.music_style
        if style == "auto":
            style = "dark" if story.get("style") == "midnight" else "bright"
        sfx.build_mix(info["cues"], dur, str(wav), music=music, music_offset=story.get("music", {}).get("offset", 0.0),
                      style=None if style == "none" else style, bpm=story.get("bpm"),
                      hits=[c["t"] for c in info["cues"] if c["type"] == "sub"])
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(silent), "-i", str(wav), "-c:v", "copy", "-c:a", "aac",
                        "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", str(out)], check=True)
    shutil.rmtree(tmp, ignore_errors=True)
    print("[ok]", out)


if __name__ == "__main__":
    main()
