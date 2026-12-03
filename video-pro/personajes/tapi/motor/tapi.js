/* ============================================================================
   Tapi™ · motor 3D de animación v1.0 — Close Connect
   Mascota digital de Close Connect hecha 100 % con código (three.js, sin modelos externos):
   cuerpo de fantasma con faldón ondulado, ojos-pantalla con ondas NFC, estrella de marca,
   brillo violeta, brazos, expresiones, acciones, vestuarios, interacciones y vistas.

   Uso rápido:
     import { crearTapi } from './motor/tapi.js';
     const tapi = crearTapi(document.querySelector('#escena'));
     tapi.reproducir('saludar');            // acción en bucle
     tapi.expresion('feliz');               // fija una expresión (null = la de la acción)
     tapi.vestuario(['gorra','mochila']);   // uno o varios
     tapi.vista('perfil');
     tapi.secuencia([{accion:'aparecer'},{accion:'saludar',dur:2.4,expresion:'feliz'}]);
     tapi.pausar(); tapi.irA(1.25);          // cuadro exacto (determinista) para render de video

   Todo el movimiento depende solo del tiempo → irA(t) siempre da el mismo cuadro.
   ========================================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const VERSION = '1.0.0';

/* ---------- utilidades ---------- */
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const sstep = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const eio = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const eo = k => 1 - Math.pow(1 - clamp(k), 3);
const eoBack = k => { k = clamp(k); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
const ventana = (k, a, b, f = 0.25) => { if (k <= a || k >= b) return 0; const w = (b - a) * f; return sstep(a, a + w, k) * (1 - sstep(b - w, b, k)); };
const rnd = (i, s = 0) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
const S = Math.sin, Co = Math.cos;

/* ---------- paleta (marca Close Connect) ---------- */
export const COLORES = {
  cuerpo: 0xe2dcff,
  brillo: 0x8a63ff,      // halo violeta
  violeta: 0x9a5cff,
  azul: 0x4d7cff,
  estrella: 0x5326e8,
  ojo: 0x05040d,
  pantalla: '#9cb8ff',
  pantallaGlow: '#4d7cff',
  rosa: '#ff4fa8',
  fondoCentro: '#1a1040',
  fondoBorde: '#05040c',
};

/* ---------- medidas del cuerpo (unidades de escena) ---------- */
const R = 1, H0 = 0.42, HEM = -0.74, FLARE = 0.24, RR = 0.14;
const OJO = { x: 0.38, y: 0.2, w: 0.33, h: 0.4, d: 0.13 };
const PISO_Y = -1.75;

/* ---------- lienzos y texturas ---------- */
function lienzo(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texDe(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

function trazarCorazon(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y - s * 0.15);
  ctx.bezierCurveTo(x, y - s * 0.45, x - s * 0.5, y - s * 0.45, x - s * 0.5, y - s * 0.1);
  ctx.bezierCurveTo(x - s * 0.5, y + s * 0.2, x - s * 0.1, y + s * 0.35, x, y + s * 0.5);
  ctx.bezierCurveTo(x + s * 0.1, y + s * 0.35, x + s * 0.5, y + s * 0.2, x + s * 0.5, y - s * 0.1);
  ctx.bezierCurveTo(x + s * 0.5, y - s * 0.45, x, y - s * 0.45, x, y - s * 0.15);
  ctx.closePath();
}
function trazarEstrella(ctx, x, y, r, ri = 0.16, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i <= 4; i++) {
    const a = rot + i * Math.PI / 2 - Math.PI / 2;
    const px = x + Co(a) * r, py = y + S(a) * r;
    if (i === 0) { ctx.moveTo(px, py); continue; }
    const a2 = a - Math.PI / 4;
    ctx.quadraticCurveTo(x + Co(a2) * r * ri, y + S(a2) * r * ri, px, py);
  }
  ctx.closePath();
}
function formaEstrella(ri = 0.16) {
  const sh = new THREE.Shape();
  for (let i = 0; i <= 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 2;
    const px = Co(a), py = S(a);
    if (i === 0) { sh.moveTo(px, py); continue; }
    const a2 = a - Math.PI / 4;
    sh.quadraticCurveTo(Co(a2) * ri, S(a2) * ri, px, py);
  }
  return sh;
}
function rectRedondo(w, h, r, sh = new THREE.Shape()) {
  const x = -w / 2, y = -h / 2;
  sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r);
  sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r);
  sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
  return sh;
}

/* Íconos 2D (sprites) para efectos */
const _iconos = {};
function texIcono(tipo) {
  if (_iconos[tipo]) return _iconos[tipo];
  const c = lienzo(128, 128), x = c.getContext('2d');
  const glow = (col, b = 18) => { x.shadowColor = col; x.shadowBlur = b; };
  const texto = (s, col, size = 92) => {
    x.font = `800 ${size}px "Segoe UI", system-ui, -apple-system, sans-serif`;
    x.textAlign = 'center'; x.textBaseline = 'middle'; glow(col); x.fillStyle = col;
    x.fillText(s, 64, 70); x.shadowBlur = 0; x.fillText(s, 64, 70);
  };
  switch (tipo) {
    case 'pregunta': texto('?', '#8fb0ff'); break;
    case 'exclama': texto('!', '#8fb0ff'); break;
    case 'z': texto('Z', '#9cb8ff', 84); break;
    case 'nota': texto('♪', '#b597ff', 96); break;
    case 'copo': texto('❄', '#d6e4ff', 84); break;
    case 'like': {
      glow('#4d7cff', 22); x.fillStyle = '#3d63f0'; x.beginPath(); x.arc(64, 64, 52, 0, TAU); x.fill();
      x.shadowBlur = 0; x.fillStyle = '#fff';
      // pulgar arriba
      x.beginPath(); x.moveTo(40, 58); x.lineTo(52, 58); x.lineTo(62, 34); x.quadraticCurveTo(72, 30, 72, 42);
      x.lineTo(70, 54); x.lineTo(88, 54); x.quadraticCurveTo(96, 56, 93, 64); x.lineTo(87, 88);
      x.quadraticCurveTo(85, 94, 78, 94); x.lineTo(52, 94); x.lineTo(52, 92); x.lineTo(40, 92); x.closePath(); x.fill();
      break;
    }
    case 'corazon': glow('#ff4fa8', 22); x.fillStyle = '#ff4fa8'; trazarCorazon(x, 64, 64, 96); x.fill(); x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.5)'; x.beginPath(); x.ellipse(46, 46, 9, 6, -0.6, 0, TAU); x.fill(); break;
    case 'enojo': {
      glow('#ff2d55', 16); x.strokeStyle = '#ff3b5c'; x.lineWidth = 12; x.lineCap = 'round';
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; x.save(); x.translate(64, 64); x.rotate(a); x.beginPath(); x.arc(30, 30, 22, Math.PI * 1.05, Math.PI * 1.45); x.stroke(); x.restore(); }
      break;
    }
    case 'gota': glow('#5fb8ff', 14); x.fillStyle = '#7cc4ff'; x.beginPath(); x.moveTo(64, 14); x.bezierCurveTo(64, 14, 100, 64, 100, 82); x.arc(64, 82, 36, 0, Math.PI); x.bezierCurveTo(28, 64, 64, 14, 64, 14); x.fill(); break;
    case 'puntos': glow('#8fb0ff'); x.fillStyle = '#9cb8ff'; for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(30 + i * 34, 70, 11, 0, TAU); x.fill(); } break;
    case 'chispa': {
      const g = x.createRadialGradient(64, 64, 0, 64, 64, 60); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(180,160,255,.8)'); g.addColorStop(1, 'rgba(120,90,255,0)');
      x.fillStyle = g; trazarEstrella(x, 64, 64, 60, 0.12); x.fill(); break;
    }
    case 'linea': {
      const g = x.createLinearGradient(0, 0, 128, 0); g.addColorStop(0, 'rgba(154,92,255,0)'); g.addColorStop(0.7, 'rgba(170,140,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,1)');
      x.fillStyle = g; x.fillRect(0, 54, 128, 20); break;
    }
    case 'brillo': {
      const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(160,140,255,.6)'); g.addColorStop(1, 'rgba(100,80,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128); break;
    }
  }
  return (_iconos[tipo] = texDe(c));
}

/* ---------- ojos: dibujo de expresiones en la pantalla ---------- */
export const EXPRESIONES = {
  nfc: 'Ondas NFC (normal)', feliz: 'Feliz', sorprendido: 'Sorprendido', contento: 'Contento', enojado: 'Enojado',
  triste: 'Triste', dormido: 'Dormido', enamorado: 'Enamorado', parpadeo: 'Parpadeo', guino: 'Guiño',
  travieso: 'Travieso', curioso: 'Curioso', pensativo: 'Pensativo', asustado: 'Asustado', llorar: 'Llorar',
  brillo: 'Ojos de estrella', arriba: 'Mirar arriba', abajo: 'Mirar abajo',
};
const OJOS_CERRADOS = new Set(['feliz', 'contento', 'dormido', 'travieso', 'llorar']);

