---
name: "kinetic-promo"
description: "Crea promos de motion graphics estilo lanzamiento SaaS/Apple (tipografía cinética, vidrio acanalado, gradientes aurora o modo oscuro blur-focus) con sound design sincronizado, para cualquier marca."
---

# kinetic-promo — promos de motion graphics + sound design

Motor propio y determinista (Canvas 2D en Chrome headless → frames → FFmpeg) que reproduce el lenguaje visual de dos referencias analizadas cuadro por cuadro:

- **aurora** (claro): fondo blanco, gradiente naranja→rosa→morado→azul, texto gigante con borde frío e interior cálido, vidrio acanalado (fluted glass), disolución en puntos, ráfagas de tarjetas, orbe, contador sobre barras.
- **midnight** (oscuro): negro + glow índigo en el piso, texto que enfoca letra por letra (blur → nítido) con un "fantasma" gigante borroso detrás, íconos orbitando con profundidad, UI de producto (tarjetas, input, cursor, botones, diff de código), estadística que cuenta.

Se pueden mezclar estilos por escena (`"style"` en la escena).

## 1. Preparar el motor (una vez por sesión)

Todo vive en esta misma carpeta de la skill (`.claude/skills/kinetic-promo/`): `engine/engine.js`, `scripts/render.py`, `scripts/sfx.py`, `scripts/analyze.py`, `scripts/tracker.py`, `scripts/learn.py`, `scripts/descargar_referencias.py`, `biblioteca/` y `examples/`. En los comandos de abajo, `kinetic-promo/` significa esta carpeta.

1. No hay que descargar nada: los archivos ya están en el repositorio Skills-video.
2. Dependencias: `google-chrome` o Chromium, `ffmpeg`, Python con `playwright numpy scipy` (`pip install --break-system-packages playwright numpy scipy`; si no hay Chrome del sistema: `python3 -m playwright install chromium`). `librosa` es opcional (solo para analizar beats de una canción del usuario).
3. Fuentes: usa por defecto `Inter Display`/`Inter`. Si la marca tiene fuente propia, pon `brand.font` (nombre) y `brand.fontFile` (ruta del .ttf/.otf; se incrusta sola).

## 2. Flujo de trabajo

1. **Brief** (pregunta solo lo que falte): marca, mensaje/beneficios (3-6 ideas cortas), CTA/URL, formato (default 1080×1920 30 fps), estilo (aurora / midnight / mixto), assets (logo PNG, foto de producto PNG sin fondo, 6-12 imágenes para tarjetas, íconos), música propia o procedural.
2. **Guion en frases de 1-3 palabras**. Este estilo vive de golpes cortos: una idea por escena, 1-2.5 s por escena. Ritmo: gancho (palabra gigante) → problema/contexto → producto (hero) → features (lista/orbe/tarjetas) → prueba (número) → marca → CTA.
3. **Escribe `story.json`** (esquema abajo). Pon los assets en `entradas/` (nunca los sobrescribas).
4. **QA visual rápido**: `python3 kinetic-promo/scripts/render.py story.json --sheet salidas/hoja_v1.jpg --sheet-fps 2` y mira la hoja. Para inspeccionar cuadros: `--stills 1.2,4.5 --sheet-dir salidas/stills`.
5. **Vista previa de 10 s con audio**: `--preview 10 --out salidas/<marca>_preview_v1.mp4`.
6. **Render final**: `--out salidas/<marca>_promo_v1.mp4`. Sale H.264 yuv420p, AAC 48 kHz, -14 LUFS / -1 dBTP. Versiona v2, v3… en cada cambio.
7. Explica al usuario en español qué hiciste en cada paso.

Opciones de render: `--fps 30`, `--workers N`, `--music pista.mp3`, `--music-style auto|bright|dark|none`, `--no-audio`.

## 3. `story.json`

(Los comentarios `//` del ejemplo son solo explicativos: el archivo real debe ser JSON válido sin comentarios. Ejemplo completo: `examples/closeconnect_vertical.json`.)

