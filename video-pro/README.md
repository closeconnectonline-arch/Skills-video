# VIDEO PRO — estudio de contenido de Close Connect

Todo lo necesario para planear, escribir, producir y dar voz a los videos de Close Connect para redes.

**Estado actual y preguntas abiertas:** [`PENDIENTES.md`](PENDIENTES.md)

## Flujo de trabajo

1. **Base**: marca (`../marca/`), productos (`productos/`) e investigación (`investigacion/`).
2. **Estrategia del mes**: reglas y calendario (`estrategia/mes-NN/`).
3. **Guiones**: un archivo por video (`guiones/mes-NN/`), a partir de `guiones/_plantilla.md`.
4. **Videos**: proyecto de cada video (`videos/mes-NN/<id>/`), con HyperFrames o `kinetic-promo`.
5. **Voces**: ElevenLabs (`voces/`), mezcladas a -14 LUFS.

## Estructura

```
video-pro/
├── README.md               ← este archivo
├── PENDIENTES.md           ← estado, preguntas abiertas y siguiente paso
├── productos/              ← fichas de cada módulo, precios y paquetes
├── investigacion/
│   ├── nfc-basico.md       ← qué es NFC, cómo funciona, mitos
│   ├── datos-curiosos.md
│   └── industrias/         ← un archivo por nicho (dolor, usos, módulos)
├── estrategia/
│   ├── reglas-generales.md ← intenciones, estructuras y tipos de hook
│   └── mes-01/
│       ├── reglas.md       ← embudo TOFU/MOFU/BOFU del mes
│       └── calendario.md   ← cada video: funnel, intención, estructura, hook
├── guiones/
│   ├── _plantilla.md
│   └── mes-01/
├── personajes/
│   └── tapi/               ← Tapi™ en 3D: motor, biblioteca de animaciones y estudio
├── voces/                  ← configuración y script de ElevenLabs
└── videos/mes-01/          ← proyectos de video (sin MP4 pesados)
```

## Convenciones

- IDs de video: `m01-v01`, `m01-v02`… El mismo ID se usa en calendario, guion, carpeta del video y archivos de salida.
- Nombres de archivo en minúsculas, con guiones, sin acentos ni espacios.
- Archivos finales: `salidas/<id>_<tema-corto>_v1.mp4` (no se suben a git; se entregan aparte).