function dibujarOjo(ctx, expr, lado, t, gx, gy) {
  const SZ = 256;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, SZ, SZ);
  ctx.translate(SZ / 2, SZ / 2);
  ctx.scale(OJO.h / OJO.w, 1);                 // compensa el óvalo para que los trazos salgan redondos
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const azul = COLORES.pantalla, glow = COLORES.pantallaGlow;
  const linea = (fn, w = 15, col = azul, g = glow) => {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.shadowColor = g;
    ctx.beginPath(); fn(); ctx.shadowBlur = 26; ctx.stroke(); ctx.shadowBlur = 6; ctx.stroke();
  };
  const relleno = (fn, col = azul, g = glow) => { ctx.fillStyle = col; ctx.shadowColor = g; ctx.beginPath(); fn(); ctx.shadowBlur = 24; ctx.fill(); ctx.shadowBlur = 0; ctx.fill(); };
  const mx = gx * 26, my = -gy * 26;

  switch (expr) {
    case 'nfc': case 'parpadeo': default: {
      ctx.translate(mx, my);
      relleno(() => ctx.arc(-40, 0, 11, 0, TAU));
      for (let i = 0; i < 3; i++) {
        const ph = (t * 1.6 - i * 0.22) % 1; const a = 0.5 + 0.5 * clamp(S(ph * Math.PI) * 1.4);
        ctx.globalAlpha = a;
        linea(() => ctx.arc(-52, 0, 34 + i * 23, -0.72, 0.72), 13);
      }
      ctx.globalAlpha = 1; break;
    }
    case 'feliz': linea(() => ctx.arc(0, 34, 52, Math.PI * 1.17, Math.PI * 1.83), 18); break;
    case 'contento': linea(() => ctx.arc(0, -22, 46, Math.PI * 0.2, Math.PI * 0.8), 15); break;
    case 'sorprendido': {
      ctx.translate(mx, my);
      linea(() => ctx.arc(0, 0, 44, 0, TAU), 14);
      relleno(() => ctx.arc(-14, -14, 11, 0, TAU), '#e6eeff'); break;
    }
    case 'enojado': {
      linea(() => { ctx.moveTo(-62 * -lado, -58); ctx.lineTo(50 * -lado, -18); }, 15);
      ctx.translate(mx, my); relleno(() => ctx.arc(-8 * lado, 14, 30, 0, Math.PI)); break;
    }
    case 'triste': {
      linea(() => { ctx.moveTo(-55 * -lado, -30); ctx.lineTo(45 * -lado, -60); }, 12);
      ctx.translate(mx, my + 10); relleno(() => ctx.arc(0, 8, 24, 0, TAU));
      relleno(() => ctx.arc(-8, 0, 7, 0, TAU), '#ffffff'); break;
    }
    case 'dormido': linea(() => ctx.arc(0, -46, 62, Math.PI * 0.28, Math.PI * 0.72), 14); break;
    case 'enamorado': {
      const p = 1 + 0.08 * S(t * 9);
      ctx.scale(p, p); relleno(() => trazarCorazon(ctx, 0, 4, 120), '#ff5fb1', '#ff2d8f'); break;
    }
    case 'guino':
      if (lado < 0) { dibujarOjo(ctx, 'nfc', lado, t, gx, gy); return; }
      linea(() => ctx.arc(0, 34, 50, Math.PI * 1.17, Math.PI * 1.83), 17); break;
    case 'travieso': case 'llorar': {
      const s = lado < 0 ? 1 : -1, yy = expr === 'llorar' ? 6 : 0;
      linea(() => { ctx.moveTo(-34 * s, -38 + yy); ctx.lineTo(34 * s, yy); ctx.lineTo(-34 * s, 38 + yy); }, 16); break;
    }
    case 'curioso': {
      ctx.translate(mx, my);
      const r = lado > 0 ? 46 : 32;
      linea(() => ctx.arc(0, 0, r, 0, TAU), 12); relleno(() => ctx.arc(6, 4, r * 0.38, 0, TAU)); break;
    }
    case 'pensativo': case 'arriba': case 'abajo': {
      const oy = expr === 'abajo' ? 34 : -34, ox = expr === 'pensativo' ? -22 : 0;
      ctx.translate(ox + mx, oy + my); relleno(() => ctx.arc(0, 0, 25, 0, TAU));
      relleno(() => ctx.arc(-8, -8, 7, 0, TAU), '#ffffff');
      if (expr === 'abajo') { ctx.translate(-ox - mx, -oy - my); linea(() => { ctx.moveTo(-60, -40 - 6 * lado); ctx.lineTo(60, -40 + 6 * lado); }, 10); }
      break;
    }
    case 'asustado': {
      const tr = S(t * 70) * 3;
      linea(() => ctx.arc(tr, 0, 50, 0, TAU), 8); relleno(() => ctx.arc(tr, 0, 11, 0, TAU)); break;
    }
    case 'brillo': {
      ctx.rotate(S(t * 2) * 0.15);
      relleno(() => trazarEstrella(ctx, 0, 0, 62, 0.2), '#c9d8ff', '#6f8cff'); break;
    }
  }
}

