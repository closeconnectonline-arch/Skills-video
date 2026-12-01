#!/usr/bin/env python3
"""Descarga videos de referencia (TikTok, Instagram, YouTube, X, Vimeo…) desde una lista de links.

Se corre EN TU COMPUTADORA (no en Claude). Requisitos: Python 3.10+, ffmpeg y yt-dlp:
    pip install -U yt-dlp
Uso:
    python3 descargar_referencias.py links.txt                 # descarga a ./referencias/
    python3 descargar_referencias.py links.txt --cookies chrome  # si Instagram pide iniciar sesión
links.txt: un link por línea. Opcional: agrega el estilo después de un espacio, p. ej.
    https://www.tiktok.com/@estudio/video/123  aurora
Las líneas que empiezan con # se ignoran.
Genera referencias/manifest.json con autor, resolución, fps y avisos de calidad para el analizador.
"""
import argparse, json, re, sys, shutil, datetime
from pathlib import Path

LOG = Path("descarga_log.txt")
def log(msg):
    print(msg)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(msg + "\n")

try:
    import yt_dlp
except ImportError:
    sys.exit("Falta yt-dlp. Instálalo con:  pip install -U yt-dlp")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("links"); ap.add_argument("--out", default="referencias")
    ap.add_argument("--cookies", help="navegador del que tomar la sesión (chrome, firefox, safari, edge)")
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(exist_ok=True)
    mf = out / "manifest.json"
    manifest = json.loads(mf.read_text()) if mf.exists() else []
    done = {m["url"] for m in manifest}
    lines = [l.strip() for l in Path(a.links).read_text(encoding="utf-8").splitlines() if l.strip() and not l.startswith("#")]
    opts = {
        "format": "bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b",       # la mejor calidad disponible
        "merge_output_format": "mp4",
        "outtmpl": str(out / "%(extractor_key)s_%(uploader_id,uploader)s_%(id)s.%(ext)s"),
        "restrictfilenames": True, "windowsfilenames": True,  # nombres de archivo seguros
        "noplaylist": True, "quiet": True, "noprogress": True, "no_warnings": True, "retries": 3,
    }
    if not shutil.which("ffmpeg"):
        opts["format"] = "b[ext=mp4]/b"   # sin ffmpeg no se pueden unir video+audio: usa el archivo único
        log("Aviso: no hay ffmpeg; se descargará el mejor archivo único disponible.")
    log(f"=== {datetime.datetime.now():%Y-%m-%d %H:%M} · yt-dlp {yt_dlp.version.__version__} · {len(lines)} links ===")
    ok = fail = 0
    for line in lines:
        parts = line.split()
        url, style = parts[0], (parts[1] if len(parts) > 1 else None)
        if url in done:
            log("ya descargado: " + url); continue
        intentos = [None] + ([a.cookies] if a.cookies else ["firefox", "edge", "chrome"])
        if "instagram" not in url: intentos = [None] + ([a.cookies] if a.cookies else [])
        info = None; errores = []
        for ck in intentos:
            o = dict(opts)
            if ck: o["cookiesfrombrowser"] = (ck,)
            try:
                with yt_dlp.YoutubeDL(o) as y:
                    info = y.extract_info(url, download=True)
                    fn = Path(y.prepare_filename(info)).with_suffix(".mp4")
                break
            except Exception as e:
                errores.append(f"{ck or 'sin sesión'}: {str(e)[:300]}")
        if info is None:
            fail += 1
            log(f"✗ {url}")
            for er in errores: log("   " + er)
            continue
        try:
            if True:
                w, h, fps = info.get("width"), info.get("height"), info.get("fps")
                avisos = []
                if w and h and max(w, h) < 1080: avisos.append("menos de 1080p")
                if fps and fps < 29: avisos.append("menos de 30 fps")
                if re.search(r"repost|compilation|edit", (info.get("title") or "").lower()): avisos.append("posible repost")
                manifest.append({"url": url, "archivo": fn.name, "plataforma": info.get("extractor_key"),
                                 "autor": info.get("uploader") or info.get("uploader_id"), "titulo": info.get("title"),
                                 "resolucion": f"{w}x{h}", "fps": fps, "duracion": info.get("duration"),
                                 "estilo": style, "avisos": avisos})
                ok += 1
                log(f"✓ {fn.name}  {w}x{h} {fps}fps  {'⚠ ' + ', '.join(avisos) if avisos else ''}")
        except Exception as e:
            log(f"✓ descargado pero sin metadatos: {url} ({e})")
        mf.write_text(json.dumps(manifest, ensure_ascii=False, indent=1))
    log(f"\nListo: {ok} descargados, {fail} con error. Carpeta: {out.resolve()}")
    if fail:
        log("Arrastra el archivo descarga_log.txt al chat con Claude para revisar los errores.")


if __name__ == "__main__":
    main()