```json
{
  "style": "aurora",                 // estilo global: aurora | midnight
  "width": 1080, "height": 1920,     // 9:16 (o 1920x1080, 3840x2160)
  "bpm": 100,                        // permite duraciones en "beats"
  "defaultTrans": "blur",
  "brand": {
    "name": "Close Connect", "url": "closeconnect.mx",
    "colors": ["#FF5E1A", "#FF3D6E", "#C04DFF", "#6E8BFF"],  // [cálido1, cálido2, frío1, frío2]
    "logo": "entradas/logo.png", "product": "entradas/producto.png",
    "images": ["entradas/foto1.jpg", "..."], "icons": ["entradas/ig.png", "..."],
    "font": "Satoshi", "fontFile": "entradas/Satoshi-Bold.otf"
  },
  "music": {"file": "entradas/cancion.mp3"},   // opcional
  "scenes": [
    {"type": "fluteWord", "text": "Tap", "beats": 3, "trans": "cut"},
    {"type": "glassPill", "words": ["Un toque", "y listo"], "beats": 5, "trans": "dots", "transDur": 0.7}
  ]
}
```

Campos comunes de escena: `type`, `dur` (s) **o** `beats`, `trans` (transición hacia la siguiente), `transDur`, `style` (override), `drift` (push-in de cámara, default 0.035), `sfx:false` (silenciar SFX automáticos), `cues:[{t, type, gain}]` (SFX extra en tiempo local).

Colores: el orden de `brand.colors` importa — `[0]` y `[1]` son el núcleo cálido, `[2]` y `[3]` el borde frío. Si la marca tiene 1-2 colores, construye 4 tonos (análogo cálido + complementario frío) para conservar el look de "glow interno".

## 4. Catálogo de escenas

### Estilo aurora (claro)
| type | parámetros | qué hace | dur. típica |
|---|---|---|---|
| `fluteWord` | `text`, `size` (0.62) | Palabra gigante con gradiente; letras suben desde una máscara (outExpo, stagger 70 ms); entra y sale a través de vidrio acanalado con franjas desplazadas | 1–1.5 s |
| `glassPill` | `words[]` | Blob borroso tras vidrio acanalado (borde azul, centro rosa/naranja) que se condensa en píldora; palabras letra a letra; sale encogiéndose a un punto (ideal antes de `dots`) | 2 s |
| `hero` | `text` | Fondo aurora vertical acanalado, titular blanco que sube letra a letra, producto (`brand.product` o teléfono mock) y íconos flotando con profundidad; salida: el blanco sube | 2–2.5 s |
| `cardBurst` | `words[]`, `tags[]`, `count` | Tarjetas/fotos (`brand.images`) explotan del centro (outExpo, stagger 22 ms), primero tintadas con gradiente y luego la foto; titular que cambia de palabra; implosión al salir | 2–3 s |
| `orb` | `chips[]`, `text` | Esfera de vidrio con blobs de color y banda blanca; chips orbitando en 3D (delante/detrás con blur) | 2 s |
| `wordmark` | `text` ("Meet") | Palabra en gradiente → logo + nombre de marca en negro con blur crossfade | 2 s |
| `searchType` | `text`, `cps` | Barra de búsqueda gigante sobre aurora acanalada, tecleo con cursor, botón aparece, zoom out | 2.4 s |
| `featureList` | `items[]` | Lista grande; activo en negro con punto gradiente (resorte), resto gris; panel con glow gradiente sube por item (usa `brand.images`) | 1 s por item |
| `toggleWall` | `text` | Muro de fotos desplazándose + tarjeta con toggle que se enciende (resorte) | 1.8 s |
| `wheel` | `items[]`, `step` | Rueda vertical tipo picker que avanza paso a paso con resorte | 2–3 s |
| `iconTitle` | `words[]` | Palabras que entran una a una (de color a negro) con íconos que hacen pop entre ellas | 1.8 s |
| `counter` | `from`, `to`, `prefix`, `suffix`, `caption` | Número gigante que cuenta (outExpo) sobre barras de gradiente que crecen | 2 s |
| `endCard` | `text`, `url` | Logo/nombre + URL que se escribe | 2 s |