/* ---------- geometría del cuerpo (perfil girado + faldón deformable) ---------- */
function perfilCuerpo() {
  const pts = [];
  const nd = 30, ns = 24, nh = 12, nu = 12;
  for (let i = 0; i <= nd; i++) { const a = (i / nd) * Math.PI / 2; pts.push({ r: Math.max(R * S(a), 1e-4), y: H0 + R * Co(a), w: 0, tw: 0 }); }
  for (let i = 1; i <= ns; i++) { const k = i / ns, y = H0 + (HEM - H0) * k; pts.push({ r: R + FLARE * k * k, y, w: sstep(-0.05, HEM, y), tw: k * k }); }
  const rEnd = R + FLARE, cx = rEnd - RR;
  for (let i = 1; i <= nh; i++) { const f = (i / nh) * Math.PI; pts.push({ r: cx + RR * Co(f), y: HEM - RR * S(f), w: 1, tw: 1 }); }
  const r0 = cx - RR;
  for (let i = 1; i <= nu; i++) { const k = i / nu, r = Math.max(r0 * (1 - k), 1e-4); pts.push({ r, y: HEM + 0.34 * (1 - (r / r0) ** 2), w: r / r0, tw: 1 }); }
  return pts;
}
class Cuerpo {
  constructor() {
    this.p = perfilCuerpo(); this.N = 112;
    const M = this.p.length, N = this.N;
    this.pos = new Float32Array(M * N * 3);
    const idx = [];
    for (let i = 0; i < M - 1; i++) for (let j = 0; j < N; j++) {
      const a = i * N + j, b = i * N + (j + 1) % N, c = (i + 1) * N + j, d = (i + 1) * N + (j + 1) % N;
      idx.push(a, c, b, b, c, d);
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setIndex(idx);
    this.cs = []; this.sn = [];
    for (let j = 0; j < N; j++) { const th = j / N * TAU; this.cs.push(Co(th)); this.sn.push(S(th)); }
    this.actualizar(0, 0.07, { x: 0, y: 0, z: 0 });
  }
  actualizar(fase, amp, cola) {
    const { p, N, pos, cs, sn } = this; let o = 0;
    const lobulos = 5;
    for (let i = 0; i < p.length; i++) {
      const q = p[i];
      for (let j = 0; j < N; j++) {
        const th = j / N * TAU;
        let r = q.r, y = q.y;
        if (q.w > 0) {
          const L = 0.5 + 0.5 * Co(lobulos * th + fase);
          y -= (0.2 * L + amp * S(3 * th - fase * 0.7 + 1.3)) * q.w;
          r += (0.035 * S(lobulos * th + fase + 1.2) + amp * 0.5 * S(2 * th + fase)) * q.w;
        }
        let x = r * sn[j], z = r * cs[j];
        x += cola.x * q.tw; z += cola.z * q.tw; y += cola.y * q.tw * 0.6;
        pos[o++] = x; pos[o++] = y; pos[o++] = z;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.geo.computeBoundingSphere();
  }
}

/* ---------- materiales ---------- */
function materialRim(color = COLORES.brillo, pow = 2.0, int = 2.2) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uPow: { value: pow }, uInt: { value: int }, uOp: { value: 1 } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uPow, uInt, uOp; varying vec3 vN; varying vec3 vV;
      void main(){ float f = pow(1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0), uPow);
        gl_FragColor = vec4(uColor * f * uInt * uOp, f * uOp);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
}
const M = {
  cuerpo: () => new THREE.MeshPhysicalMaterial({
    color: COLORES.cuerpo, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.28,
    sheen: 1, sheenColor: new THREE.Color(0xa28cff), sheenRoughness: 0.45,
    emissive: new THREE.Color(0x3c2ca8), emissiveIntensity: 0.1, iridescence: 0.12, transparent: true, envMapIntensity: 0.8,
  }),
  ojo: () => new THREE.MeshPhysicalMaterial({ color: COLORES.ojo, roughness: 0.35, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.08, envMapIntensity: 0.22, transparent: true }),
  estrella: () => new THREE.MeshPhysicalMaterial({ color: COLORES.estrella, roughness: 0.3, clearcoat: 0.8, emissive: new THREE.Color(0x3a12c8), emissiveIntensity: 0.55, transparent: true }),
  plano: (color, extra = {}) => new THREE.MeshPhysicalMaterial(Object.assign({ color, roughness: 0.55, clearcoat: 0.2 }, extra)),
  brillante: (color, i = 2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(i), toneMapped: false, transparent: true }),
  aditivo: (color, i = 2, map = null) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(i), map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
};

/* Punto sobre la superficie de la cabeza (domo) */
function puntoCabeza(x, yRel) {
  const z = Math.sqrt(Math.max(0, 1 - x * x - yRel * yRel));
  const n = new THREE.Vector3(x, yRel, z).normalize();
  return { p: new THREE.Vector3(x, H0 + yRel, z), n };
}
/* Orienta un objeto para que su +Z mire hacia la normal n (sin depender del mundo) */
function orientar(obj, n, arriba = new THREE.Vector3(0, 1, 0)) {
  const m = new THREE.Matrix4(); const z = n.clone().normalize();
  const x = new THREE.Vector3().crossVectors(arriba, z).normalize(); const y = new THREE.Vector3().crossVectors(z, x);
  m.makeBasis(x, y, z); obj.quaternion.setFromRotationMatrix(m);
}
function barra(a, b, g, mat) {
  const len = a.distanceTo(b); const m = new THREE.Mesh(new RoundedBoxGeometry(g, g, len, 2, g * 0.45), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize()); return m;
}

/* ============================================================================
   BIBLIOTECA · VESTUARIOS Y ACCESORIOS
   Cada constructor recibe el rig y devuelve un Group colgado del cuerpo (o de un brazo).
   pose(P) opcional: ajusta la pose (p. ej. sostener la tableta).
   ========================================================================== */
export const VESTUARIOS = {
  navideno: { nombre: 'Navideño', crear: crearNavideno },
  halloween: { nombre: 'Halloween', crear: crearHalloween },
  gamer: { nombre: 'Tech / Gamer', crear: crearGamer },
  verano: { nombre: 'Verano', crear: crearVerano },
  geek: { nombre: 'Geek', crear: crearGeek, pose: P => { P.brazoIzq.sube += 0.7; P.brazoIzq.adelante += 1.3; } },
  deportivo: { nombre: 'Deportivo', crear: crearDeportivo },
  gafas: { nombre: 'Con gafas', crear: r => crearLentes(r, false) },
  gorra: { nombre: 'Con gorra', crear: crearGorra },
  mochila: { nombre: 'Con mochila', crear: crearMochila },
};

function crearNavideno(rig) {
  const g = new THREE.Group();
  const rojo = M.plano(0xd8203a, { sheen: 1, sheenColor: new THREE.Color(0xff6b7d), roughness: 0.7 });
  const blanco = M.plano(0xfafaff, { sheen: 1, sheenColor: new THREE.Color(0xffffff), roughness: 0.95 });
  const gorro = new THREE.Group(); gorro.position.set(0, H0 + 0.6, 0); gorro.rotation.z = 0.16; g.add(gorro);
  const cono = new THREE.ConeGeometry(0.8, 1.25, 48, 24, true); cono.translate(0, 0.62, 0);
  const pa = cono.attributes.position;
  for (let i = 0; i < pa.count; i++) { const y = pa.getY(i), k = y / 1.25; pa.setX(i, pa.getX(i) - 0.55 * k * k); pa.setY(i, y - 0.25 * k * k * k); }
  cono.computeVertexNormals();
  gorro.add(new THREE.Mesh(cono, rojo));
  const borde = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.16, 20, 64), blanco); borde.rotation.x = Math.PI / 2; gorro.add(borde);
  const bola = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), blanco); bola.position.set(-0.55, 1.0, 0); gorro.add(bola);
  const bufanda = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.13, 18, 80), rojo); bufanda.rotation.x = Math.PI / 2; bufanda.position.y = 0.08; bufanda.scale.z = 0.8; g.add(bufanda);
  const punta = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.62, 0.08, 3, 0.04), rojo); punta.position.set(0.42, -0.2, 0.98); punta.rotation.set(0.12, 0, 0.18); g.add(punta);
  for (let i = 0; i < 2; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.04, 0.085), blanco); f.position.set(0, -0.2 + i * 0.08, 0.003); punta.add(f); f.position.y = -0.18 - i * 0.07; }
  return g;
}
function crearHalloween() {
  const g = new THREE.Group();
  const naranja = M.plano(0xff7a1a, { roughness: 0.45, clearcoat: 0.5, emissive: new THREE.Color(0x5a1a00), emissiveIntensity: 0.3 });
  const sombrero = new THREE.Group(); sombrero.position.set(0, H0 + 0.66, 0); sombrero.rotation.z = -0.14; g.add(sombrero);
  const ala = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.02, 0.07, 56), M.plano(0xe8650f, { roughness: 0.5 })); sombrero.add(ala);
  const cal = new THREE.SphereGeometry(1, 48, 32); const pa = cal.attributes.position;
  for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), z = pa.getZ(i), th = Math.atan2(x, z); const f = 1 + 0.07 * Co(8 * th); pa.setX(i, x * f); pa.setZ(i, z * f); }
  cal.computeVertexNormals();
  const calabaza = new THREE.Mesh(cal, naranja); calabaza.scale.set(0.68, 0.46, 0.68); calabaza.position.y = 0.36; sombrero.add(calabaza);
  const tallo = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.22, 12), M.plano(0x2e7d32)); tallo.position.y = 0.86; tallo.rotation.z = 0.3; sombrero.add(tallo);
  const luz = M.brillante(0xffc93a, 1.6);
  for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.CircleGeometry(0.11, 3), luz); o.position.set(s * 0.2, 0.44, 0.665); o.rotation.z = Math.PI / 2 * -1 + (s > 0 ? 0 : 0); o.rotation.z = -Math.PI / 6; sombrero.add(o); }
  const boca = new THREE.Mesh(new THREE.CircleGeometry(1, 24, Math.PI, Math.PI), luz); boca.scale.set(0.26, 0.14, 1); boca.position.set(0, 0.3, 0.67); sombrero.add(boca);
  // capa
  const negro = M.plano(0x120d1c, { roughness: 0.6, sheen: 1, sheenColor: new THREE.Color(0x5a3c9c) });
  const rojo = M.plano(0xb3122e, { roughness: 0.5, side: THREE.BackSide });
  const geo = new THREE.CylinderGeometry(1.04, 1.34, 1.5, 64, 8, true, Math.PI * 0.55, Math.PI * 0.9);
  const pc = geo.attributes.position; for (let i = 0; i < pc.count; i++) { const y = pc.getY(i), x = pc.getX(i), z = pc.getZ(i); if (y < 0) { const th = Math.atan2(x, z); pc.setY(i, y - 0.06 * S(th * 5) * (-y)); } }
  geo.computeVertexNormals();
  const capa = new THREE.Group(); capa.position.y = -0.47; g.add(capa);
  capa.add(new THREE.Mesh(geo, negro)); const fo = new THREE.Mesh(geo, rojo); fo.scale.setScalar(0.995); capa.add(fo);
  const cg = new THREE.Group(); cg.rotation.y = Math.PI * 0.95; cg.position.y = 0.74; capa.add(cg);
  const cuello = new THREE.Mesh(new THREE.TorusGeometry(1.03, 0.06, 10, 64, Math.PI * 0.9), negro); cuello.rotation.x = Math.PI / 2; cg.add(cuello);
  const broche = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), naranja); broche.position.set(0, 0.24, 1.08); broche.scale.z = 0.6; g.add(broche);
  return g;
}
function crearGamer() {
  const g = new THREE.Group(); g.rotation.x = -0.12;
  const oscuro = M.plano(0x1b1630, { roughness: 0.35, clearcoat: 0.8 });
  const diadema = new THREE.Mesh(new THREE.TorusGeometry(1.03, 0.07, 14, 72, Math.PI), oscuro); diadema.position.y = H0; diadema.scale.z = 1.6; g.add(diadema);
  for (const s of [-1, 1]) {
    const c = new THREE.Group(); c.position.set(s * 1.04, H0 - 0.02, 0); g.add(c);
    const copa = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.22, 40), oscuro); copa.rotation.z = Math.PI / 2; c.add(copa);
    const ar = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.035, 10, 48), M.brillante(0xa35bff, 2.4)); ar.rotation.y = Math.PI / 2; ar.position.x = s * 0.115; c.add(ar);
    const tapa = new THREE.Mesh(new THREE.CircleGeometry(0.2, 40), M.plano(0x2a2148, { clearcoat: 1, roughness: 0.2 })); tapa.rotation.y = s * Math.PI / 2; tapa.position.x = s * 0.112; c.add(tapa);
  }
  return g;
}
function crearLentes(rig, solares) {
  const g = new THREE.Group();
  const marco = M.plano(solares ? 0x101018 : 0x0b0b10, { roughness: 0.25, clearcoat: 1 });
  const cristal = new THREE.MeshPhysicalMaterial({ color: 0x07070d, roughness: 0.05, clearcoat: 1, metalness: 0.2, iridescence: 0.4, transparent: true, opacity: 0.96 });
  const centros = [];
  for (const o of rig.ojos) {
    const a = new THREE.Group(); a.position.copy(o.anchor.position); a.quaternion.copy(o.anchor.quaternion); g.add(a);
    const w = solares ? 0.44 : 0.42, h = solares ? 0.38 : 0.46;
    if (solares) { const l = new THREE.Mesh(new THREE.ExtrudeGeometry(rectRedondo(w, h, 0.12), { depth: 0.03, bevelEnabled: false }), cristal); l.position.z = 0.13; a.add(l); }
    const sh = rectRedondo(w + 0.06, h + 0.06, 0.15); sh.holes.push(rectRedondo(w - 0.04, h - 0.04, 0.11, new THREE.Path()));
    const f = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }), marco); f.position.z = 0.13; a.add(f);
    const pc = new THREE.Vector3(0, 0, 0.15).applyQuaternion(a.quaternion).add(a.position); centros.push({ pc, a, w });
  }
  const [L, Rr] = centros;
  const iL = new THREE.Vector3(L.w / 2 + 0.03, 0, 0.15).applyQuaternion(L.a.quaternion).add(L.a.position);
  const iR = new THREE.Vector3(-Rr.w / 2 - 0.03, 0, 0.15).applyQuaternion(Rr.a.quaternion).add(Rr.a.position);
  g.add(barra(iL, iR, 0.05, marco));
  for (const c of centros) {
    const s = Math.sign(c.pc.x);
    const ext = new THREE.Vector3(s * (c.w / 2 + 0.03), 0.06, 0.15).applyQuaternion(c.a.quaternion).add(c.a.position);
    const atras = new THREE.Vector3(s * 0.92, ext.y - 0.02, -0.12);
    g.add(barra(ext, atras, 0.045, marco));
  }
  return g;
}
function crearVerano(rig) {
  const g = crearLentes(rig, true);
  const colores = [0xff8a3d, 0xffd23f, 0xff5fa2, 0xff6b3d, 0xffe066];
  const centroM = M.plano(0xffd23f, { roughness: 0.6 });
  for (let i = 0; i < 18; i++) {
    const th = i / 18 * TAU, y = 0.06 + 0.04 * S(th * 3);
    const f = new THREE.Group(); f.position.set(1.09 * S(th), y, 1.09 * Co(th)); orientar(f, new THREE.Vector3(S(th), 0.15, Co(th))); g.add(f);
    const pm = M.plano(colores[i % colores.length], { roughness: 0.55, sheen: 1, sheenColor: new THREE.Color(0xffffff) });
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + i; const p = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), pm); p.scale.set(1, 0.7, 0.45); p.position.set(Co(a) * 0.075, S(a) * 0.075, 0); p.rotation.z = a; f.add(p); }
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), centroM); c.position.z = 0.03; f.add(c);
  }
  // palmera
  const palma = new THREE.Group(); palma.position.set(0.32, H0 + 0.9, 0.05); palma.rotation.z = -0.35; g.add(palma);
  const curva = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0.04, 0.2, 0), new THREE.Vector3(0.12, 0.45, 0)]);
  palma.add(new THREE.Mesh(new THREE.TubeGeometry(curva, 16, 0.04, 8), M.plano(0x8a5a2b)));
  const hoja = M.plano(0x19c3a5, { roughness: 0.5, side: THREE.DoubleSide, emissive: new THREE.Color(0x064d40), emissiveIntensity: 0.4 });
  for (let k = 0; k < 6; k++) {
    const hg = new THREE.Group(); hg.position.set(0.12, 0.45, 0); hg.rotation.y = k / 6 * TAU; palma.add(hg);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 8), hoja); h.scale.set(1, 0.12, 0.35); h.position.x = 0.2; h.rotation.z = -0.45; hg.add(h);
  }
  return g;
}
function crearGeek(rig) {
  const g = crearLentes(rig, false);
  const tab = new THREE.Group();
  const cuerpoT = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.7, 0.07, 4, 0.04), M.plano(0x23232e, { roughness: 0.3, clearcoat: 1 })); tab.add(cuerpoT);
  const est = new THREE.Mesh(new THREE.ExtrudeGeometry(formaEstrella(0.18), { depth: 0.02, bevelEnabled: false }), M.brillante(0xb79bff, 1.4)); est.scale.setScalar(0.11); est.position.z = 0.036; tab.add(est);
  tab.position.set(-0.05, -0.5, 0.12); tab.rotation.set(1.2, -0.9, 0.3);
  rig.brazoIzq.pivote.add(tab); g.userData.extra = [tab];
  return g;
}
function crearDeportivo(rig) {
  const g = new THREE.Group();
  const marino = M.plano(0x1d2a6e, { roughness: 0.8, sheen: 1, sheenColor: new THREE.Color(0x6f86ff), side: THREE.DoubleSide });
  const blanco = M.plano(0xffffff, { roughness: 0.8, side: THREE.DoubleSide });
  const banda = new THREE.Group(); banda.position.y = H0 + 0.5; banda.rotation.set(-0.18, 0, 0.08); g.add(banda);
  banda.add(new THREE.Mesh(new THREE.CylinderGeometry(0.905, 0.94, 0.2, 64, 1, true), marino));
  for (const dy of [-0.045, 0.045]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.925, 0.928, 0.025, 64, 1, true), blanco); st.position.y = dy; banda.add(st); }
  const munq = new THREE.Group(); munq.position.y = -0.3;
  munq.add(new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.14, 24, 1, true), marino));
  for (const dy of [-0.03, 0.03]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.02, 24, 1, true), blanco); st.position.y = dy; munq.add(st); }
  rig.brazoDer.pivote.add(munq); g.userData.extra = [munq];
  return g;
}
function crearGorra() {
  const g = new THREE.Group(); g.position.y = H0 + 0.42; g.rotation.set(-0.08, 0.7, 0.05);
  const tela = M.plano(0x15131f, { roughness: 0.75, sheen: 1, sheenColor: new THREE.Color(0x4a3d80) });
  const copa = new THREE.Mesh(new THREE.SphereGeometry(0.93, 48, 20, 0, TAU, 0, Math.PI / 2), tela); copa.scale.y = 0.68; g.add(copa);
  const sh = new THREE.Shape(); sh.absellipse(0, 0, 0.72, 0.6, 0, Math.PI, false);
  const visera = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015 }), tela);
  visera.rotation.x = Math.PI / 2 - 0.12; visera.position.set(0, 0.02, 0.6); g.add(visera);
  const boton = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), tela); boton.position.y = 0.63; g.add(boton);
  const est = new THREE.Mesh(new THREE.ExtrudeGeometry(formaEstrella(0.18), { depth: 0.02, bevelEnabled: false }), M.brillante(0x9a5cff, 1.8)); est.scale.setScalar(0.12);
  est.position.set(0, 0.34, 0.8); orientar(est, new THREE.Vector3(0, 0.45, 1)); g.add(est);
  return g;
}
function crearMochila() {
  const g = new THREE.Group();
  const tela = M.plano(0x2b1f63, { roughness: 0.55, sheen: 1, sheenColor: new THREE.Color(0x8f6bff), clearcoat: 0.3 });
  const m = new THREE.Group(); m.position.set(0, -0.08, -1.02); m.rotation.x = 0.08; g.add(m);
  m.add(new THREE.Mesh(new RoundedBoxGeometry(0.92, 1.05, 0.46, 5, 0.16), tela));
  const bolsa = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.42, 0.18, 4, 0.08), tela); bolsa.position.set(0, -0.22, -0.27); m.add(bolsa);
  const tira = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.05, 0.05, 2, 0.02), M.brillante(0x9a5cff, 2.4)); tira.position.set(0, -0.05, -0.37); m.add(tira);
  const asa = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 8, 24, Math.PI), tela); asa.position.y = 0.52; m.add(asa);
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.3, 0.42, -0.8), new THREE.Vector3(s * 0.62, 0.62, -0.42), new THREE.Vector3(s * 0.86, 0.3, 0.32), new THREE.Vector3(s * 0.82, -0.2, 0.5)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 24, 0.045, 8), tela));
  }
  return g;
}

