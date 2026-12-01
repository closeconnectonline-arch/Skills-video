#!/usr/bin/env python3
"""Consolida la biblioteca de referencias analizadas en un perfil aprendido por estilo.

Lee biblioteca/library.json (lo escribe analyze.py) y genera:
  biblioteca/perfil.json  -> valores que kinetic-promo usa como default (ritmo, easings, tipografía, audio)
  biblioteca/perfil.md    -> resumen legible + nivel de confianza por estilo
La confianza crece con cada video del mismo estilo: n / (n + 3)  (1 video = 25 %, 3 = 50 %, 9 = 75 %).
Uso: python3 learn.py
"""
import json, statistics as st
from pathlib import Path
from collections import Counter

LIB = Path(__file__).resolve().parent.parent / "biblioteca"


def med(xs):
    xs = [x for x in xs if isinstance(x, (int, float))]
    return round(st.median(xs), 3) if xs else None


def main():
    lib = json.loads((LIB / "library.json").read_text())
    by = {}
    for v in lib["videos"]:
        by.setdefault(v.get("estilo_hint") or "sin_estilo", []).append(v)
    perfil = {}
    md = ["# Perfil aprendido de kinetic-promo", "",
          f"Videos analizados: {len(lib['videos'])}. Confianza por estilo = n/(n+3).", ""]
    for style, vids in sorted(by.items()):
        R = [v["resumen"] for v in vids]
        eas = Counter(); trans = Counter()
        for r in R:
            eas.update(r["ritmo"]["easings"]); trans.update(r["ritmo"]["tipos_de_transicion"])
        tot_e = sum(eas.values()) or 1; tot_t = sum(trans.values()) or 1
        A = [r["audio"] for r in R if r.get("audio")]
        T = [r["texto"] for r in R if r.get("texto")]
        dur = [v["meta"]["duration"] for v in vids]
        lowq = sum(1 for r in R if not r["calidad_fuente"]["ok"])
        p = {
            "videos": len(vids), "confianza": round(len(vids) / (len(vids) + 3), 2),
            "fuentes_baja_calidad": lowq,
            "ritmo": {
                "segundos_por_cambio": med([r["ritmo"]["segundos_por_cambio"] for r in R]),
                "duracion_animacion_s": med([r["ritmo"]["duracion_mediana_animacion_s"] for r in R]),
                "easings_pct": {k: round(100 * c / tot_e) for k, c in eas.most_common()},
                "transiciones_pct": {k: round(100 * c / tot_t) for k, c in trans.most_common()},
            },
            "tipografia": {
                "titular_altura": med([t.get("titular_altura_mediana") for t in T]),
                "palabras_por_segundo": med([t.get("palabras_por_segundo") for t in T]),
                "mayusculas": med([t.get("proporcion_mayusculas") for t in T]),
            },
            "color": {"fondo": Counter(r["estilo"]["fondo"] for r in R).most_common(1)[0][0],
                      "acentos_frecuentes": [c for c, _ in Counter(c for r in R for c in r["estilo"]["acentos"]).most_common(6)]},
            "audio": {
                "bpm": med([a["bpm"] for a in A]), "lufs_referencia": med([a["lufs"] for a in A]),
                "subgraves_por_10s": med([10 * a["golpes_subgrave"] / d for a, d in zip(A, dur)]),
                "silencios_por_10s": med([10 * a["silencios"] / d for a, d in zip(A, dur)]),
                "transientes_por_10s": med([10 * a["transientes_agudos"] / d for a, d in zip(A, dur)]),
                "graves_entran_s": med([a["graves_entran_en_s"] for a in A]),
                "sincronia_beat_vs_azar": med([(a["sincronia_imagen_beat"] or 0) - (a.get("sincronia_al_azar") or 0) for a in A]),
            },
            "duracion_video_s": med(dur),
        }
        perfil[style] = p
        r = p["ritmo"]; a = p["audio"]; t = p["tipografia"]
        md += [f"## {style} — {p['videos']} video(s), confianza {int(p['confianza'] * 100)} %",
               (f"- ⚠️ {lowq} fuente(s) de baja calidad: los valores finos son aproximados" if lowq else "- Fuentes de buena calidad"),
               f"- Un cambio visual cada {r['segundos_por_cambio']} s · animación típica {r['duracion_animacion_s']} s · video de {p['duracion_video_s']} s",
               f"- Easings: {r['easings_pct']}", f"- Transiciones: {r['transiciones_pct']}",
               f"- Titular ≈ {t['titular_altura']} del alto · {t['palabras_por_segundo']} palabras/s · mayúsculas {t['mayusculas']}",
               f"- Fondo {p['color']['fondo']} · acentos {', '.join(p['color']['acentos_frecuentes'])}",
               f"- Audio: {a['bpm']} BPM · {a['subgraves_por_10s']} subgraves/10 s · {a['silencios_por_10s']} silencios/10 s · {a['transientes_por_10s']} clicks/10 s · graves entran en {a['graves_entran_s']} s",
               f"- Sincronía con el beat por encima del azar: {a['sincronia_beat_vs_azar']} (≈0 = la imagen sigue al sonido/SFX, no a la rejilla del beat)", ""]
    (LIB / "perfil.json").write_text(json.dumps(perfil, ensure_ascii=False, indent=1))
    (LIB / "perfil.md").write_text("\n".join(md))
    print("\n".join(md))


if __name__ == "__main__":
    main()