### Estilo midnight (oscuro)
| type | parámetros | qué hace | dur. típica |
|---|---|---|---|
| `blurTitle` | `text`, `size`, `glow` | Texto que enfoca letra por letra + fantasma gigante borroso detrás | 1.4 s |
| `iconRing` | `text`, `text2`, `count` | Íconos orbitando en elipse con profundidad alrededor del texto; a la mitad convergen y aparece `text2` | 3–3.5 s |
| `cardStack` | `items[{title,sub}]`, `step` | Tarjetas (tickets/notificaciones/pedidos) suben en pila con perspectiva + cursor | 3 s |
| `bigType` | `text`, `bigChars` | Texto gigante tecleado con cámara siguiéndolo → zoom out a un input que completa la frase | 3.4 s |
| `clickButton` | — | Botón circular, cursor entra, click con press + anillo de pulso | 1.4 s |
| `shimmer` | `text` | "Working..." con barrido brillante | 1.2 s |
| `codeDiff` | `lines[]`, `del[]`, `add[]` | Panel de código con líneas rojas/verdes que barren | 2.2 s |
| `approve` | `text` | Botón outline → click → verde con glow → colapsa a un cuadrito (corte directo a `stat`) | 1.7 s |
| `stat` | `from`, `to`, `decimals`, `prefix`, `suffix`, `caption` | Número que cuenta con fantasma borroso; luego se desplaza y aparecen barras antes/después | 2.6 s |
| `tagline` | `words[]`, `gap` | Frase palabra por palabra con blur ("One fix. Shipped.") | 1.8 s |
| `logoEnd` | `url` | Logo (o monograma) + URL con anillos tenues | 2 s |

### Transiciones (`trans`)
`blur` (default; crossfade con blur + escala 1.05), `dots` (disolución en puntos de color que forman la siguiente escena como mosaico → firma de aurora, usar después de `glassPill`), `flute` (la escena se rompe en franjas de vidrio), `zoom` (whip zoom con blur), `slideUp`, `fade`, `cut`. Cada transición dispara su SFX.

## 5. ADN del movimiento (reglas que hacen que se vea "pro")

- **Easing**: casi todo es `outExpo`/`outQuint` (arranque violento, frenado largo). Salidas con `inExpo`/`inCubic`. Nada lineal salvo drift. Resortes (`spring k≈170-300, c≈14-26`) solo para UI: toggles, puntos de lista, botones.
- **Stagger**: letras 30–70 ms, tarjetas ~22 ms, palabras 350–600 ms.
- **Blur = profundidad y foco**: todo entra desenfocado y se enfoca; lo lejano está borroso. Nunca aparece algo "en seco".
- **Cámara viva**: push-in constante de ~3.5 % por escena; transiciones con escala.
- **Una idea por pantalla**, 1–3 palabras, tipografía enorme (titulares 10–60 % de la altura), tracking negativo (-2 a -4 %).
- **Color**: aurora = interior cálido, borde frío; midnight = blanco/gris sobre negro, un solo acento (índigo) y verde solo para "éxito".
- **Ritmo**: cortes y cambios de palabra en el beat; escenas de 1–2.5 s; un micro-silencio antes de cada golpe grande.
- **Grano** sutil siempre activo (evita banding en gradientes).

## 6. Sound design (cómo se hizo y cómo se replica)

Análisis de las referencias:
- **Aurora**: pista pop juguetona entrecortada (~86/172 BPM) con *stops* — silencios de 0.1–0.4 s justo antes de los golpes — y subgraves tipo 808 en cada momento clave (marca, hero, CTA). Cada palabra/morph lleva un **blip tonal con glide de pitch** (sube al entrar, baja al salir). Loudness ≈ -14 LUFS.
- **Midnight**: tech-house continuo a 123 BPM, intro con **filtro pasa-bajos** que abre en el *drop* (coincide con la primera escena de producto), breaks cortos antes de momentos clave; encima: tecleo, clicks de mouse, whooshes en transiciones, "success" en Approve, ticks al contar. Muy comprimido (≈ -9 LUFS en la referencia; aquí normalizamos a -14).

Cómo lo hace el motor (automático):
- Cada escena emite **cues** (ver `sfx()` en engine.js): `whoosh`, `whooshRev` (crescendo que termina en el corte), `swish`, `swell`, `blip`/`blipUp`/`blipDown`, `pop`, `tick`, `type` (por carácter), `click`, `sub` (808), `shimmer`, `toggle`, `success`, `burst`, `sparkle`. Las transiciones agregan el suyo.
- `sfx.py` sintetiza todo con numpy/scipy (sin librerías de sonido), arma una **cama musical procedural** (`bright` o `dark`) con el primer `sub` como *drop* (intro filtrada antes), mete micro-silencios antes de cada `sub`, hace **ducking** (la música baja ~5 dB bajo los SFX) y normaliza a **-14 LUFS / -1 dBTP** con loudnorm de dos pasadas.
- Con música del usuario (`--music` o `music.file`): detecta BPM y primer beat (librosa), recorta al primer beat y, si las escenas usan `beats`, todos los cortes caen en el beat.
- Hallazgo medido en las referencias: los cambios visuales NO van pegados a la rejilla del beat (sincronía ≈ azar); van pegados a los SFX. Prioriza que cada movimiento tenga su sonido; usar `beats` es opcional. Recomendado para la mejor calidad: la música procedural es funcional, una pista real suena mejor.
- Ajustes finos: `"cues":[{"t":0.4,"type":"sub"}]` en una escena, `"sfx":false` para silenciarla, `gain` por cue.