/* ============================================================================
   BIBLIOTECA · ACCIONES Y MOVIMIENTOS
   pose(u, d, P, k): u = segundos dentro de la acción, d = duración, k = u/d.
   fx(u, d, F, P, k): efectos (todos dependen solo del tiempo).
   expr: expresión por defecto (texto o función de k).
   ========================================================================== */
const brazos = (P, iz, de) => { if (iz) Object.assign(P.brazoIzq, iz); if (de) Object.assign(P.brazoDer, de); };

export const ACCIONES = {
  flotar: {
    nombre: 'Flotar', grupo: 'movimientos', dur: 4, bucle: true,
    pose(u, d, P) { P.y += 0.12 * S(u / d * TAU); P.ry += 0.18 * S(u / d * TAU * 0.5); P.rz += 0.05 * S(u / d * TAU + 1); P.velOnda = 2; },
  },
  saltar: {
    nombre: 'Saltar', grupo: 'movimientos', dur: 1.5, expr: k => (k > 0.22 && k < 0.85 ? 'feliz' : 'nfc'),
    pose(u, d, P, k) {
      const ant = ventana(k, 0, 0.26, 0.5), air = clamp((k - 0.22) / 0.55), land = ventana(k, 0.74, 0.95, 0.4);
      P.y += -0.16 * ant + (k > 0.22 && k < 0.77 ? 1.0 * 4 * air * (1 - air) : 0) - 0.12 * land;
      P.estira *= 1 - 0.2 * ant - 0.17 * land + (k > 0.22 && k < 0.77 ? 0.16 * (1 - 2 * Math.abs(air - 0.5)) * (air < 0.5 ? 1 : 0.5) : 0);
      const arriba = ventana(k, 0.2, 0.8, 0.3); brazos(P, { sube: 1.6 * arriba }, { sube: 1.6 * arriba });
      P.rz += 0.08 * S(k * TAU);
    },
  },
  girar: {
    nombre: 'Girar', grupo: 'movimientos', dur: 1.8, expr: 'feliz',
    pose(u, d, P, k) { P.ry += TAU * eio(clamp(k / 0.85)); P.y += 0.28 * S(Math.PI * clamp(k / 0.85)); P.velOnda = 5; P.rz += 0.1 * S(Math.PI * k); brazos(P, { sube: 0.9 * ventana(k, 0, 0.9) }, { sube: 0.9 * ventana(k, 0, 0.9) }); },
    fx(u, d, F, P, k) { F.anillo(k); },
  },
  acelerar: {
    nombre: 'Acelerar', grupo: 'movimientos', dur: 2, expr: 'travieso',
    pose(u, d, P, k) {
      P.anulaVista = 1; P.ry = Math.PI / 2 * 0.85;
      if (k < 0.18) { const a = eio(k / 0.18); P.x -= 0.35 * a; P.rz += 0.18 * a; P.estira *= 1 - 0.12 * a; }
      else if (k < 0.48) { const a = clamp((k - 0.18) / 0.3); P.x += lerp(-0.35, 6.5, a * a); P.rz += -0.28; P.estira *= 1.08; }
      else if (k < 0.55) { P.x += 9; }
      else { const a = eo((k - 0.55) / 0.45); P.x += lerp(-6.5, 0, a); P.rz += -0.25 * (1 - a); }
      P.velOnda = 4;
    },
    fx(u, d, F, P, k) { const i = Math.max(ventana(k, 0.2, 0.5, 0.2), ventana(k, 0.55, 0.85, 0.3)); F.lineas(u, i); },
  },
  desaparecer: {
    nombre: 'Desaparecer', grupo: 'movimientos', dur: 1.5, expr: 'guino', vistaPrevia: ['desaparecer', 'aparecer'],
    pose(u, d, P, k) { const a = eio(clamp(k / 0.8)); P.opacidad *= 1 - a; P.escala *= 1 - 0.55 * a; P.estira *= 1 + 0.35 * a; P.y += 0.3 * a; P.x -= 0.3 * a; },
    fx(u, d, F, P, k) { F.chispas('des', k, 'disuelve'); },
  },
  aparecer: {
    nombre: 'Aparecer', grupo: 'movimientos', dur: 1.4, expr: k => (k > 0.45 ? 'feliz' : 'sorprendido'),
    pose(u, d, P, k) { const a = eoBack(clamp(k / 0.55)); P.escala *= Math.max(0.001, a); P.opacidad *= clamp(k / 0.3); P.ry += (1 - eo(k / 0.6)) * -1.6; },
    fx(u, d, F, P, k) { F.chispas('apa', k, 'explota'); },
  },
  gesto: {
    nombre: 'Hacer un gesto', grupo: 'movimientos', dur: 2.2, expr: 'contento',
    pose(u, d, P, k) { const v = ventana(k, 0, 1, 0.2); brazos(P, { sube: 1.2 * v + 0.25 * S(u * 9) * v, adelante: 0.5 * v }); P.rz -= 0.1 * v; P.ry += 0.15 * v * S(u * 3); P.y += 0.05 * S(u * 6); },
  },
  saludar: {
    nombre: 'Saludar', grupo: 'movimientos', dur: 2.2, expr: 'feliz',
    pose(u, d, P, k) { const v = ventana(k, 0, 1, 0.18); brazos(P, { sube: 2.0 * v + 0.45 * S(u * 13) * v, adelante: 0.35 * v }); P.rz -= 0.12 * v + 0.04 * S(u * 13) * v; P.y += 0.06 * v; },
  },
  bailar: {
    nombre: 'Bailar', grupo: 'movimientos', dur: 2, bucle: true, expr: k => (k < 0.5 ? 'feliz' : 'guino'),
    pose(u, d, P, k) {
      const b = u * TAU * 1.0; P.y += 0.22 * Math.abs(S(b * 2)); P.rz += 0.22 * S(b); P.ry += 0.35 * S(b);
      P.estira *= 1 + 0.08 * Co(b * 4); P.x += 0.15 * S(b);
      brazos(P, { sube: 1.2 + 0.7 * S(b) }, { sube: 1.2 - 0.7 * S(b) }); P.velOnda = 4;
    },
    fx(u, d, F) { F.notas(u); },
  },
  curioso: {
    nombre: 'Curioso', grupo: 'movimientos', dur: 2.4, expr: 'curioso',
    pose(u, d, P, k) { const v = ventana(k, 0, 1, 0.2); P.rz += 0.26 * v; P.z += 0.25 * v; P.mirada.x += 0.5 * v; P.mirada.y += 0.2 * v; P.ry += 0.2 * v; },
    fx(u, d, F, P, k) { F.icono('pregunta', 'pregunta', 1.05, 1.75 + 0.06 * S(u * 4), 0.2, 0.55 * eoBack(clamp(k * 4)), ventana(k, 0.05, 1, 0.12)); },
  },
  pensativo: {
    nombre: 'Pensativo', grupo: 'movimientos', dur: 2.8, expr: 'pensativo',
    pose(u, d, P, k) { const v = ventana(k, 0, 1, 0.2); brazos(P, { sube: 1.0 * v, adelante: 1.3 * v }); P.mirada.x -= 0.4 * v; P.mirada.y += 0.4 * v; P.rz -= 0.12 * v; P.y += 0.04 * S(u * 2); },
    fx(u, d, F, P, k) { F.icono('puntos', 'puntos', -1.0, 1.7, 0.2, 0.55, ventana(k, 0.12, 1, 0.12) * (0.6 + 0.4 * S(u * 5))); },
  },
  asustado: {
    nombre: 'Asustado', grupo: 'movimientos', dur: 1.8, expr: 'asustado',
    pose(u, d, P, k) { const sal = ventana(k, 0, 0.5, 0.3); P.y += 0.35 * sal; P.z -= 0.4 * sal; P.estira *= 1 + 0.15 * sal; P.x += 0.06 * S(u * 55) * (1 - k); brazos(P, { sube: 2.0 * ventana(k, 0, 1, 0.15) }, { sube: 2.0 * ventana(k, 0, 1, 0.15) }); },
    fx(u, d, F, P, k) { F.icono('sudor1', 'gota', 1.0, 1.35 - (u * 0.5) % 0.4, 0.3, 0.28, ventana(k, 0.05, 1)); F.icono('sudor2', 'gota', -1.05, 1.15 - ((u * 0.5 + 0.2) % 0.4), 0.3, 0.22, ventana(k, 0.1, 1)); F.icono('excl', 'exclama', 0.7, 1.95, 0, 0.5, ventana(k, 0, 0.5)); },
  },
  celebrar: {
    nombre: 'Celebrar', grupo: 'movimientos', dur: 2.4, expr: 'brillo',
    pose(u, d, P, k) {
      const s1 = clamp(k / 0.35), s2 = clamp((k - 0.4) / 0.35);
      P.y += (k < 0.35 ? 1.0 * 4 * s1 * (1 - s1) : 0) + (k > 0.4 && k < 0.75 ? 0.8 * 4 * s2 * (1 - s2) : 0);
      P.ry += TAU * eio(clamp((k - 0.4) / 0.35)); brazos(P, { sube: 2.4 * ventana(k, 0, 1, 0.1) + 0.3 * S(u * 12) }, { sube: 2.4 * ventana(k, 0, 1, 0.1) - 0.3 * S(u * 12) });
      P.velOnda = 5;
    },
    fx(u, d, F, P, k) { F.confeti(u); },
  },
  zoom: {
    nombre: 'Hacer zoom', grupo: 'movimientos', dur: 1.8, expr: k => (k < 0.6 ? 'sorprendido' : 'feliz'),
    pose(u, d, P, k) { const ida = eio(clamp(k / 0.35)), vuelta = eio(clamp((k - 0.6) / 0.4)); const z = 3.6 * ida * (1 - vuelta); P.z += z; P.estira *= 1 + 0.12 * ventana(k, 0, 0.35); P.y -= 0.25 * z / 3.6; },
    fx(u, d, F, P, k) { F.lineas(u, ventana(k, 0.05, 0.4, 0.3), true); },
  },
  mirarArriba: {
    nombre: 'Mirar arriba', grupo: 'movimientos', dur: 2.2, expr: 'arriba',
    pose(u, d, P, k) { const v = ventana(k, 0, 1, 0.2); P.rx -= 0.32 * v; P.mirada.y += 0.4 * v; P.y += 0.08 * v; },
    fx(u, d, F, P, k) { F.icono('excl', 'exclama', 0.15, 2.0, 0.2, 0.55 * eoBack(clamp((k - 0.15) * 5)), ventana(k, 0.15, 0.95)); },
  },
  mirarAbajo: {
    nombre: 'Mirar abajo', grupo: 'movimientos', dur: 2.2, expr: 'abajo',
    pose(u, d, P, k) { const v = ventana(k, 0, 1, 0.2); P.rx += 0.3 * v; P.y -= 0.12 * v; P.estira *= 1 - 0.05 * v; P.velOnda = 0.8; },
  },
  llorar: {
    nombre: 'Llorar', grupo: 'movimientos', dur: 2.6, bucle: true, expr: 'llorar',
    pose(u, d, P, k) { P.y += 0.04 * S(u * 16) - 0.08; P.estira *= 1 + 0.035 * S(u * 16); P.rx += 0.12; P.velOnda = 0.8; brazos(P, { sube: 0.4 }, { sube: 0.4 }); },
    fx(u, d, F) { F.lagrimas(u); },
  },
  enojarse: {
    nombre: 'Enojarse', grupo: 'movimientos', dur: 2.2, expr: 'enojado',
    pose(u, d, P, k) { const v = ventana(k, 0, 1, 0.15); P.x += 0.07 * S(u * 48) * v; P.escala *= 1 + 0.06 * v; P.tinte = v * (0.6 + 0.4 * S(u * 10)); brazos(P, { sube: 0.9 * v + 0.2 * S(u * 30) * v }, { sube: 0.9 * v - 0.2 * S(u * 30) * v }); },
    fx(u, d, F, P, k) { F.icono('enojo', 'enojo', 0.95, 1.6, 0.3, 0.55 + 0.08 * S(u * 12), ventana(k, 0.05, 1, 0.1)); },
  },
  dormir: {
    nombre: 'Dormir', grupo: 'movimientos', dur: 4, bucle: true, expr: 'dormido',
    pose(u, d, P, k) { P.y += 0.08 * S(k * TAU) - 0.1; P.estira *= 1 + 0.04 * S(k * TAU); P.rz += 0.12; P.velOnda = 0.6; },
    fx(u, d, F) { F.zzz(u); },
  },
  turnaround: {
    nombre: 'Turnaround 360°', grupo: 'vistas', dur: 8, bucle: true,
    pose(u, d, P, k) { P.ry += TAU * k; P.anulaVista = 1; },
  },
  /* -------- interacciones -------- */
  usarNFC: {
    nombre: 'Usando NFC', grupo: 'interacciones', dur: 2.6, bucle: true, expr: 'nfc',
    pose(u, d, P) { P.anulaVista = 1; P.ry = 0.75; brazos(P, null, { sube: 0.9, adelante: 0.4 }); P.y += 0.04 * S(u * 4); },
    fx(u, d, F) { F.ondasNFC(u); },
  },
  leerQR: {
    nombre: 'Leyendo QR', grupo: 'interacciones', dur: 3, bucle: true, expr: 'nfc',
    pose(u, d, P) { P.anulaVista = 1; P.ry = 0.55; P.mirada.x = 0.45; brazos(P, null, { sube: 1.0, adelante: 0.5 }); P.x -= 0.4; },
    fx(u, d, F, P, k) { F.qr(u); },
  },
  celular: {
    nombre: 'Con su celular', grupo: 'interacciones', dur: 3, bucle: true, expr: k => (k > 0.5 && k < 0.7 ? 'feliz' : 'nfc'),
    pose(u, d, P) { P.anulaVista = 1; P.ry = 0.35; P.mirada.x = 0.35; P.mirada.y = -0.25; brazos(P, null, { sube: 1.0, adelante: 1.2 }); P.rz -= 0.05; },
    fx(u, d, F) { F.celular(u); },
  },
  tocarPantalla: {
    nombre: 'Tocando pantalla', grupo: 'interacciones', dur: 3, bucle: true, expr: 'contento',
    pose(u, d, P) { P.anulaVista = 1; P.ry = 0.6; P.x -= 0.5; P.mirada.x = 0.4; const tap = Math.max(0, S(u * TAU * 1.0)) ** 3; brazos(P, null, { sube: 1.3, adelante: 0.6 + 0.6 * tap }); },
    fx(u, d, F) { F.paneles(u); },
  },
  enviarEmoji: {
    nombre: 'Enviando emoji', grupo: 'interacciones', dur: 2.4, bucle: true, expr: 'enamorado',
    pose(u, d, P, k) { const v = ventana(k, 0, 0.7, 0.3); brazos(P, { sube: 1.7 * v, adelante: 0.4 * v }); P.rz -= 0.08 * v; },
    fx(u, d, F, P, k) { F.emoji(k); },
  },
  darLike: {
    nombre: 'Dando like', grupo: 'interacciones', dur: 2.2, bucle: true, expr: 'guino',
    pose(u, d, P, k) { const v = ventana(k, 0, 1, 0.2); brazos(P, { sube: 1.4 * v, adelante: 0.6 * v }); P.rz -= 0.1 * v; P.y += 0.05 * v; },
    fx(u, d, F, P, k) { F.like(k); },
  },
};

