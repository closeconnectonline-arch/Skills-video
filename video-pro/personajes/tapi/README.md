# Tapi™ · personaje 3D animado (v1.0)

Mascota digital de Close Connect hecha 100 % con código en three.js: no usa modelos 3D externos, así que se puede cambiar todo (color, forma, ojos, ropa) desde `motor/tapi.js`.

![Vista previa](vista-previa.png)

- **Referencias del diseño:** `referencias/hoja-personaje-*.png` (hojas originales) y `referencias/render-*.jpg` (cómo quedó en 3D).
- **Estudio interactivo:** `plantilla/index.html` — elige acción, expresión, vestuario y vista; exporta PNG o video.

## Estructura

```
tapi/
├── motor/tapi.js        ← motor + biblioteca completa (no se edita por proyecto)
├── plantilla/index.html ← estudio de previsualización y exportación
├── referencias/         ← hojas de personaje y renders de comprobación
└── vista-previa.png
```

## Biblioteca

| Grupo | Nombres (para el código) |
|---|---|
| Movimientos | `flotar` `saltar` `girar` `acelerar` `desaparecer` `aparecer` `gesto` `saludar` `bailar` `curioso` `pensativo` `asustado` `celebrar` `zoom` `mirarArriba` `mirarAbajo` `llorar` `enojarse` `dormir` `turnaround` |
| Interacciones | `usarNFC` `leerQR` `celular` `tocarPantalla` `enviarEmoji` `darLike` |
| Expresiones | `nfc` `feliz` `sorprendido` `contento` `enojado` `triste` `dormido` `enamorado` `parpadeo` `guino` `travieso` `curioso` `pensativo` `asustado` `llorar` `brillo` `arriba` `abajo` |
| Vestuario | `navideno` `halloween` `gamer` `verano` `geek` `deportivo` (uno a la vez) + accesorios `gafas` `gorra` `mochila` (combinables) |
| Vistas | `frente` `tresCuartos` `perfil` `tresCuartosTrasera` `espalda` `lateralDer` `superior` `inferior` |

Cada acción trae su expresión y sus efectos (notas, confeti, lágrimas, ondas NFC, QR holográfico, celular, paneles, corazón, like, Zzz, ?, !, chispas, líneas de velocidad).

## Cómo usarlo

```html
<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"
} }
</script>
<div id="escena" style="width:100%;height:100vh"></div>
<script type="module">
  import { crearTapi } from './motor/tapi.js';
  const tapi = crearTapi(document.querySelector('#escena'));
  tapi.reproducir('saludar');          // acción en bucle
  tapi.expresion('feliz');             // null = la expresión de la acción
  tapi.vestuario(['gorra', 'mochila']);
  tapi.vista('perfil');
</script>
```

### Secuencias para videos

```js
tapi.secuencia([
  { accion: 'aparecer' },
  { accion: 'saludar', dur: 2.4, expresion: 'feliz' },
  { accion: 'usarNFC', vestuario: 'gamer' },
  { accion: 'celebrar' },
], { bucle: false });
```

Las acciones se mezclan solas (0.35 s) para que no haya saltos.

### Render cuadro por cuadro (HyperFrames u otro capturador)

Todo el movimiento depende solo del tiempo, así que el mismo segundo siempre da la misma imagen:

```js
tapi.pausar();
tapi.formatoSalida(1080, 1920);     // 9:16 para Reels/TikTok
tapi.irA(1.25);                     // dibuja exactamente el segundo 1.25
```

La plantilla acepta parámetros en la URL para capturas limpias:
`plantilla/index.html?accion=saludar&expresion=feliz&vestuario=navideno&vista=frente&fondo=chroma&formato=1080x1920&ui=0`

### Exportar

- **PNG**: fondo `transparente` para usarlo como sticker o en diseño.
- **Video**: el botón *Grabar video* graba la acción completa (WebM o MP4 según el navegador). Para meterlo en un editor usa fondo `chroma` verde. Después conviértelo a H.264 1080×1920 30 fps con FFmpeg, como dice el `CLAUDE.md`.

## Qué se puede cambiar sin tocar el motor

`tapi.fondo('oscuro' | 'transparente' | 'chroma')`, `tapi.bloom(false)`, `tapi.formatoSalida(w, h)`, `tapi.capturarPNG()`, `await tapi.grabar(segundos)`, `tapi.BIBLIOTECA` (lista de todo).

## Para agregar a la biblioteca

- **Acción nueva:** agrega una entrada en `ACCIONES` con `pose(u, d, P, k)` y, si quieres, `fx(...)` y `expr`.
- **Expresión nueva:** un `case` en `dibujarOjo()` y su nombre en `EXPRESIONES`.
- **Vestuario nuevo:** una función `crearX(rig)` y su entrada en `VESTUARIOS`.

Sube la versión arriba de este README cuando cambies el motor.

## Versiones
- **v1.0** (2026-12-03): personaje, 26 animaciones, 18 expresiones, 9 vestuarios/accesorios, 8 vistas, estudio con exportación PNG/video.