## 7. Checklist de QA antes de entregar
- Hoja de contacto: ningún texto cortado ni fuera de cuadro (en 9:16 revisa chips del orbe, listas y números largos — acorta textos o baja `size`).
- Legibilidad: cada frase visible ≥ 0.8 s después de entrar.
- Ritmo: ninguna escena > 3.5 s sin un cambio.
- Audio: `ffmpeg -i out.mp4 -af ebur128=peak=true -f null -` → I ≈ -14 LUFS, pico ≤ -1 dBTP.
- Especificaciones del proyecto: 1080×1920, 30 fps, H.264, AAC 48 kHz; salida en `salidas/` con versión.

## 8. Aprender de nuevas referencias (curva de aprendizaje)

Archivos: `scripts/analyze.py`, `tracker.py`, `learn.py`, `descargar_referencias.py` y `biblioteca/` (`library.json`, `perfil.md`, `perfil.json`, `efectos.md`), todos en esta carpeta. Dependencias extra: `opencv-python-headless scikit-learn librosa pytesseract matplotlib` + `tesseract` con idioma `spa`.

1. **Conseguir los videos**: el usuario corre `python3 descargar_referencias.py links.txt` en su computadora (este entorno no llega a TikTok/Instagram) y adjunta los MP4 + `referencias/manifest.json`, o los deja en Google Drive. Si su computadora está conectada por el app de escritorio (herramientas `mcp__remote-devices__*`), córrelo tú allá.
2. **Analizar cada video**: `python3 kinetic-promo/scripts/analyze.py video.mp4 --source URL --style-hint <estilo> --out analisis/<id>` (~1.5 min por 30 s de video). Genera `report.md`, `hoja.jpg`, `timeline.png` y `transiciones/*.jpg`, y registra el video en `biblioteca/library.json`.
   - Easings: rastreo de posición (template matching sobre fondo de mediana temporal) + ajuste de modelo completo (easing, duración, inicio). Validado: 20/21 easings exactos en video sintético. Si el objeto cambia de forma (escala/blur) cae a flujo óptico DIS (marcado "aprox.").
   - Los efectos (vidrio, mosaico, etc.) NO se detectan automáticamente de forma confiable: identifícalos mirando `hoja.jpg` y `transiciones/`.
3. **Consolidar**: `python3 kinetic-promo/scripts/learn.py` → `biblioteca/perfil.md` (confianza por estilo = n/(n+3)). Usa esos valores (segundos por cambio, duración de animación, easings, tamaño de titular, densidad de SFX, BPM) como defaults al escribir storyboards de ese estilo.
4. **Novedades**: compara lo visto contra `biblioteca/efectos.md`. Para cada efecto nuevo: implementa la escena/transición en engine.js, recrea la referencia y compárala lado a lado (máx. 5 loops), y márcalo ✅ en el catálogo.
5. **Guardar**: haz commit en Skills-video de los archivos cambiados (`engine.js`, `efectos.md`, `library.json`, `perfil.md`, `perfil.json`) para que la siguiente sesión arranque con lo aprendido.

Calidad de fuente: prioriza originales ≥1080p/60 fps; reposts de TikTok (≤720p, bitrate bajo) dan tiempos y easings útiles pero no detalles finos (blur, grano, degradados). El analizador avisa.

## 9. Extender el motor
Cada escena es un objeto en `SC` dentro de engine.js con `draw(x, lt, s)` (dibuja en tiempo local `lt`, `s.dur` disponible) y `sfx(s)` (lista de cues). Helpers disponibles: `Ease.*`, `P(t,a,d)`, `lerp`, `mesh` (gradiente animado), `fluted` (vidrio acanalado), `gradText`, `blurChars`, `txt`, `rrect`, `glow`, `floorGlow`, `iconTile`, `chip`, `cursor`, `cardImage`, `buf` (canvas temporal). Al agregar una escena: documentarla en la tabla, probar con `--sheet`, y hacer commit de engine.js en Skills-video.