/* Vistas / ángulos de cámara (giro y inclinación del personaje) */
export const VISTAS = {
  frente: { nombre: 'Frente', yaw: 0, pitch: 0 },
  tresCuartos: { nombre: '3/4 frontal', yaw: 0.62, pitch: 0 },
  perfil: { nombre: 'Perfil', yaw: Math.PI / 2, pitch: 0 },
  tresCuartosTrasera: { nombre: '3/4 trasera', yaw: Math.PI * 0.78, pitch: 0 },
  espalda: { nombre: 'Espalda', yaw: Math.PI, pitch: 0 },
  lateralDer: { nombre: 'Lateral der.', yaw: -Math.PI / 2, pitch: 0 },
  superior: { nombre: 'Vista superior', yaw: 0, pitch: 0.95 },
  inferior: { nombre: 'Vista inferior', yaw: 0, pitch: -1.0 },
};

/* ============================================================================
   EFECTOS (sprites, partículas, hologramas) — deterministas
   ========================================================================== */
class Efectos {
  constructor(tapi) { this.T = tapi; this.g = new THREE.Group(); tapi.scene.add(this.g); this.c = {}; this.q = new THREE.Quaternion(); this.m4 = new THREE.Matrix4(); }
  inicio() { for (const k in this.c) this.c[k].visible = false; this.q.copy(this.T.camara.quaternion); }
  obtener(key, crear, padre = this.g) { let o = this.c[key]; if (!o) { o = crear(); this.c[key] = o; padre.add(o); } o.visible = true; return o; }
  icono(key, tipo, x, y, z, s = 0.45, op = 1) {
    const sp = this.obtener(key, () => new THREE.Sprite(new THREE.SpriteMaterial({ map: texIcono(tipo), transparent: true, depthWrite: false, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.5) })));
    sp.position.set(x, y, z); sp.scale.setScalar(Math.max(s, 1e-4)); sp.material.opacity = clamp(op); if (op <= 0.001) sp.visible = false; return sp;
  }
  instancias(key, n, geo, mat) {
    return this.obtener(key, () => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; return m; });
  }
  _set(m, i, p, q, s) { this.m4.compose(p, q, s); m.setMatrixAt(i, this.m4); }

  chispas(key, k, modo) {
    const n = 34, m = this.instancias('chispas-' + key, n, new THREE.PlaneGeometry(1, 1), M.aditivo(0xffffff, 1.6, texIcono('chispa')));
    const p = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = rnd(i, 1) * TAU, el = (rnd(i, 2) - 0.5) * 2.2, sp = 0.6 + rnd(i, 3) * 1.5, ret = rnd(i, 4) * 0.25;
      let kk = clamp((k - ret) / 0.7), r, sc;
      if (modo === 'explota') { r = sp * eo(kk); sc = 0.18 * S(Math.PI * kk) * (0.5 + rnd(i, 5)); }
      else { r = 0.3 + sp * kk; sc = 0.2 * S(Math.PI * kk) * (0.5 + rnd(i, 5)); }
      p.set(Co(a) * r - (modo === 'disuelve' ? kk * 1.2 : 0), 0.25 + el * 0.6 + (modo === 'disuelve' ? kk * 0.5 : 0), S(a) * r * 0.6);
      s.setScalar(Math.max(sc, 1e-4)); this._set(m, i, p, this.q, s);
    }
    m.instanceMatrix.needsUpdate = true;
  }
  confeti(u) {
    const n = 80; const cols = [0x9a5cff, 0x4d7cff, 0xff4fa8, 0xffd23f, 0x35e0c2, 0xffffff];
    const m = this.instancias('confeti', n, new THREE.PlaneGeometry(0.07, 0.13), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }));
    if (!m.userData.col) { for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(cols[i % cols.length]).multiplyScalar(1.3)); m.instanceColor.needsUpdate = true; m.userData.col = 1; }
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < n; i++) {
      const t = u - rnd(i, 7) * 0.3; const a = rnd(i, 1) * TAU, vh = 1.0 + rnd(i, 2) * 2.0, vy = 2.2 + rnd(i, 3) * 2.0;
      const tt = Math.max(0, t);
      p.set(Co(a) * vh * tt + 0.15 * S(tt * 6 + i), 1.0 + vy * tt - 3.2 * tt * tt, S(a) * vh * tt * 0.6);
      e.set(tt * 8 * rnd(i, 4), tt * 6 * rnd(i, 5), tt * 7); q.setFromEuler(e);
      s.setScalar(t < 0 || p.y < PISO_Y ? 1e-4 : 1); this._set(m, i, p, q, s);
    }
    m.instanceMatrix.needsUpdate = true;
  }
  lineas(u, int, radial = false) {
    const n = 16, m = this.instancias(radial ? 'lineasR' : 'lineas', n, new THREE.PlaneGeometry(1, 1), M.aditivo(0xffffff, 1.4, texIcono('linea')));
    m.material.opacity = int; m.visible = int > 0.01;
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    const P0 = this.T.root.position;
    for (let i = 0; i < n; i++) {
      const ph = (u * 2.2 + rnd(i, 1)) % 1;
      if (radial) {
        const a = rnd(i, 2) * TAU, r = 1.6 + ph * 2.5;
        p.set(Co(a) * r - P0.x, 0.2 + S(a) * r - P0.y, 0.5); q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
        s.set(0.9 + rnd(i, 3), 0.05, 1);
      } else {
        p.set(-1.6 - ph * 2.4 - rnd(i, 3) * 0.8, (rnd(i, 2) - 0.5) * 2.0 + 0.1, (rnd(i, 4) - 0.5) * 0.8);
        q.identity(); s.set(1.2 + rnd(i, 5) * 1.4, 0.045, 1);
      }
      this._set(m, i, p, q, s);
    }
    m.instanceMatrix.needsUpdate = true;
  }
  anillo(k) {
    const r = this.obtener('anillo', () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.022, 8, 120), M.aditivo(0x9a7bff, 2.2))); const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.012, 6, 120, 2.2), M.aditivo(0x6f9bff, 2)); g.add(r2); return g; });
    const v = ventana(k, 0, 0.95, 0.2); r.rotation.set(1.3, 0, k * 9); r.scale.setScalar(0.6 + 0.4 * v); r.position.y = 0.25;
    r.children.forEach(c => (c.material.opacity = v));
  }
  notas(u) {
    for (let i = 0; i < 4; i++) {
      const ph = (u * 0.6 + i * 0.25) % 1, x = (i % 2 ? 1 : -1) * (1.05 + 0.25 * S(ph * 6 + i));
      this.icono('nota' + i, 'nota', x, 1.0 + ph * 1.3, 0.2, 0.4 + 0.1 * (i % 2), S(Math.PI * ph));
    }
  }
  zzz(u) {
    for (let i = 0; i < 3; i++) { const ph = (u * 0.35 + i / 3) % 1; this.icono('z' + i, 'z', 0.75 + ph * 0.7, 1.3 + ph * 0.8, 0.1, 0.2 + ph * 0.35, S(Math.PI * ph)); }
  }
  corazones(u) {
    for (let i = 0; i < 3; i++) { const ph = (u * 0.45 + i / 3) % 1; this.icono('cor' + i, 'corazon', (i - 1) * 0.7 + 0.15 * S(ph * 7 + i), 1.4 + ph * 0.8, 0.2, 0.3 + 0.1 * S(ph * Math.PI), S(Math.PI * ph)); }
  }
  lagrimas(u) {
    const n = 22, m = this.instancias('lagrimas', n, new THREE.SphereGeometry(0.045, 10, 8), M.aditivo(0x5fb0ff, 0.75));
    const p = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const ojo = this.T.ojoPosicion(i % 2), ph = (u * 1.4 + rnd(i, 1)) % 1, lado = i % 2 ? 1 : -1;
      p.copy(ojo).sub(this.g.position); p.x += lado * (0.12 + ph * 0.55); p.y += -0.1 + ph * 0.25 - ph * ph * 1.6; p.z += 0.15;
      s.set(1, 1.4, 1).multiplyScalar(0.7 + 0.5 * S(Math.PI * ph)); this._set(m, i, p, this.q, s);
    }
    m.instanceMatrix.needsUpdate = true;
  }
  ondasNFC(u) {
    for (let i = 0; i < 4; i++) {
      const o = this.obtener('nfc' + i, () => new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, 48, 1.4), M.aditivo(0x6f9bff, 2.4)));
      const ph = (u * 0.9 + i / 4) % 1; o.position.set(1.15, 0.45, 0.4); o.rotation.set(0, 0, -0.7); o.scale.setScalar(0.25 + ph * 1.3); o.material.opacity = S(Math.PI * ph);
    }
    const n = this.icono('nfcPunto', 'brillo', 1.15, 0.45, 0.4, 0.5, 0.7 + 0.3 * S(u * 8));
    return n;
  }
  qr(u) {
    const g = this.obtener('qr', () => {
      const G = new THREE.Group();
      const c = lienzo(256, 256), x = c.getContext('2d'); const N = 25, cel = 256 / (N + 4);
      x.fillStyle = 'rgba(40,120,255,.12)'; x.fillRect(0, 0, 256, 256);
      x.fillStyle = '#7fd8ff'; x.shadowColor = '#3fa8ff'; x.shadowBlur = 6;
      const fin = (cx, cy) => { x.fillRect((cx + 2) * cel, (cy + 2) * cel, 7 * cel, 7 * cel); x.clearRect((cx + 3) * cel, (cy + 3) * cel, 5 * cel, 5 * cel); x.fillRect((cx + 4) * cel, (cy + 4) * cel, 3 * cel, 3 * cel); };
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const enF = (i < 8 && j < 8) || (i > N - 9 && j < 8) || (i < 8 && j > N - 9); if (!enF && rnd(i * 31 + j, 9) > 0.52) x.fillRect((i + 2) * cel + 1, (j + 2) * cel + 1, cel - 2, cel - 2); }
      fin(0, 0); fin(N - 7, 0); fin(0, N - 7);
      x.strokeStyle = '#7fd8ff'; x.lineWidth = 6; x.strokeRect(4, 4, 248, 248);
      G.add(new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), M.aditivo(0x9fdcff, 1.6, texDe(c))));
      const lin = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.03), M.aditivo(0x6fe3ff, 3)); lin.name = 'scan'; G.add(lin);
      return G;
    });
    g.position.set(1.85, 0.45, 0.35); g.rotation.y = -0.35; g.scale.setScalar(eoBack(clamp(u * 2.5)));
    g.getObjectByName('scan').position.y = 0.55 * S(u * 3); g.position.y += 0.05 * S(u * 2);
  }
  paneles(u) {
    const mk = (seed) => {
      const c = lienzo(256, 192), x = c.getContext('2d');
      x.fillStyle = 'rgba(60,90,255,.14)'; x.fillRect(0, 0, 256, 192);
      x.strokeStyle = '#8fb8ff'; x.lineWidth = 4; x.shadowColor = '#4d7cff'; x.shadowBlur = 10; x.strokeRect(6, 6, 244, 180);
      x.fillStyle = '#8fb8ff';
      for (let i = 0; i < 4; i++) { x.globalAlpha = 0.5 + rnd(i, seed) * 0.5; x.fillRect(22, 30 + i * 36, 60 + rnd(i, seed + 1) * 140, 12); }
      x.globalAlpha = 1; x.beginPath(); x.arc(206, 46, 18, 0, TAU); x.fill();
      return texDe(c);
    };
    const a = this.obtener('panelA', () => new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.82), M.aditivo(0xffffff, 1.3, mk(3))));
    const b = this.obtener('panelB', () => new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.68), M.aditivo(0xffffff, 1.1, mk(8))));
    a.position.set(1.6, 0.55, 0.55); a.rotation.y = -0.45; b.position.set(2.3, 0.05, 0.1); b.rotation.y = -0.55;
    const ap = eoBack(clamp(u * 2)); a.scale.setScalar(ap); b.scale.setScalar(eoBack(clamp(u * 2 - 0.3)));
    const ph = (u * 1.0 + 0.75) % 1;
    const o = this.obtener('ripple', () => new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40), M.aditivo(0xbfe0ff, 2)));
    o.position.set(1.32, 0.5, 0.82); o.rotation.y = -0.45; o.scale.setScalar(0.04 + ph * 0.16); o.material.opacity = 1 - ph;
  }
  celular(u) {
    const tel = this.obtener('celular', () => {
      const G = new THREE.Group();
      G.add(new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.64, 0.05, 4, 0.05), M.plano(0x191826, { roughness: 0.25, clearcoat: 1 })));
      const c = lienzo(128, 240), x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 240); gr.addColorStop(0, '#2b1d6e'); gr.addColorStop(1, '#4d7cff');
      x.fillStyle = gr; x.fillRect(0, 0, 128, 240); x.strokeStyle = '#fff'; x.lineWidth = 7; x.lineCap = 'round';
      x.beginPath(); x.arc(52, 110, 6, 0, TAU); x.fillStyle = '#fff'; x.fill(); for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(44, 110, 20 + i * 14, -0.7, 0.7); x.stroke(); }
      x.fillStyle = 'rgba(255,255,255,.75)'; x.fillRect(24, 170, 80, 10); x.fillRect(34, 188, 60, 8);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.57), new THREE.MeshBasicMaterial({ map: texDe(c), toneMapped: false })); p.position.z = 0.027; G.add(p);
      G.position.set(0.02, -0.46, 0.14); G.rotation.set(-0.3, -0.5, -0.1);
      return G;
    }, this.T.brazoDer.pivote);
    tel.rotation.z = -0.1 + 0.05 * S(u * 3);
  }
  emoji(k) {
    const h = this.T.manoPosicion(-1).sub(this.g.position);
    const a = clamp((k - 0.25) / 0.7);
    this.icono('emoji', 'corazon', h.x - 0.3 - a * 0.5, h.y + 0.3 + a * 1.1, h.z + 0.2, 0.25 + 0.3 * eoBack(clamp(a * 3)), k > 0.25 ? 1 - sstep(0.75, 1, a) : 0);
  }
  like(k) {
    const h = this.T.manoPosicion(-1).sub(this.g.position);
    const a = clamp((k - 0.2) / 0.6);
    this.icono('like', 'like', h.x - 0.4, h.y + 0.35 + a * 0.3, h.z + 0.2, 0.55 * eoBack(clamp(a * 3)), k > 0.2 ? 1 - sstep(0.8, 1, a) : 0);
  }
}

