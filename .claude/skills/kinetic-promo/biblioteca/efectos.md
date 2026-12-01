# Catálogo de efectos aprendidos (kinetic-promo)

Lo mantiene Claude: cada efecto nuevo visto en una referencia se agrega aquí con su origen y su estado en el motor.
Estados: ✅ implementado · 🟡 aproximado · ⬜ pendiente.

| Efecto | Cómo se ve | Visto en | Motor | Estado |
|---|---|---|---|---|
| Vidrio acanalado (fluted glass) | franjas verticales que re-muestrean lo de atrás | aurora | `fluted()`, `fluteWord`, `glassPill`, `hero`, trans `flute` | ✅ |
| Texto gradiente con glow interno | interior cálido, borde frío claro | aurora | `gradText` (rim) | ✅ |
| Blob → píldora → punto | mancha borrosa que se condensa en UI | aurora | `glassPill` | ✅ |
| Disolución en puntos/mosaico | puntos de color que forman la siguiente escena | aurora | trans `dots` | ✅ |
| Ráfaga de tarjetas | fotos explotan del centro, tinte gradiente → foto | aurora | `cardBurst` | ✅ |
| Orbe con chips en órbita 3D | esfera de vidrio + etiquetas delante/detrás | aurora | `orb` | ✅ |
| Barra de búsqueda gigante + zoom out | tecleo sobre aurora | aurora | `searchType` | ✅ |
| Lista con punto activo + panel con glow | features | aurora | `featureList` | ✅ |
| Muro de fotos + toggle | "autopilot" | aurora | `toggleWall` | ✅ |
| Rueda tipo picker | lista vertical con resorte | aurora | `wheel` | ✅ |
| Palabras con íconos insertados | "Chief 🔶 Marketing 🔷 Officer" | aurora | `iconTitle` | ✅ |
| Contador sobre barras | número gigante + barras gradiente | aurora | `counter` | ✅ |
| Blur-focus con fantasma gigante | texto que enfoca letra a letra | midnight | `blurTitle` | ✅ |
| Anillo de íconos con profundidad | órbita elíptica, convergen | midnight | `iconRing` | ✅ |
| Pila de tarjetas en perspectiva + cursor | tickets/notificaciones | midnight | `cardStack` | 🟡 perspectiva simplificada |
| Texto gigante tecleado → input | cámara sigue el cursor | midnight | `bigType` | ✅ |
| Botón + click + pulso | send | midnight | `clickButton` | ✅ |
| Shimmer "Working…" | barrido brillante | midnight | `shimmer` | ✅ |
| Diff de código | líneas rojo/verde | midnight | `codeDiff` | ✅ |
| Approve → verde → colapsa | éxito | midnight | `approve` | ✅ |
| Estadística con fantasma + barras | 14.6s → 0.8s | midnight | `stat` | ✅ |
| Ventana de app con zoom a sidebar | UI real con push-in | midnight | — | ⬜ (requiere screenshot de producto) |

## Hallazgos medidos (analyze.py + learn.py)
- Easings dominantes: familia expo (outExpo / inOutExpo / inExpo) en ambos estilos; inOutCubic en transiciones blur.
- Un cambio visual cada ~1.7–1.9 s; animaciones típicas de ~0.5 s.
- Los cortes NO caen sobre la rejilla del beat (sincronía ≈ azar): la imagen se sincroniza con los SFX (whoosh, blip, sub), y el sonido se diseña sobre la imagen.
- Aurora: ~3 golpes de subgrave y ~3 micro-silencios cada 10 s (stop → drop).
- Midnight: música continua sin silencios, graves desde el inicio en la referencia, ~26 transientes agudos (clicks/tecleo/hats) cada 10 s.
