# PENDIENTES — estado del proyecto VIDEO PRO

> **Claude: lee este archivo al iniciar cada sesión de video.** Al terminar una sesión, actualízalo (qué se hizo, qué sigue).

Última actualización: 2026-12-01 (mudanza desde el proyecto VIDEO PRO de claude.ai a Claude Code).

## Dónde estamos

**Fase 1: organizar todo.** Los guiones NO empiezan hasta que el usuario dé **luz verde**.

Flujo acordado:
1. Organizar marca, productos, precios, paquetes e investigación (esta carpeta).
2. Generar los guiones del mes según las reglas de `estrategia/mes-01/reglas.md`.
3. Generar los videos a partir de esos guiones.
4. Integrar las voces de cada guion con ElevenLabs.

## Ya hecho

- [x] Carpeta `video-pro/` creada con su estructura (ver `README.md`).
- [x] Reglas del primer mes guardadas: embudo TOFU 50 · MOFU 35 · BOFU 15, intenciones, estructuras y tipos de hook (`estrategia/`).
- [x] Skill `kinetic-promo` (motor de motion graphics + sound design) copiada a `.claude/skills/kinetic-promo/`.
- [x] Reglas de video del proyecto agregadas al `CLAUDE.md` raíz.
- [x] ElevenLabs probado: la API funciona con el modelo `eleven_multilingual_v2` (ver `voces/README.md`).
- [x] Tapi™ en 3D (`personajes/tapi/`): motor three.js con 26 animaciones, 18 expresiones, 9 vestuarios y estudio de exportación (2026-12-03).
- [x] Inventario de lo que ya dice el sitio oficial sobre productos, soluciones e industrias (`productos/` e `investigacion/industrias/`).

## Preguntas abiertas para el usuario

**Plan del mes**
1. ¿Cuántos videos en el mes? (Ejemplo con 20: 10 TOFU, 7 MOFU, 3 BOFU.)
2. Plataformas (TikTok, Reels, Shorts) y duración objetivo (15–30 s o 30–60 s).
3. Reparto por intención. Sugerencia: Entretenido 40 · Educativo 40 · Inspiracional 20. ¿"Proceso" cuenta como cuarta intención (p. ej., mostrar cómo se fabrican los módulos)?
4. ¿Solo motion graphics con voz IA, o también tomas reales / el usuario a cámara?

**Marca** (`marca/` sigue con `[pendiente]`)
5. ¿Colores y fuente oficiales = los del sitio (negro `#000`, azul `#4d7cff`, violeta `#9a5cff`, Orbitron)?
6. Voz de marca: ¿tú o usted? Personalidad (cercana, experta, divertida…). Palabras prohibidas.
7. Público principal (¿dueños de negocio en general o un nicho primero?) y ciudad/zona de venta.
8. Logo en PNG o SVG para `marca/logos/`.

**Productos**
9. Precio de cada módulo: Pro, Pro Plus, Estándar, Personal.
10. Paquetes activos y qué incluye cada uno (en el sitio, "Arranque" y "Mesas" están ocultos y con "$ por definir").
11. ¿La landing page va incluida en el precio, se cobra aparte o es suscripción?

**Voces**
12. Voice ID de la voz elegida en ElevenLabs (o activar el permiso *Voices (read)* en la clave para listarlas).

## Siguiente paso cuando haya respuestas

1. Llenar `marca/` (colores, tipografía, voz y tono, logos).
2. Llenar `productos/` (fichas, precios, paquetes) y enlazar los renders de `disenos/`.
3. Investigación: `investigacion/nfc-basico.md`, `datos-curiosos.md` y un archivo por industria. Citar fuentes.
4. Armar `estrategia/mes-01/calendario.md` con cada video: funnel, intención, estructura, hook y tema.
5. Esperar **luz verde** → guiones en `guiones/mes-01/`.

## Notas

- Librería de sonidos local del usuario: `C:\Users\porif\OneDrive\Documentos\SOUND DESIGN\Samples Libreria CS` (usarla solo si queda bien).
- Contacto para CTAs: redes @closeconnectmx · tel. 427 201 0025 · https://closeconnect.closeconnectmx.com
- Estética: limpia, sin datos técnicos de desarrollador en pantalla.
- Repos relacionados (solo lectura para contenido): `close-connect-sitio-oficial` (soluciones e industrias). No mezclar con `close-connect-platform`.
