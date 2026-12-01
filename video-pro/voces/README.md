# Voces con ElevenLabs

## Configuración (una vez, en tu computadora)

La clave **nunca** se escribe en archivos del repo. Se guarda como variable de entorno.

Windows (PowerShell):
```
setx ELEVENLABS_API_KEY "tu_clave"
```
Cierra y vuelve a abrir la app para que la tome.

## Datos de la cuenta

- Plan: Starter. Límite puesto en la clave: 30,000 créditos.
- Con `eleven_multilingual_v2` se gasta ~1 crédito por carácter (≈ 30 min de narración al mes).
- La clave actual solo tiene permiso de **Text to Speech**: no puede listar voces ni leer la cuenta. Para elegir voz, pasar el **Voice ID** (ElevenLabs → Voices → menú de la voz → *Copy voice ID*) o activar el permiso *Voices (read)*.
- Prueba hecha el 2026-12-01 con la voz genérica "Rachel" (`21m00Tcm4TlvDq8ikWAM`) y `eleven_multilingual_v2`: funcionó.

## Voz de la marca

| Uso | Voice ID | Nombre | Notas |
|---|---|---|---|
| Narración principal | [pendiente] | | |

## Generar una voz

```
python video-pro/voces/generar_voz.py --texto "Hola, soy Close Connect." --voz <VOICE_ID> --out salidas/m01-v01_voz_v1.mp3
python video-pro/voces/generar_voz.py --guion video-pro/guiones/mes-01/m01-v01.md --voz <VOICE_ID> --out salidas/m01-v01_voz_v1.mp3
```

Con `--guion` lee la sección "Texto completo para la voz" del guion. Después se normaliza a -14 LUFS al mezclar con el video.
