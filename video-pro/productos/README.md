# Productos Close Connect

Lo que aquí dice viene del usuario o del sitio oficial (`close-connect-sitio-oficial/site/contenido.js`). Lo marcado como **[pendiente]** hay que preguntarlo; no se inventa.

## Cómo funciona (todos los módulos)

Cada módulo trae un chip NFC. Cuando el cliente acerca el celular, se abre un enlace: una ficha de Google, una página, el WhatsApp o una vCard. El contenido se edita en la página enlazada, así que no hay que reprogramar el módulo.

## Módulos

| Módulo | Formato | Material | Dónde se usa (según el sitio) | Precio |
|---|---|---|---|---|
| **Pro** | Circular, con base de acrílico transparente con ranura | Acrílico con vinil por ambas caras | Caja, barra, recepción, entrada | [pendiente] |
| **Pro Plus** | Circular Ø7 cm, sin base: se pega en la superficie | Acrílico (o PVC) con vinil por ambas caras | Barras, mesas, vitrinas, probadores, muros | [pendiente] |
| **Estándar** | Tarjeta vertical 5.4 × 8.5 cm encajada en base de MDF/madera con ranura | PVC/acrílico con vinil en ambas caras | Cada mesa, estación, habitación o mostrador | [pendiente] |
| **Personal** | Tarjeta 8.5 × 5.4 cm (horizontal o vertical) | Tarjeta blanca con chip NFC | Tarjeta de presentación para estilistas, especialistas, asesores, RP | [pendiente] |

> Para confirmar con el usuario: el sitio dice "acrílico (Pro) o PVC con base de madera (Estándar)", y los renders muestran el Estándar con vinil en acrílico. Confirmar materiales exactos.

## Renders para diseño y video

Están en `disenos/` (catálogo completo en `disenos/README.md`):

| Módulo | Render CSS | Render three.js |
|---|---|---|
| Pro | `disenos/modulos-css/modulo-3d-render-pro/`, `modulo-3d-pro-con-base/`, `modulo-3d-pro-ciclo/` | `disenos/modulos-threejs/modulo-3d-three-pro-ciclo/` |
| Pro Plus | `disenos/modulos-css/modulo-3d-proplus-ciclo/` | `disenos/modulos-threejs/modulo-3d-three-proplus-ciclo/` |
| Estándar | `disenos/modulos-css/modulo-3d-estandar/` | `disenos/modulos-threejs/modulo-3d-three-estandar/` |
| Personal | `disenos/modulos-css/modulo-3d-personal/` | `disenos/modulos-threejs/modulo-3d-three-personal/` |

Fotos de producto en el sitio oficial: `site/assets/modulo-pro-blanco.png`, `modulo-pro-negro.png`, `modulo-estandar-blanco.png`, `modulo-estandar-negro.png`.

## Soluciones que se programan en un módulo

| Solución | El cliente dice… | Cómo funciona |
|---|---|---|
| Reseñas | "Quiero que más clientes me dejen reseñas" | Abre directo la ficha de Google para calificar |
| Menú | "Quiero que sea más fácil encontrar mi menú" | Página o PDF editable; cambias precios sin reimprimir |
| WiFi | "Quiero evitar dictar la contraseña" | En Android conecta directo; en iPhone abre una página con los datos |
| Imagen moderna | "Quiero que mi negocio se vea más moderno" | Módulo con logo, colores y texto del negocio |
| Redes | "Quiero que me sigan sin pedírselo" | Página con todos los enlaces |
| Contacto | "Quiero dejar mi contacto sin tarjetas de papel" | vCard que se guarda directo en la agenda |
| Pagos | "Quiero que me transfieran sin errores" | Página con CLABE y botón para copiar |
| Casa muestra | "Que cada espacio cuente su historia" | Un módulo por espacio con fotos, ficha, planos, recorrido |
| Cuenta regresiva | "Quiero generar urgencia en mi preventa" | Página con contador hasta la fecha definida |
| Agendar visita | "Quiero agendar visitas sin vueltas" | WhatsApp con mensaje prellenado |
| Tarjeta personal | "Quiero una tarjeta moderna" | Módulo Personal con contacto, WhatsApp o portafolio |
| Pedido desde la mesa | "Que pidan sin esperar al mesero" | Cada módulo lleva su número de mesa; el pedido llega por WhatsApp |
| Reservas | "Quiero llenar mis mesas" | Formulario que arma el mensaje y lo manda por WhatsApp |
| RP | "Que mis RP cierren más reservas" | Enlace con el nombre del RP ("vengo de parte de…") |
| Eventos | "Que sepan qué pasa esta semana" | Página de programación editable |
| Gira y gana | "Que interactúen y vuelvan" | Ruleta sin app (conviene premios de bajo costo) |

Precios y paquetes: ver [`paquetes.md`](paquetes.md).
