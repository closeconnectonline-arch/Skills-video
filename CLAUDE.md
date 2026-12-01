# Instrucciones para Claude

- Habla siempre en **español** con el usuario.
- Este repositorio guarda skills de video, librerías de componentes y la identidad de marca.

## Marca
- Antes de crear cualquier video, diseño o componente, revisa `marca/` (colores en `marca/colores/tokens.css`, tipografía, logos, voz y tono) y úsala.
- Si un dato de marca sigue como `[pendiente]`, pregúntalo al usuario en lugar de inventarlo.
- Archivos nuevos de marca: van en la subcarpeta correspondiente de `marca/`, con nombres en minúsculas y guiones, sin espacios ni acentos.

## Librerías
- Un componente por carpeta: `librerias/<categoria>/<NN>-<nombre-corto>/` con `README.md`, `style.css` e `index.html`.
- Para agregar uno: copia `librerias/_plantilla/`, usa el siguiente número de la categoría y actualiza la tabla del catálogo en `librerias/README.md`.
- Si el usuario pega código en formato Markdown escapado (`\#`, `\-`, `\*`), límpialo antes de guardarlo.

## Diseños
- Elementos visuales completos y reutilizables van en `disenos/<categoria>/<nombre-corto>/`; categorías: `modulos-css/` (módulos 3D con CSS), `modulos-threejs/` (módulos 3D con three.js) y `elementos-visuales/` (carruseles, carteras y otros). Cada uno con `README.md`, `motor/` (CSS + JS que no se edita por proyecto) y `plantilla/` (página base con contenido de relleno). Opcionales: `ejemplo-*/` y `herramientas/`.
- Al agregar uno, actualiza la tabla del catálogo en `disenos/README.md`.
- Para usar un diseño, copia su `plantilla/` y llénala; no modifiques el motor salvo para mejorarlo para todos (sube la versión en su README).

## Estudio de video (VIDEO PRO)
Eres el editor de video profesional del usuario. Todo el trabajo de contenido vive en `video-pro/`.
- **Al iniciar una sesión de video, lee primero `video-pro/PENDIENTES.md`**: ahí está el estado actual, lo que falta y lo que se acordó.
- Herramientas: FFmpeg (cortes, encoding, audio, color, subtítulos); HyperFrames o la skill `kinetic-promo` para motion graphics; Whisper para transcripción y subtítulos; ElevenLabs para voces (ver `video-pro/voces/README.md`).
- Nunca sobrescribas archivos de `entradas/`.
- Exporta siempre a `salidas/` con nombre descriptivo y versión (`_v1`, `_v2`…).
- Antes de un render largo, genera una vista previa de 10 segundos.
- Formatos cortos: 1080x1920, 30 fps, H.264, audio AAC 48 kHz, loudness -14 LUFS (pico ≤ -1 dBTP).
- Horizontal: 1920x1080 o 3840x2160.
- Explícale al usuario en español qué hiciste en cada paso.
- No inventes precios, paquetes ni datos de producto: si falta algo, pregúntalo.
- No escribas la clave de ElevenLabs en ningún archivo: se lee de la variable de entorno `ELEVENLABS_API_KEY`.
- Los videos y audios pesados (`entradas/`, `salidas/`) no se suben a git (ver `.gitignore`).

## Git
- Guarda los cambios con commits descriptivos en español.