/* ============================================================================
   MOTOR
   ========================================================================== */
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _rojo = new THREE.Color(0.9, 0.02, 0.08);

function poseVacia() {
  return { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, estira: 1, escala: 1, ampOnda: 0.07, velOnda: 1.6,
    cola: { x: 0, y: 0, z: 0 }, brazoIzq: { sube: 0, adelante: 0 }, brazoDer: { sube: 0, adelante: 0 },
    opacidad: 1, mirada: { x: 0, y: 0 }, parpadeo: 1, anulaVista: 0, tinte: 0 };
}
function mezclar(a, b, k) {
  const o = {};
  for (const key in b) {
    const va = a[key], vb = b[key];
    if (typeof vb === 'number') o[key] = lerp(va ?? vb, vb, k);
    else if (vb && typeof vb === 'object') o[key] = mezclar(va || vb, vb, k);
    else o[key] = vb;
  }
  return o;
}

export class Tapi {
  constructor(contenedor, op = {}) {
    this.op = Object.assign({ controles: true, bloom: true, fondo: 'oscuro', vista: 'tresCuartos', accion: 'flotar', vestuario: [], autoIniciar: true }, op);
    this.cont = contenedor;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0; r.outputColorSpace = THREE.SRGBColorSpace;
    r.domElement.style.cssText = 'width:100%;height:100%;display:block;object-fit:contain;touch-action:none';
    contenedor.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.32;
    this.camara = new THREE.PerspectiveCamera(28, 1, 0.1, 100); this.camara.position.set(0, 0.35, 10.5);
    this.objetivo = new THREE.Vector3(0, 0.3, 0);
    if (this.op.controles) { this.controles = new OrbitControls(this.camara, r.domElement); this.controles.target.copy(this.objetivo); this.controles.enableDamping = true; this.controles.minDistance = 4; this.controles.maxDistance = 22; this.controles.enablePan = false; }
    this.camara.lookAt(this.objetivo);

    this._luces(); this._fondo(); this._piso(); this._rig();
    this.F = new Efectos(this);
    this._vest = {}; this.vestActivos = [];

    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camara));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.42, 0.5, 0.93);
    this.composer.addPass(this.bloomPass); this.composer.addPass(new OutputPass());

    this.tiempo = 0; this.pausado = false; this._ult = performance.now();
    this.exprFija = null; this.vistaActual = this.op.vista; this._vistaDe = VISTAS[this.op.vista]; this._vistaT0 = -10;
    this.formato = null;
    this.fondo(this.op.fondo);
    this.reproducir(this.op.accion);
    this.vestuario(this.op.vestuario);
    this._ro = new ResizeObserver(() => this._ajustar()); this._ro.observe(contenedor); this._ajustar();
    if (this.op.autoIniciar) this._bucle();
  }

  /* ----- construcción ----- */
  _luces() {
    const s = this.scene;
    const key = new THREE.DirectionalLight(0xffffff, 1.15); key.position.set(-3, 5, 6); s.add(key);
    const fill = new THREE.DirectionalLight(0xa894ff, 0.45); fill.position.set(4, 1, 5); s.add(fill);
    const r1 = new THREE.PointLight(0x7a52ff, 34); r1.position.set(-3.2, 1.6, -2.6); s.add(r1);
    const r2 = new THREE.PointLight(0x4d7cff, 26); r2.position.set(3.2, 2.2, -2.8); s.add(r2);
    const bajo = new THREE.PointLight(0x8a63ff, 9); bajo.position.set(0, -2.3, 1.6); s.add(bajo);
    this.luzTinte = new THREE.PointLight(0xff2244, 0); this.luzTinte.position.set(0, 0.5, 3); s.add(this.luzTinte);
  }
  _fondo() {
    const c = lienzo(1024, 1024), x = c.getContext('2d');
    const g = x.createRadialGradient(512, 470, 30, 512, 512, 760); g.addColorStop(0, COLORES.fondoCentro); g.addColorStop(0.55, '#0b0820'); g.addColorStop(1, COLORES.fondoBorde);
    x.fillStyle = g; x.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 140; i++) { x.fillStyle = `rgba(170,150,255,${0.08 + rnd(i, 3) * 0.35})`; x.beginPath(); x.arc(rnd(i, 1) * 1024, rnd(i, 2) * 1024, 0.6 + rnd(i, 4) * 1.4, 0, TAU); x.fill(); }
    this.texFondo = texDe(c);
  }
  _piso() {
    const c = lienzo(256, 256), x = c.getContext('2d');
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(150,110,255,0.9)'); g.addColorStop(0.35, 'rgba(110,80,255,0.35)'); g.addColorStop(1, 'rgba(80,60,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    this.brilloPiso = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), M.aditivo(0xffffff, 1, texDe(c)));
    this.brilloPiso.rotation.x = -Math.PI / 2; this.brilloPiso.position.y = PISO_Y; this.scene.add(this.brilloPiso);
    const c2 = lienzo(128, 128), y = c2.getContext('2d'); const g2 = y.createRadialGradient(64, 64, 0, 64, 64, 64); g2.addColorStop(0, 'rgba(0,0,0,0.55)'); g2.addColorStop(1, 'rgba(0,0,0,0)'); y.fillStyle = g2; y.fillRect(0, 0, 128, 128);
    this.sombra = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texDe(c2), transparent: true, depthWrite: false }));
    this.sombra.rotation.x = -Math.PI / 2; this.sombra.position.y = PISO_Y + 0.01; this.scene.add(this.sombra);
  }
  _rig() {
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: texIcono('brillo'), color: new THREE.Color(0x9a5cff), transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.halo.scale.set(4.6, 4.6, 1); this.halo.position.set(0, 0.25, -1.2); this.root.add(this.halo);
    this.gAccion = new THREE.Group(); this.root.add(this.gAccion);
    this.gVista = new THREE.Group(); this.gVista.rotation.order = 'YXZ'; this.gAccion.add(this.gVista);
    this.gCuerpo = new THREE.Group(); this.gVista.add(this.gCuerpo);
    this.gAccion.rotation.order = 'YXZ';

    this.cuerpo = new Cuerpo();
    this.matCuerpo = M.cuerpo();
    this.mallaCuerpo = new THREE.Mesh(this.cuerpo.geo, this.matCuerpo); this.gCuerpo.add(this.mallaCuerpo);
    this.matRim = materialRim(); this.gCuerpo.add(new THREE.Mesh(this.cuerpo.geo, this.matRim));

    // ojos
    this.matOjo = M.ojo();
    const geoBola = new THREE.SphereGeometry(1, 48, 32);
    const geoPant = new THREE.SphereGeometry(1, 48, 24, 0, Math.PI, 0, Math.PI);
    const uv = geoPant.attributes.uv, ps = geoPant.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) * 0.5 + 0.5, ps.getY(i) * 0.5 + 0.5);
    this.ojos = [-1, 1].map(lado => {
      const { p, n } = puntoCabeza(lado * OJO.x, OJO.y);
      const anchor = new THREE.Group(); anchor.position.copy(p).addScaledVector(n, -0.05); orientar(anchor, n); this.gCuerpo.add(anchor);
      const parp = new THREE.Group(); anchor.add(parp);
      const bola = new THREE.Mesh(geoBola, this.matOjo); bola.scale.set(OJO.w, OJO.h, OJO.d); parp.add(bola);
      const can = lienzo(256, 256), tex = texDe(can);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(1.7, 1.7, 1.7) });
      const pant = new THREE.Mesh(geoPant, mat); pant.scale.set(OJO.w * 1.004, OJO.h * 1.004, OJO.d * 1.03); pant.renderOrder = 2; parp.add(pant);
      return { lado, anchor, parp, can, ctx: can.getContext('2d'), tex, mat };
    });

    // estrella de marca
    this.matEstrella = M.estrella();
    const est = new THREE.Mesh(new THREE.ExtrudeGeometry(formaEstrella(0.17), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 3, curveSegments: 12 }), this.matEstrella);
    est.geometry.center(); est.scale.setScalar(0.25);
    const th = -1.32, ye = H0 - 0.1; const n = new THREE.Vector3(S(th), 0.05, Co(th)).normalize();
    est.position.set(S(th) * 1.005, ye, Co(th) * 1.005); orientar(est, n); this.gCuerpo.add(est); this.estrella = est;

    // brazos
    const brazo = lado => {
      const pivote = new THREE.Group(); pivote.position.set(lado * 0.97, -0.05, 0.16); this.gCuerpo.add(pivote);
      const malla = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), this.matCuerpo); malla.scale.set(0.15, 0.26, 0.15); malla.position.y = -0.21; pivote.add(malla);
      const rim = new THREE.Mesh(malla.geometry, this.matRim); malla.add(rim);
      const mano = new THREE.Object3D(); mano.position.y = -0.45; pivote.add(mano);
      return { lado, pivote, malla, mano };
    };
    this.brazoIzq = brazo(-1); this.brazoDer = brazo(1);
    this.gVestuario = new THREE.Group(); this.gCuerpo.add(this.gVestuario);
    this._emisBase = this.matCuerpo.emissive.clone();
  }

  /* ----- API pública ----- */
  get BIBLIOTECA() {
    const pick = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.nombre ?? v]));
    return { acciones: pick(ACCIONES), expresiones: { ...EXPRESIONES }, vestuarios: pick(VESTUARIOS), vistas: pick(VISTAS) };
  }
  reproducir(nombre, { bucle = true, pausa = 0.6 } = {}) {
    const a = ACCIONES[nombre]; if (!a) { console.warn('Tapi: acción desconocida', nombre); return this; }
    const pasos = (a.vistaPrevia || [nombre]).map(n => ({ accion: n }));
    return this.secuencia(pasos, { bucle, pausa: a.bucle ? 0 : pausa });
  }
  secuencia(pasos, { bucle = false, pausa = 0 } = {}) {
    let t = 0;
    this._seq = pasos.map(p => { const a = ACCIONES[p.accion] || ACCIONES.flotar; const d = p.dur ?? a.dur; const s = { ...p, a, d, t0: t }; t += d; return s; });
    if (pausa > 0) { this._seq.push({ accion: 'flotar', a: ACCIONES.flotar, d: pausa, t0: t, relleno: true }); t += pausa; }
    this._seqDur = t; this._seqBucle = bucle; this._seqInicio = this.tiempo; this.accionActual = pasos[0]?.accion;
    return this;
  }
  get duracion() { return this._seqDur; }
  expresion(nombre) { this.exprFija = nombre && EXPRESIONES[nombre] ? nombre : null; return this; }
  vestuario(lista) {
    if (!Array.isArray(lista)) lista = lista ? [lista] : [];
    lista = lista.filter(n => VESTUARIOS[n]);
    for (const n of lista) if (!this._vest[n]) { const g = VESTUARIOS[n].crear(this); this.gVestuario.add(g); this._vest[n] = g; }
    for (const n in this._vest) { const on = lista.includes(n); this._vest[n].visible = on; (this._vest[n].userData.extra || []).forEach(e => (e.visible = on)); }
    this.vestActivos = lista; return this;
  }
  vista(nombre, transicion = this.pausado ? 0 : 0.7) {
    if (!VISTAS[nombre]) return this;
    this._vistaDe = transicion > 0 ? this._vistaAhora() : VISTAS[nombre]; this.vistaActual = nombre; this._vistaT0 = this.tiempo; this._vistaDur = transicion || 0.001;
    if (this.pausado) this.renderizar(); return this;
  }
  fondo(modo) {
    this.modoFondo = modo;
    if (modo === 'transparente') { this.scene.background = null; this.renderer.setClearColor(0x000000, 0); }
    else if (modo === 'chroma') { this.scene.background = new THREE.Color(0x00ff00); }
    else { this.scene.background = this.texFondo; }
    this.brilloPiso.visible = modo === 'oscuro';
    return this;
  }
  bloom(on) { this.op.bloom = !!on; return this; }
  pausar() { this.pausado = true; return this; }
  reanudar() { this.pausado = false; this._ult = performance.now(); return this; }
  irA(seg) { this.tiempo = this._seqInicio + seg; this.renderizar(); return this; }
  /* Fija el tamaño de salida (p. ej. 1080×1920). null = tamaño del contenedor. */
  formatoSalida(w, h) { this.formato = w && h ? { w, h } : null; this._ajustar(); return this; }
  capturarPNG() { this.renderizar(); return this.renderer.domElement.toDataURL('image/png'); }
  async grabar(segundos = this.duracion, fps = 30) {
    const stream = this.renderer.domElement.captureStream(fps);
    const tipos = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'];
    const mime = tipos.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 16e6 }); const partes = [];
    rec.ondataavailable = e => e.data.size && partes.push(e.data);
    const fin = new Promise(res => (rec.onstop = res));
    this.irA(0); this.reanudar(); rec.start();
    await new Promise(r => setTimeout(r, segundos * 1000)); rec.stop(); await fin;
    return new Blob(partes, { type: mime.split(';')[0] });
  }
  destruir() { cancelAnimationFrame(this._raf); this._ro.disconnect(); this.renderer.dispose(); this.cont.removeChild(this.renderer.domElement); }

  /* ----- internos ----- */
  _ajustar() {
    const r = this.renderer;
    let w, h;
    if (this.formato) { w = this.formato.w; h = this.formato.h; r.setPixelRatio(1); }
    else { w = Math.max(1, this.cont.clientWidth); h = Math.max(1, this.cont.clientHeight); r.setPixelRatio(Math.min(devicePixelRatio, 2)); }
    r.setSize(w, h, false); this.composer.setPixelRatio(r.getPixelRatio()); this.composer.setSize(w, h);
    const asp = w / h; this.camara.aspect = asp; this.camara.updateProjectionMatrix();
    const tf = Math.tan(THREE.MathUtils.degToRad(this.camara.fov / 2));
    const dist = Math.max(5.3 / (2 * tf), 4.6 / (2 * tf * asp));
    const dir = this.camara.position.clone().sub(this.objetivo).normalize();
    this.camara.position.copy(this.objetivo).addScaledVector(dir, dist);
    if (this.controles) this.controles.update();
    this.renderizar();
  }
  _vistaAhora() {
    const v = VISTAS[this.vistaActual], d = this._vistaDe || v, k = this.tiempo < this._vistaT0 ? 1 : eio(clamp((this.tiempo - this._vistaT0) / (this._vistaDur || 0.7)));
    let dy = v.yaw - d.yaw; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU;
    return { yaw: d.yaw + dy * k, pitch: lerp(d.pitch, v.pitch, k) };
  }
  _pasoEn(t) {
    let lt = t - this._seqInicio;
    if (this._seqBucle) lt = ((lt % this._seqDur) + this._seqDur) % this._seqDur;
    else lt = clamp(lt, 0, this._seqDur - 1e-4);
    let i = this._seq.findIndex(s => lt >= s.t0 && lt < s.t0 + s.d); if (i < 0) i = this._seq.length - 1;
    return { i, paso: this._seq[i], u: lt - this._seq[i].t0 };
  }
  _poseAccion(paso, u, t) {
    const P = poseVacia(); const a = paso.a, d = paso.d, k = clamp(u / d);
    // base: flotación suave siempre presente
    P.y += 0.09 * S(t * TAU / 3.2); P.rz += 0.035 * S(t * TAU / 4.3); P.rx += 0.02 * S(t * TAU / 5.1);
    P.brazoIzq.sube += 0.06 * S(t * 2.1); P.brazoDer.sube += 0.06 * S(t * 2.1 + 1);
    P.mirada.x += 0.12 * S(t * 0.7); P.mirada.y += 0.08 * S(t * 0.9 + 1);
    a.pose(u, d, P, k);
    for (const n of (paso.vestuario ? [].concat(paso.vestuario) : this.vestActivos)) VESTUARIOS[n]?.pose?.(P);
    return P;
  }
  _pose(t) {
    const { i, paso, u } = this._pasoEn(t);
    let P = this._poseAccion(paso, u, t);
    if (u < 0.35 && this._seq.length > 1) {
      const prev = this._seq[(i - 1 + this._seq.length) % this._seq.length];
      if (i > 0 || this._seqBucle) P = mezclar(this._poseAccion(prev, prev.d + u, t), P, eio(u / 0.35));
    }
    return { P, paso, u };
  }
  ojoPosicion(i) { return this.ojos[i].anchor.getWorldPosition(new THREE.Vector3()); }
  manoPosicion(lado = 1) { return (lado < 0 ? this.brazoIzq : this.brazoDer).mano.getWorldPosition(new THREE.Vector3()); }

  _bucle() {
    this._raf = requestAnimationFrame(() => this._bucle());
    const ahora = performance.now(); const dt = Math.min(0.1, (ahora - this._ult) / 1000); this._ult = ahora;
    if (!this.pausado) this.tiempo += dt;
    if (this.controles) this.controles.update();
    this.renderizar();
  }
  renderizar() {
    if (!this._seq) return;
    const t = this.tiempo;
    const { P, paso, u } = this._pose(t);
    const atras = this._pose(t - 0.06).P;
    const k = clamp(u / paso.d);

    // transformaciones
    this.root.position.set(P.x, P.y, P.z);
    this.gAccion.rotation.set(P.rx, P.ry, P.rz);
    const V = this._vistaAhora(), anula = clamp(P.anulaVista);
    this.gVista.rotation.set(V.pitch * (1 - anula), V.yaw * (1 - anula), 0);
    const e = P.estira, sx = 1 / Math.sqrt(e);
    this.gCuerpo.scale.set(sx * P.escala, e * P.escala, sx * P.escala);
    this.root.updateMatrixWorld(true);

    // estela del faldón según la velocidad (en espacio local del cuerpo)
    _v.set(atras.x - P.x, atras.y - P.y, atras.z - P.z).multiplyScalar(1 / 0.06 * 0.11);
    _v.x += P.cola.x; _v.y += P.cola.y; _v.z += P.cola.z;
    if (_v.length() > 0.95) _v.setLength(0.95);
    this.gCuerpo.getWorldQuaternion(_q).invert(); _v.applyQuaternion(_q);
    this.cuerpo.actualizar(t * P.velOnda, P.ampOnda, _v);

    // brazos
    for (const [b, pb] of [[this.brazoIzq, P.brazoIzq], [this.brazoDer, P.brazoDer]]) {
      b.pivote.rotation.set(-pb.adelante, 0, b.lado * (0.12 + pb.sube));
      const vis = clamp(Math.abs(pb.sube) * 1.6 + Math.abs(pb.adelante));
      b.malla.scale.set(0.15, 0.26, 0.15).multiplyScalar(0.6 + 0.4 * vis);
      b.malla.position.set(-b.lado * 0.08 * (1 - vis), -0.21 + 0.06 * (1 - vis), 0);
    }

    // expresión
    let expr = this.exprFija || paso.expresion || (typeof paso.a.expr === 'function' ? paso.a.expr(k) : paso.a.expr) || 'nfc';
    if (paso.relleno && !this.exprFija) expr = 'nfc';
    let parp = 1;
    if (!OJOS_CERRADOS.has(expr)) {
      const per = expr === 'parpadeo' ? 1.1 : 3.7, ph = (t % per) / per, dur = 0.16 / per;
      if (ph < dur) parp = 1 - 0.92 * S(Math.PI * ph / dur);
    }
    for (const o of this.ojos) {
      o.parp.scale.y = parp * P.parpadeo;
      dibujarOjo(o.ctx, expr, o.lado, t, clamp(P.mirada.x, -1, 1), clamp(P.mirada.y, -1, 1)); o.tex.needsUpdate = true;
    }

    // opacidad / tinte
    const op = clamp(P.opacidad);
    this.matCuerpo.opacity = op; this.matOjo.opacity = op; this.matEstrella.opacity = op; this.matRim.uniforms.uOp.value = op;
    this.ojos.forEach(o => (o.mat.opacity = op));
    this.gCuerpo.visible = op > 0.01 && P.escala > 0.01; this.halo.material.opacity = 0.22 * op * Math.min(1, P.escala); this.halo.visible = this.modoFondo === 'oscuro';
    this.gVestuario.visible = op > 0.35;
    for (const n of this.vestActivos) (this._vest[n].userData.extra || []).forEach(e => (e.visible = op > 0.35));
    this.matCuerpo.emissive.copy(this._emisBase).lerp(_rojo, P.tinte);
    this.luzTinte.intensity = 18 * P.tinte;

    // piso
    const alt = clamp((P.y + 0.1) / 2.5);
    this.sombra.scale.set(2.3 * (1 - 0.4 * alt) * P.escala, 1.2 * (1 - 0.4 * alt) * P.escala, 1); this.sombra.position.x = P.x; this.sombra.position.z = P.z;
    this.sombra.material.opacity = (1 - alt) * op * (this.modoFondo === 'chroma' ? 0 : 1);
    this.brilloPiso.scale.set(5.5, 3.2, 1); this.brilloPiso.position.x = P.x * 0.6; this.brilloPiso.material.opacity = 0.38 + 0.06 * S(t * 2);

    // efectos
    this.F.inicio(); this.F.g.position.copy(this.root.position);
    paso.a.fx?.(u, paso.d, this.F, P, k);
    if (expr === 'dormido' && paso.a !== ACCIONES.dormir) this.F.zzz(t);
    if (expr === 'enamorado' && paso.a !== ACCIONES.enviarEmoji) this.F.corazones(t);
    if (expr === 'sorprendido' && !paso.a.fx) this.F.icono('exclS', 'exclama', 0.85, 1.6, 0.2, 0.42, 1);
    if (expr === 'llorar' && paso.a !== ACCIONES.llorar) this.F.lagrimas(t);

    // render
    const usarBloom = this.op.bloom && this.modoFondo === 'oscuro';
    if (usarBloom) this.composer.render(); else this.renderer.render(this.scene, this.camara);
  }
}

export function crearTapi(contenedor, opciones) { return new Tapi(contenedor, opciones); }
export default crearTapi;
