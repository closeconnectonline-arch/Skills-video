#!/usr/bin/env python3
"""Genera una voz en off con ElevenLabs.

La clave se lee de la variable de entorno ELEVENLABS_API_KEY (nunca se guarda en el repo).

Uso:
  python generar_voz.py --texto "Hola" --voz VOICE_ID --out salidas/voz_v1.mp3
  python generar_voz.py --guion guiones/mes-01/m01-v01.md --voz VOICE_ID --out salidas/m01-v01_voz_v1.mp3
Opciones: --modelo eleven_multilingual_v2  --estabilidad 0.5  --similitud 0.75  --estilo 0.0
"""
import argparse, json, os, re, sys, urllib.request, urllib.error
from pathlib import Path


def texto_de_guion(ruta: str) -> str:
    md = Path(ruta).read_text(encoding="utf-8")
    m = re.search(r"##\s*Texto completo para la voz\s*\n(.*?)(?=\n##\s|\Z)", md, re.S)
    if not m:
        sys.exit("El guion no tiene la sección '## Texto completo para la voz'.")
    lineas = [l for l in m.group(1).strip().splitlines() if l.strip() and not l.strip().startswith("(")]
    return "\n".join(lineas).strip()


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--texto"); g.add_argument("--guion")
    ap.add_argument("--voz", required=True, help="Voice ID de ElevenLabs")
    ap.add_argument("--out", required=True)
    ap.add_argument("--modelo", default="eleven_multilingual_v2")
    ap.add_argument("--estabilidad", type=float, default=0.5)
    ap.add_argument("--similitud", type=float, default=0.75)
    ap.add_argument("--estilo", type=float, default=0.0)
    a = ap.parse_args()

    clave = os.environ.get("ELEVENLABS_API_KEY")
    if not clave:
        sys.exit("Falta la variable de entorno ELEVENLABS_API_KEY.")
    texto = a.texto or texto_de_guion(a.guion)
    if not texto:
        sys.exit("No hay texto para generar.")

    out = Path(a.out)
    if out.exists():
        sys.exit(f"{out} ya existe: usa otra versión (_v2, _v3…) en lugar de sobrescribir.")
    out.parent.mkdir(parents=True, exist_ok=True)

    body = json.dumps({"text": texto, "model_id": a.modelo,
                       "voice_settings": {"stability": a.estabilidad, "similarity_boost": a.similitud, "style": a.estilo}}).encode()
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{a.voz}?output_format=mp3_44100_128",
        data=body, method="POST",
        headers={"xi-api-key": clave, "Content-Type": "application/json", "Accept": "audio/mpeg"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            out.write_bytes(r.read())
    except urllib.error.HTTPError as e:
        sys.exit(f"ElevenLabs respondió {e.code}: {e.read().decode(errors='ignore')[:400]}")
    print(f"[ok] {out}  ({len(texto)} caracteres ≈ {len(texto)} créditos)")


if __name__ == "__main__":
    main()
