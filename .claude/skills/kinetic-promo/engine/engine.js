/* kinetic-promo engine v1 — motor determinista de motion graphics en Canvas 2D.
 * Cada frame es una función pura de t (segundos). K.init(story) -> K.frame(t) -> dataURL.
 * Estilos: "aurora" (claro, gradientes naranja-rosa-morado-azul, vidrio acanalado)
 *          "midnight" (oscuro, blur-focus, glow índigo, UI de producto).
 */
(function () {
  const TAU = Math.PI * 2;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const P = (t, a, d) => (d <= 0 ? (t >= a ? 1 : 0) : clamp((t - a) / d));
  const Ease = {
    linear: (t) => t,
    inCubic: (t) => t * t * t,
    outCubic: (t) => 1 - Math.pow(1 - t, 3),
    inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    outQuint: (t) => 1 - Math.pow(1 - t, 5),
    outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    inExpo: (t) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
    inOutExpo: (t) => t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2,
    outBack: (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
    // resorte críticamente sub-amortiguado; x = segundos desde inicio
    spring: (x, k = 170, c = 20) => {
      if (x <= 0) return 0;
      const w = Math.sqrt(k), z = c / (2 * w);
      if (z >= 1) return 1 - Math.exp(-w * x) * (1 + w * x);
      const wd = w * Math.sqrt(1 - z * z);
      return 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + (z * w / wd) * Math.sin(wd * x));
    },
  };
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hex(c) {
    c = c.replace('#', '');
    if (c.length === 3) c = c.split('').map((x) => x + x).join('');
    return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)];
  }
  const rgba = (c, a) => { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a})`; };
  const mix = (c1, c2, t) => { const a = hex(c1), b = hex(c2); return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`; };

  // ---------- estado ----------
  let W, H, M, u, CV, CTX, story, theme, IMG = {}, scenes = [], cueList = [], total = 0;
  const pool = {};
  function buf(name, w = W, h = H) {
    w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
    let c = pool[name];
    if (!c || c.width !== w || c.height !== h) { c = pool[name] = document.createElement('canvas'); c.width = w; c.height = h; }
    const x = c.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none';
    x.clearRect(0, 0, w, h);
    return [c, x];
  }

  const THEMES = {
    aurora: {
      dark: false, bg: '#FFFFFF', fg: '#0B0B0F', muted: '#CDCDD3', sub: '#8A8A93',
      grad: ['#FF5E1A', '#FF3D6E', '#C04DFF', '#6E8BFF'], accent: '#FF3D6E', ok: '#34C759',
      font: '"Inter Display", "Inter", "DM Sans", sans-serif', weight: 600, track: -0.035,
    },
    midnight: {
      dark: true, bg: '#050506', fg: '#F2F2F5', muted: '#5C5C66', sub: '#8B8B96',
      grad: ['#5E6AD2', '#8B5CF6', '#3B82F6', '#A5B4FC'], accent: '#5E6AD2', ok: '#4ADE80',
      card: '#121216', stroke: '#26262D',
      font: '"Inter", "Inter Display", sans-serif', weight: 500, track: -0.02,
    },
  };

  // ---------- helpers de dibujo ----------
  function fontStr(size, weight, family) { return `${weight || theme.weight} ${size}px ${family || theme.font}`; }
  function setFont(x, size, weight, family, track) {
    x.font = fontStr(size, weight, family);
    x.letterSpacing = `${(track ?? theme.track) * size}px`; x.wordSpacing = `${size * 0.09}px`;
  }
  function measure(text, size, weight, family, track) {
    const [, x] = buf('_m', 4, 4); setFont(x, size, weight, family, track); return x.measureText(text).width;
  }
  function fitSize(text, weight, maxW, maxSize, family) {
    const w = measure(text, 100, weight, family); return Math.min(maxSize, (maxW / w) * 100);
  }
  function layout(text, size, weight, family, track) {
    const [, x] = buf('_m', 4, 4); setFont(x, size, weight, family, track);
    const out = []; let prev = 0;
    for (let i = 0; i < text.length; i++) {
      const wNext = x.measureText(text.slice(0, i + 1)).width;
      out.push({ ch: text[i], x: prev, w: wNext - prev }); prev = wNext;
    }
    return { chars: out, width: prev };
  }
  function rrect(x, X, Y, w, h, r) {
    r = Math.min(r, w / 2, h / 2); x.beginPath(); x.roundRect(X, Y, w, h, r);
  }
  function bg(x, color) { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = color; x.fillRect(0, 0, W, H); x.restore(); }
  function glow(x, cx, cy, rx, ry, color, a) {
    x.save(); x.translate(cx, cy); x.scale(1, ry / rx);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, rgba(color, a)); g.addColorStop(1, rgba(color, 0));
    x.fillStyle = g; x.fillRect(-rx, -rx, rx * 2, rx * 2); x.restore();
  }
  // malla de gradiente animada (blobs radiales a baja resolución => blur gratis)
  function mesh(x, w, h, cols, t, seed = 1, speed = 1) {
    const lw = Math.max(8, Math.round(w / 10)), lh = Math.max(8, Math.round(h / 10));
    const [c, g] = buf('mesh' + seed + '_' + lw + 'x' + lh, lw, lh);
    g.fillStyle = cols[0]; g.fillRect(0, 0, lw, lh);
    const r = rng(seed * 997);
    cols.concat(cols.slice(0, 2)).forEach((col, i) => {
      const a = r() * TAU, b = r() * TAU, sp = (0.35 + r() * 0.5) * speed;
      const px = (0.5 + 0.45 * Math.sin(t * sp + a)) * lw, py = (0.5 + 0.45 * Math.cos(t * sp * 0.8 + b)) * lh;
      const rad = Math.max(lw, lh) * (0.35 + 0.35 * r());
      const gr = g.createRadialGradient(px, py, 0, px, py, rad);
      gr.addColorStop(0, rgba(col, 0.95)); gr.addColorStop(1, rgba(col, 0));
      g.fillStyle = gr; g.fillRect(0, 0, lw, lh);
    });
    x.save(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); x.restore();
  }
  // vidrio acanalado (fluted / reeded glass): cada franja re-muestrea una región más ancha (mag>1)
  function fluted(x, src, dx, dy, o = {}) {
    const w = src.width, h = src.height, sw = o.sw || w / (o.n || 8), mag = o.mag ?? 1.7;
    const [tc, t] = buf('flute_' + (o.slot || 'a'), w, h);
    const r = rng(o.seed || 11);
    const ph = ((o.phase || 0) % 1 + 1) % 1;
    for (let L = -sw * (1 + ph); L < w + sw; L += sw) {
      const c = L + sw / 2, srcW = sw * mag, jy = (o.jitter || 0) * (r() - 0.5) * h;
      // ventana de muestreo siempre dentro de la fuente (evita huecos en los bordes)
      const sW = Math.min(srcW, w), sx = clamp(c - sW / 2, 0, w - sW);
      t.drawImage(src, sx, 0, sW, h, L, jy, sw + 0.75, h);
    }
    if (o.shine) { // brillo especular por franja
      t.globalCompositeOperation = 'source-atop';
      for (let L = -sw * (1 + ph); L < w + sw; L += sw) {
        const g = t.createLinearGradient(L, 0, L + sw, 0);
        g.addColorStop(0, `rgba(255,255,255,${o.shine})`); g.addColorStop(0.35, 'rgba(255,255,255,0)');
        g.addColorStop(0.85, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${o.shine * 0.5})`);
        t.fillStyle = g; t.fillRect(L, 0, sw, h);
      }
      t.globalCompositeOperation = 'source-over';
    }
    x.drawImage(tc, dx, dy);
  }
  // texto con relleno de malla de gradiente
  function gradText(slot, text, size, o = {}) {
    const weight = o.weight || 700, pad = size * 0.25;
    const lay = layout(text, size, weight, o.family, o.track);
    const [c, g] = buf('gt_' + slot, lay.width + pad * 2, size * 1.45);
    setFont(g, size, weight, o.family, o.track); g.textBaseline = 'alphabetic'; g.fillStyle = '#000';
    g.fillText(text, pad, size * 1.08);
    g.globalCompositeOperation = 'source-in';
    const cols = o.cols || theme.grad;
    if (o.rim === false) { mesh(g, c.width, c.height, cols, o.t || 0, o.seed || 3, 1.4); return { c, lay, pad, base: size * 1.08 }; }
    // borde frío (azul/morado) + interior cálido erosionado = el "glow interno" de la referencia
    const cool = g.createLinearGradient(0, 0, c.width, c.height);
    cool.addColorStop(0, '#A9BCFF'); cool.addColorStop(0.3, cols[3] || '#6E8BFF'); cool.addColorStop(0.6, cols[2] || '#C04DFF'); cool.addColorStop(1, '#8FA6FF');
    g.fillStyle = cool; g.fillRect(0, 0, c.width, c.height);
    const [wc, w] = buf('gtw_' + slot, c.width, c.height);
    setFont(w, size, weight, o.family, o.track); w.textBaseline = 'alphabetic'; w.fillStyle = '#000'; w.fillText(text, pad, size * 1.08);
    w.globalCompositeOperation = 'destination-out'; w.lineJoin = 'round'; w.lineWidth = size * (o.rimW || 0.075); w.strokeStyle = '#000'; w.strokeText(text, pad, size * 1.08);
    w.globalCompositeOperation = 'source-in'; mesh(w, c.width, c.height, [cols[1], cols[0], cols[1], '#FF8A3D'], o.t || 0, o.seed || 3, 1.4);
    g.globalCompositeOperation = 'source-atop'; g.filter = `blur(${size * 0.035}px)`; g.drawImage(wc, 0, 0); g.drawImage(wc, 0, 0); g.filter = 'none';
    return { c, lay, pad, base: size * 1.08 };
  }
  function txt(x, text, cx, cy, size, o = {}) {
    x.save(); setFont(x, size, o.weight, o.family, o.track); x.textAlign = o.align || 'center'; x.textBaseline = 'middle';
    x.globalAlpha *= o.alpha ?? 1; if (o.blur > 0.3) x.filter = `blur(${o.blur}px)`;
    x.fillStyle = o.color || theme.fg; x.fillText(text, cx, cy); x.restore();
  }
  // texto que aparece carácter por carácter con blur (estilo "blur focus")
  function blurChars(x, text, cx, cy, size, lt, o = {}) {
    const lay = layout(text, size, o.weight, o.family, o.track);
    const x0 = o.align === 'left' ? cx : cx - lay.width / 2;
    const st = o.stagger ?? 0.035, d = o.d ?? 0.35, b = o.blur ?? size * 0.35;
    x.save(); setFont(x, size, o.weight, o.family, o.track); x.textBaseline = 'middle'; x.textAlign = 'left';
    lay.chars.forEach((c, i) => {
      const p = Ease.outCubic(P(lt, (o.start || 0) + i * st, d));
      if (p <= 0) return;
      x.save(); x.globalAlpha *= p * (o.alpha ?? 1);
      const bl = (1 - p) * b; if (bl > 0.3) x.filter = `blur(${bl}px)`;
      x.fillStyle = o.color || theme.fg;
      x.fillText(c.ch, x0 + c.x + (1 - p) * (o.dx || 0), cy + (1 - p) * (o.dy || 0));
      x.restore();
    });
    x.restore();
    return lay.width;
  }
  function drawCover(x, img, X, Y, w, h, r) {
    x.save(); rrect(x, X, Y, w, h, r); x.clip();
    const s = Math.max(w / img.width, h / img.height), iw = img.width * s, ih = img.height * s;
    x.drawImage(img, X + (w - iw) / 2, Y + (h - ih) / 2, iw, ih); x.restore();
  }
  function placeholder(x, X, Y, w, h, r, seed, t, cols) {
    x.save(); rrect(x, X, Y, w, h, r); x.clip(); x.translate(X, Y);
    mesh(x, w, h, cols || theme.grad, t * 0.3, seed, 0.6); x.restore();
  }
  function cardImage(x, i, X, Y, w, h, r, t) {
    const list = story.brand.images || [];
    const img = list.length ? IMG['img' + (i % list.length)] : null;
    if (img) drawCover(x, img, X, Y, w, h, r);
    else {
      const cols = [theme.grad[i % 4], theme.grad[(i + 1) % 4], '#FFD3B5', theme.grad[(i + 2) % 4]];
      placeholder(x, X, Y, w, h, r, 30 + i, t, cols);
    }
  }
  function cursor(x, X, Y, s, press = 0) {
    x.save(); x.translate(X, Y); const k = s * (1 - press * 0.12); x.scale(k, k);
    x.beginPath(); x.moveTo(0, 0); x.lineTo(0, 17); x.lineTo(4.2, 13); x.lineTo(7, 19.5); x.lineTo(9.6, 18.4);
    x.lineTo(6.9, 12.2); x.lineTo(12.4, 12.2); x.closePath();
    x.fillStyle = theme.dark ? '#000' : '#000'; x.strokeStyle = '#fff'; x.lineWidth = 1.3; x.lineJoin = 'round';
    x.shadowColor = 'rgba(0,0,0,0.35)'; x.shadowBlur = 4; x.fill(); x.shadowBlur = 0; x.stroke(); x.restore();
  }
  function iconTile(x, i, cx, cy, s, o = {}) {
    const icons = story.brand.icons || [];
    const img = icons.length ? IMG['ico' + (i % icons.length)] : null;
    x.save(); x.translate(cx, cy);
    const r = s * 0.24;
    if (theme.dark) { x.save(); x.shadowColor = 'rgba(200,205,255,0.35)'; x.shadowBlur = s * 0.5; rrect(x, -s / 2, -s / 2, s, s, r); x.fillStyle = '#222228'; x.fill(); x.restore(); const gg = x.createLinearGradient(0, -s / 2, 0, s / 2); gg.addColorStop(0, '#3A3A42'); gg.addColorStop(1, '#1C1C22'); rrect(x, -s / 2, -s / 2, s, s, r); x.fillStyle = gg; x.fill(); x.strokeStyle = 'rgba(255,255,255,0.18)'; x.lineWidth = Math.max(1, s * 0.03); x.stroke(); }
    else { x.shadowColor = 'rgba(40,20,80,0.18)'; x.shadowBlur = s * 0.25; x.shadowOffsetY = s * 0.08; rrect(x, -s / 2, -s / 2, s, s, r); x.fillStyle = '#fff'; x.fill(); x.shadowColor = 'transparent'; }
    if (img) { const k = s * 0.62; x.drawImage(img, -k / 2, -k / 2, k, k); }
    else {
      const pal = ['#FF5E1A', '#FF3D6E', '#C04DFF', '#6E8BFF', '#22C55E', '#06B6D4', '#F59E0B'];
      const c = pal[(i * 3) % pal.length], k = s * 0.36; x.fillStyle = c;
      const shape = i % 4;
      if (shape === 0) { x.beginPath(); x.arc(0, 0, k * 0.8, 0, TAU); x.fill(); }
      else if (shape === 1) { rrect(x, -k, -k, k * 2, k * 2, k * 0.5); x.fill(); }
      else if (shape === 2) { x.beginPath(); x.moveTo(0, -k); x.lineTo(k, k * 0.8); x.lineTo(-k, k * 0.8); x.closePath(); x.fill(); }
      else { for (let j = 0; j < 3; j++) { x.beginPath(); x.arc((j - 1) * k * 0.75, 0, k * 0.32, 0, TAU); x.fill(); } }
    }
    x.restore();
  }
  function chip(x, label, cx, cy, s, i) {
    setFont(x, s, 500); const w = x.measureText(label).width + s * 2.4, h = s * 1.9;
    x.save(); x.shadowColor = theme.dark ? 'transparent' : 'rgba(0,0,0,0.12)'; x.shadowBlur = s * 0.6; rrect(x, cx - w / 2, cy - h / 2, w, h, h / 2); x.fillStyle = theme.dark ? '#18181D' : '#F6F6F8'; x.fill(); x.shadowColor = 'transparent';
    x.fillStyle = ['#FF3D6E', '#FF5E1A', '#6E8BFF', '#22C55E'][i % 4]; rrect(x, cx - w / 2 + s * 0.6, cy - s * 0.38, s * 0.76, s * 0.76, s * 0.18); x.fill();
    x.fillStyle = theme.dark ? '#C9C9D1' : '#55555E'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(label, cx - w / 2 + s * 1.6, cy + s * 0.04); x.restore();
  }
  function floorGlow(x, a = 1) {
    glow(x, W * 0.5, H * 1.02, W * 0.9, M * 0.42, theme.accent, 0.55 * a);
    glow(x, W * 0.2, H * 0.98, W * 0.5, M * 0.25, '#8B5CF6', 0.25 * a);
  }
  function uiLines(x, X, Y, w, h, seed, dark) {
    const r = rng(seed); let y = Y + h * 0.08;
    x.save();
    while (y < Y + h * 0.92) {
      const lw = w * (0.35 + r() * 0.5);
      x.fillStyle = dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
      rrect(x, X + w * 0.07, y, lw, h * 0.035, h * 0.02); x.fill(); y += h * 0.085;
    }
    x.restore();
  }

  // ---------- escenas ----------
  // Cada escena: draw(x, lt, s) en tiempo local; sfx(s) -> cues locales. s.dur ya calculada.
  const SC = {};

  // A1. Palabra gigante con gradiente que sube por letras y entra/sale por vidrio acanalado
  SC.fluteWord = {
    sfx: (s) => [{ t: 0.05, type: 'blipUp' }, { t: s.dur - 0.5, type: 'whoosh' }],
    draw(x, lt, s) {
      bg(x, theme.bg); const D = s.dur;
      const size = fitSize(s.text, 700, W * 0.92, M * (s.size || 0.62));
      const g = gradText('fw', s.text, size, { t: lt + 2, seed: 5 });
      const [rc, r] = buf('fwr', g.c.width, g.c.height);
      g.lay.chars.forEach((c, i) => {
        const p = Ease.outExpo(P(lt, 0.02 + i * 0.07, 0.75));
        const oy = (1 - p) * g.c.height * 0.85;
        r.drawImage(g.c, g.pad + c.x - 2, 0, c.w + 4, g.c.height, g.pad + c.x - 2, oy, c.w + 4, g.c.height);
      });
      const pin = Ease.outCubic(P(lt, 0, 1.0)), pout = Ease.inCubic(P(lt, D - 0.6, 0.6));
      const mag = lerp(2.0, 1, pin) + pout * 2.2;
      x.save(); x.globalAlpha = 1 - P(lt, D - 0.2, 0.2);
      const dx = (W - rc.width) / 2, dy = (H - rc.height) / 2;
      if (mag > 1.01) fluted(x, rc, dx, dy, { sw: size * 0.38, mag, phase: lt * 0.35, jitter: pout * 0.22, seed: 3, slot: 'fw' });
      else x.drawImage(rc, dx, dy);
      x.restore();
    },
  };

  // A2. Blob borroso tras vidrio acanalado que se condensa en una píldora con texto
  SC.glassPill = {
    sfx: (s) => {
      const out = [{ t: 0, type: 'swell' }];
      (s.words || []).forEach((w, i) => out.push({ t: (i * s.dur * 0.8) / s.words.length, type: i ? 'blip' : 'blipUp' }));
      out.push({ t: s.dur - 0.35, type: 'pop' }); return out;
    },
    draw(x, lt, s) {
      bg(x, theme.bg); const D = s.dur, words = s.words || ['Hello'];
      const ts = M * 0.13; const wi = Math.min(words.length - 1, Math.floor((lt / (D * 0.8)) * words.length));
      const tw = measure(words[wi], ts, 600) + ts * 1.6;
      const m = Ease.inOutCubic(P(lt, D * 0.45, 0.55));
      const out = Ease.inExpo(P(lt, D - 0.45, 0.45));
      let bw = lerp(M * 0.95, tw, m), bh = lerp(M * 0.6, ts * 1.9, m);
      bw = lerp(bw, bh * 0.5, out); bh = lerp(bh, bh * 0.5, out);
      const blur = lerp(M * 0.055, 0, m), rad = lerp(M * 0.3, bh / 2, m);
      const [sc, g] = buf('gp');
      if (blur > 0.5) g.filter = `blur(${blur}px)`;
      g.fillStyle = '#000'; rrect(g, W / 2 - bw / 2, H / 2 - bh / 2, bw, bh, rad); g.fill(); g.filter = 'none';
      g.globalCompositeOperation = 'source-in'; mesh(g, W, H, [theme.grad[3], theme.grad[2], theme.grad[3]], lt, 8, 1.2);
      const [ic, ii] = buf('gpI'); const iw = bw * 0.78, ih = bh * 0.7;
      ii.filter = `blur(${blur * 0.8 + bh * 0.08}px)`; ii.fillStyle = '#000'; rrect(ii, W / 2 - iw / 2, H / 2 - ih / 2, iw, ih, Math.min(rad, ih / 2)); ii.fill(); ii.filter = 'none';
      ii.globalCompositeOperation = 'source-in'; mesh(ii, W, H, [theme.grad[1], theme.grad[0], theme.grad[1]], lt * 1.5, 9, 1.2);
      g.globalCompositeOperation = 'source-atop'; g.drawImage(ic, 0, 0);
      if (out > 0) { g.fillStyle = rgba('#FF5E1A', out); g.fillRect(0, 0, W, H); }
      fluted(x, sc, 0, 0, { sw: Math.max(bw / 5.2, M * 0.04), mag: lerp(1.9, 1.5, m), phase: lt * 0.4, shine: 0.1, slot: 'gp' });
      // texto: cada palabra entra letra a letra con blur, la anterior sale con blur
      const seg = (D * 0.8) / words.length, wl = lt - wi * seg;
      x.save(); x.globalAlpha = 1 - P(lt, D - 0.45, 0.2);
      blurChars(x, words[wi], W / 2, H / 2, ts, wl, { color: '#fff', stagger: 0.04, d: 0.3, weight: 600 });
      x.restore();
    },
  };

  // A3. Hero: fondo aurora vertical acanalado + titular + producto/imagen + íconos flotantes
  SC.hero = {
    sfx: (s) => [{ t: 0, type: 'sub' }, { t: 0.1, type: 'shimmer' }, { t: s.dur - 0.45, type: 'whoosh' }],
    draw(x, lt, s) {
      const D = s.dur; bg(x, '#FF3D6E');
      const [bc, b] = buf('herobg');
      const lg = b.createLinearGradient(0, 0, 0, H);
      lg.addColorStop(0, '#FF5E1A'); lg.addColorStop(0.28, '#FF3D6E'); lg.addColorStop(0.55, '#B455FF');
      lg.addColorStop(0.75, '#6E8BFF'); lg.addColorStop(0.95, '#FFFFFF');
      b.fillStyle = lg; b.fillRect(0, 0, W, H);
      b.globalAlpha = 0.5; mesh(b, W, H, ['#FF5E1A', '#FF3D6E', '#6E8BFF'], lt, 21, 0.8); b.globalAlpha = 1;
      fluted(x, bc, 0, 0, { sw: M * 0.12, mag: 2.4, phase: lt * 0.12, shine: 0.12, slot: 'hero' });
      // salida: el blanco sube desde abajo
      // íconos flotantes (detrás y delante del producto)
      const r = rng(77), N = 10, items = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU + r() * 0.5, rad = 0.3 + r() * 0.16;
        items.push({ i, x: W / 2 + Math.cos(a) * W * rad * 1.1, y: H * 0.58 + Math.sin(a) * H * rad * 0.62, z: r(), ph: r() * TAU });
      }
      const drawIcons = (front) => items.filter((it) => (it.z > 0.55) === front).forEach((it) => {
        const p = Ease.outBack(P(lt, 0.15 + it.i * 0.04, 0.5));
        if (p <= 0) return;
        const s0 = M * (0.06 + it.z * 0.06) * p;
        x.save(); if (!front) x.filter = `blur(${(1 - it.z) * M * 0.006}px)`;
        iconTile(x, it.i, it.x + Math.sin(lt * 0.8 + it.ph) * M * 0.012, it.y + Math.cos(lt * 0.7 + it.ph) * M * 0.015 - lt * M * 0.01 * it.z, s0);
        x.restore();
      });
      drawIcons(false);
      // producto
      const pp = Ease.outQuint(P(lt, 0.1, 0.9)), py = lerp(H * 0.12, 0, pp);
      const pw = Math.min(W * 0.5, H * 0.32), ph = pw * 2.05, px = W / 2 - pw / 2, pY = H * 0.6 - ph / 2 + py;
      x.save(); x.globalAlpha = pp;
      x.shadowColor = 'rgba(60,0,80,0.35)'; x.shadowBlur = M * 0.06; x.shadowOffsetY = M * 0.03;
      const prod = story.brand.product ? IMG.product : null;
      if (prod) { const k = Math.min(W * 0.62 / prod.width, H * 0.55 / prod.height); x.drawImage(prod, W / 2 - prod.width * k / 2, H * 0.6 - prod.height * k / 2 + py, prod.width * k, prod.height * k); }
      else {
        rrect(x, px, pY, pw, ph, pw * 0.16); x.fillStyle = '#111'; x.fill(); x.shadowColor = 'transparent';
        rrect(x, px + pw * 0.04, pY + pw * 0.04, pw * 0.92, ph - pw * 0.08, pw * 0.13); x.fillStyle = '#FAFAFC'; x.fill();
        uiLines(x, px + pw * 0.04, pY + pw * 0.2, pw * 0.92, ph * 0.75, 4, false);
        rrect(x, px + pw * 0.36, pY + pw * 0.07, pw * 0.28, pw * 0.07, pw * 0.04); x.fillStyle = '#111'; x.fill();
      }
      x.restore();
      drawIcons(true);
      // titular blanco que sube letra a letra
      const ts = fitSize(s.text, 700, W * 0.86, M * 0.16);
      const lay = layout(s.text, ts, 700); const x0 = W / 2 - lay.width / 2, ty = H > W ? H * 0.2 : H * 0.17;
      x.save(); setFont(x, ts, 700); x.textBaseline = 'middle'; x.fillStyle = '#fff';
      x.shadowColor = 'rgba(120,0,60,0.25)'; x.shadowBlur = M * 0.02;
      lay.chars.forEach((c, i) => {
        const p = Ease.outExpo(P(lt, 0.05 + i * 0.03, 0.6));
        x.globalAlpha = p; x.fillText(c.ch, x0 + c.x, ty + (1 - p) * ts * 0.6);
      });
      x.restore();
      const out = Ease.inOutCubic(P(lt, D - 0.45, 0.45));
      if (out > 0) {
        const g = x.createLinearGradient(0, H * (1.3 - out * 1.6), 0, H * (1.6 - out * 1.6));
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.35, '#fff'); g.addColorStop(1, '#fff');
        x.save(); x.fillStyle = g; x.fillRect(-W, -H, W * 3, H * 3); x.restore();
      }
    },
  };

  // A4. Ráfaga de tarjetas/fotos desde el centro + titular que cambia de palabra
  SC.cardBurst = {
    sfx: (s) => {
      const o = [{ t: 0, type: 'burst' }];
      (s.words || []).forEach((w, i) => i && o.push({ t: (i * s.dur * 0.85) / s.words.length, type: 'blip' }));
      o.push({ t: s.dur - 0.45, type: 'whooshRev' }); return o;
    },
    draw(x, lt, s) {
      bg(x, theme.bg); const D = s.dur, N = s.count || 12, r = rng(9);
      const pout = Ease.inExpo(P(lt, D - 0.45, 0.45));
      const cards = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU + (r() - 0.5) * 0.5, k = 0.8 + r() * 0.25;
        cards.push({ i, tx: W / 2 + Math.cos(a) * W * 0.4 * k, ty: H / 2 + Math.sin(a) * H * 0.36 * k, sz: M * (0.19 + r() * 0.1), rot: (r() - 0.5) * 0.12, ph: r() * TAU, sq: r() > 0.5 });
      }
      cards.forEach((c) => {
        const p = Ease.outExpo(P(lt, c.i * 0.022, 0.9));
        const q = 1 - pout;
        const cx = lerp(W / 2 + (c.tx - W / 2) * 0.12, c.tx, p * q) + Math.sin(lt * 0.5 + c.ph) * M * 0.008;
        const cy = lerp(H / 2 + (c.ty - H / 2) * 0.12, c.ty, p * q) + Math.cos(lt * 0.45 + c.ph) * M * 0.008;
        const sc = lerp(0.5, 1, p) * lerp(1, 0.55, pout), w = c.sz * sc, h = c.sz * sc * (c.sq ? 1 : 1.25);
        x.save(); x.globalAlpha = P(lt, c.i * 0.022, 0.15); x.translate(cx, cy); x.rotate(c.rot * (1 - p * 0.6));
        x.shadowColor = 'rgba(0,0,0,0.12)'; x.shadowBlur = M * 0.02; x.shadowOffsetY = M * 0.01;
        rrect(x, -w / 2, -h / 2, w, h, w * 0.1); x.fillStyle = '#fff'; x.fill(); x.shadowColor = 'transparent';
        cardImage(x, c.i, -w / 2, -h / 2, w, h, w * 0.1, lt);
        const tint = 1 - Ease.outCubic(P(lt, 0.25 + c.i * 0.02, 0.4));
        if (tint > 0) { x.globalAlpha *= tint * 0.9; placeholder(x, -w / 2, -h / 2, w, h, w * 0.1, 50 + c.i, lt, theme.grad); }
        x.restore();
      });
      // etiquetas
      (s.tags || []).forEach((tag, i) => {
        const a = (i / (s.tags.length)) * TAU + 0.4, p = Ease.outCubic(P(lt, 0.5 + i * 0.05, 0.5)) * (1 - pout);
        x.save(); x.globalAlpha = p * 0.9; chip(x, tag, W / 2 + Math.cos(a) * W * 0.3, H / 2 + Math.sin(a) * H * 0.27, M * 0.018, i); x.restore();
      });
      const words = s.words || [''], seg = (D * 0.85) / words.length, wi = Math.min(words.length - 1, Math.floor(lt / seg));
      const ts = fitSize(words[wi], 600, W * 0.6, M * 0.14);
      x.save(); x.globalAlpha = 1 - pout;
      blurChars(x, words[wi], W / 2, H / 2, ts, lt - wi * seg, { stagger: 0.025, d: 0.3, blur: ts * 0.3, weight: 600 });
      x.restore();
    },
  };

  // A5. Orbe/esfera con gradiente interno y chips orbitando en 3D
  SC.orb = {
    sfx: (s) => [{ t: 0, type: 'whooshRev' }, { t: 0.15, type: 'swell' }, { t: s.dur - 0.4, type: 'whoosh' }],
    draw(x, lt, s) {
      bg(x, theme.bg); const D = s.dur, R = M * 0.36;
      const pin = Ease.outBack(P(lt, 0, 0.7), 1.2), pout = Ease.inExpo(P(lt, D - 0.4, 0.4));
      const sc = lerp(0.2, 1, pin) * lerp(1, 1.8, pout), cx = W / 2, cy = H / 2;
      const chips = s.chips || ['Trends', 'Ads', 'Email', 'SEO', 'Social', 'Reviews', 'Leads', 'Insights'];
      const pos = chips.map((label, i) => {
        const a = (i / chips.length) * TAU + lt * 0.35;
        return { label, i, a, x: cx + Math.cos(a) * Math.min(R * 1.75 * sc, W * 0.4), y: cy + Math.sin(a) * R * 0.55 * sc + Math.cos(a) * R * 0.25, z: Math.sin(a) };
      });
      const drawChips = (front) => pos.filter((p) => (p.z > 0) === front).forEach((p) => {
        const a = P(lt, 0.3 + p.i * 0.05, 0.4) * (1 - pout);
        x.save(); x.globalAlpha = a * lerp(0.45, 1, (p.z + 1) / 2);
        if (!front) x.filter = `blur(${(1 - (p.z + 1) / 2) * M * 0.004}px)`;
        chip(x, p.label, p.x, p.y, M * 0.024 * lerp(0.8, 1.1, (p.z + 1) / 2), p.i); x.restore();
      });
      drawChips(false);
      const rr = R * sc, [oc, o] = buf('orb', rr * 2.4, rr * 2.4), c0 = rr * 1.2;
      o.save(); o.beginPath(); o.arc(c0, c0, rr, 0, TAU); o.clip();
      const base = o.createRadialGradient(c0 - rr * 0.3, c0 - rr * 0.35, rr * 0.1, c0, c0, rr);
      base.addColorStop(0, '#FFFFFF'); base.addColorStop(0.55, '#DCE4FF'); base.addColorStop(1, '#8FA6FF'); o.fillStyle = base; o.fillRect(0, 0, oc.width, oc.height);
      o.filter = `blur(${rr * 0.07}px)`;
      const blobs = [['#FF3D6E', 0.4, 0.6, 0.55], ['#FF5E1A', 0.35, 2.2, 0.42], ['#6E8BFF', 0.45, 3.8, 0.5], ['#C04DFF', 0.3, 5.0, 0.35], ['#FF5E1A', 0.5, 4.4, 0.3]];
      blobs.forEach(([col, d, a0, rs], k) => {
        const a = a0 + lt * (0.5 + k * 0.1);
        o.fillStyle = col; o.globalAlpha = 0.85; o.beginPath(); o.arc(c0 + Math.cos(a) * rr * d * 1.6, c0 + Math.sin(a) * rr * d * 1.6, rr * rs, 0, TAU); o.fill();
      });
      o.globalAlpha = 0.95; o.strokeStyle = '#FFFFFF'; o.lineWidth = rr * 0.32; o.lineCap = 'round';
      o.beginPath(); const ba = lt * 0.6; o.ellipse(c0, c0, rr * 0.95, rr * 0.35, -0.5 + Math.sin(ba) * 0.2, Math.PI * 0.95, Math.PI * 1.9); o.stroke();
      o.filter = 'none'; o.globalAlpha = 1;
      const rim = o.createRadialGradient(c0, c0, rr * 0.72, c0, c0, rr);
      rim.addColorStop(0, 'rgba(255,255,255,0)'); rim.addColorStop(0.92, 'rgba(255,255,255,0.15)'); rim.addColorStop(1, 'rgba(210,220,255,0.8)'); o.fillStyle = rim; o.fillRect(0, 0, oc.width, oc.height);
      const hl = o.createRadialGradient(c0 - rr * 0.4, c0 - rr * 0.45, 0, c0 - rr * 0.4, c0 - rr * 0.45, rr * 0.5);
      hl.addColorStop(0, 'rgba(255,255,255,0.9)'); hl.addColorStop(1, 'rgba(255,255,255,0)'); o.fillStyle = hl; o.fillRect(0, 0, oc.width, oc.height);
      o.restore();
      x.save(); x.globalAlpha = P(lt, 0, 0.2) * (1 - pout);
      glow(x, cx, cy + rr * 0.15, rr * 1.4, rr * 1.4, '#B9C6FF', 0.35);
      x.drawImage(oc, cx - c0, cy - c0); x.restore();
      drawChips(true);
      if (s.text) { x.save(); x.globalAlpha = 1 - pout; blurChars(x, s.text, cx, cy + R * 1.45, M * 0.05, lt - 0.4, { weight: 600 }); x.restore(); }
    },
  };

  // A6. Palabra en gradiente ("Meet") -> logo/marca en negro
  SC.wordmark = {
    sfx: (s) => [{ t: 0, type: 'sub' }, { t: s.dur * 0.45, type: 'shimmer' }],
    draw(x, lt, s) {
      bg(x, theme.bg); const D = s.dur, sw = D * 0.45;
      const p1 = P(lt, 0, 0.45), o1 = P(lt, sw - 0.15, 0.25);
      if (o1 < 1) {
        const size = fitSize(s.text || 'Meet', 700, W * 0.7, M * 0.24);
        const g = gradText('wm', s.text || 'Meet', size, { t: lt * 2, seed: 12 });
        x.save(); x.globalAlpha = Ease.outCubic(p1) * (1 - o1); const k = lerp(1.15, 1, Ease.outExpo(p1)) * lerp(1, 0.94, o1);
        x.filter = `blur(${(1 - Ease.outCubic(p1)) * M * 0.02 + o1 * M * 0.02}px)`;
        x.translate(W / 2, H / 2); x.scale(k, k); x.drawImage(g.c, -g.c.width / 2, -g.c.height * 0.55); x.restore();
      }
      if (lt > sw - 0.15) {
        const p = Ease.outCubic(P(lt, sw - 0.1, 0.5)); const name = story.brand.name;
        x.save(); x.globalAlpha = p; x.filter = `blur(${(1 - p) * M * 0.02}px)`;
        const logo = IMG.logo, ts = fitSize(name, 700, W * 0.84, M * 0.17);
        const lw = logo ? ts * 1.2 * (logo.width / logo.height) : 0, gap = logo ? ts * 0.3 : 0;
        const tw = measure(name, ts, 700), x0 = W / 2 - (lw + gap + tw) / 2;
        if (logo) x.drawImage(logo, x0, H / 2 - ts * 0.6, lw, ts * 1.2);
        txt(x, name, x0 + lw + gap, H / 2, ts, { weight: 700, align: 'left' });
        x.restore();
      }
    },
  };

  // A7. Barra de búsqueda gigante sobre aurora: tipeo + zoom out
  SC.searchType = {
    sfx: (s) => {
      const o = [{ t: 0, type: 'whooshRev' }]; const n = s.text.length, t0 = 0.25, cps = s.cps || 12;
      for (let i = 0; i < n; i++) o.push({ t: t0 + i / cps, type: 'type' });
      o.push({ t: t0 + n / cps + 0.15, type: 'click' }); o.push({ t: s.dur - 0.5, type: 'whoosh' }); return o;
    },
    draw(x, lt, s) {
      const D = s.dur, [bc, b] = buf('stbg');
      b.fillStyle = '#FF3D6E'; b.fillRect(0, 0, W, H);
      mesh(b, W, H, ['#FF5E1A', '#FF3D6E', '#C04DFF', '#6E8BFF', '#FFFFFF'], lt * 0.8, 33, 1);
      const zo = Ease.inOutExpo(P(lt, D * 0.62, 0.8));
      fluted(x, bc, 0, 0, { sw: M * lerp(0.22, 0.12, zo), mag: 1.8, phase: lt * 0.08, shine: 0.08, slot: 'st' });
      const k = lerp(1, 0.48, zo);
      x.save(); x.translate(W / 2, H / 2); x.scale(k, k);
      const ph = M * 0.34;
      const pwF = W * 0.94;
      rrect(x, -pwF / 2, -ph / 2, pwF, ph, ph / 2); x.fillStyle = 'rgba(255,255,255,0.2)'; x.fill();
      x.strokeStyle = 'rgba(255,255,255,0.45)'; x.lineWidth = M * 0.003; x.stroke();
      const cps = s.cps || 12, n = Math.floor(clamp((lt - 0.25) * cps, 0, s.text.length));
      const shown = s.text.slice(0, n), ts = ph * 0.46;
      setFont(x, ts, 500); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'left';
      const tx = -pwF / 2 + ph * 0.5; x.fillText(shown, tx, 0);
      const cw = x.measureText(shown).width;
      const typing = n < s.text.length; if (typing || Math.floor(lt * 2.2) % 2 === 0) x.fillRect(tx + cw + ts * 0.08, -ts * 0.6, ts * 0.07, ts * 1.2);
      const bp = Ease.outBack(P(lt, 0.25 + s.text.length / cps + 0.1, 0.4));
      if (bp > 0) {
        const br = ph * 0.32 * bp; x.beginPath(); x.arc(pwF / 2 - ph * 0.5, 0, br, 0, TAU); x.fillStyle = '#6E8BFF'; x.fill();
        x.strokeStyle = '#fff'; x.lineWidth = ph * 0.04; x.lineCap = 'round'; x.beginPath();
        x.moveTo(pwF / 2 - ph * 0.5, br * 0.45); x.lineTo(pwF / 2 - ph * 0.5, -br * 0.45);
        x.moveTo(pwF / 2 - ph * 0.5 - br * 0.35, -br * 0.1); x.lineTo(pwF / 2 - ph * 0.5, -br * 0.45); x.lineTo(pwF / 2 - ph * 0.5 + br * 0.35, -br * 0.1); x.stroke();
      }
      x.restore();
    },
  };

  // A8. Lista de features con punto activo + panel con borde de gradiente que sube
  SC.featureList = {
    sfx: (s) => (s.items || []).map((_, i) => ({ t: (i * s.dur) / s.items.length, type: i ? 'tick' : 'whooshRev' })).concat((s.items || []).map((_, i) => ({ t: (i * s.dur) / s.items.length + 0.05, type: 'swish' }))),
    draw(x, lt, s) {
      bg(x, theme.bg); const D = s.dur, items = s.items, n = items.length, step = D / n;
      const vertical = H > W, ts = M * (vertical ? 0.11 : 0.125), gap = ts * 1.1;
      const lx = vertical ? W * 0.12 : W * 0.08, ly = vertical ? H * 0.2 : H / 2 - ((n - 1) * gap) / 2;
      const ai = Math.min(n - 1, Math.floor(lt / step)), al = lt - ai * step;
      const dotPos = ai - 1 + Ease.spring(al, 220, 22);
      items.forEach((it, i) => {
        const pin = Ease.outExpo(P(lt, i * 0.05, 0.6));
        const act = clamp(1 - Math.abs(dotPos - i));
        x.save(); x.globalAlpha = pin;
        txt(x, it, lx + (1 - pin) * ts, ly + i * gap, ts, { align: 'left', color: mix(theme.muted, theme.fg, act), weight: 500 });
        x.restore();
      });
      const dy = ly + Math.max(0, dotPos) * gap, dr = ts * 0.13;
      const dg = x.createRadialGradient(lx - ts * 0.45, dy, 0, lx - ts * 0.45, dy, dr * 1.6);
      dg.addColorStop(0, '#FF3D6E'); dg.addColorStop(0.6, '#C04DFF'); dg.addColorStop(1, 'rgba(192,77,255,0)');
      x.fillStyle = dg; x.beginPath(); x.arc(lx - ts * 0.45, dy, dr * 1.6, 0, TAU); x.fill();
      // panel
      const pw = vertical ? W * 0.76 : W * 0.4, ph = vertical ? H * 0.42 : H * 0.72;
      const px = vertical ? W / 2 - pw / 2 : W * 0.54, py = vertical ? H * 0.5 : H / 2 - ph / 2;
      [ai - 1, ai].forEach((k) => {
        if (k < 0) return;
        const l = lt - k * step; const pin = Ease.outExpo(P(l, 0, 0.7)), pout = Ease.inOutCubic(P(l, step, 0.5));
        if (pout >= 1) return;
        const oy = (1 - pin) * H * 0.6 - pout * H * 0.75;
        x.save(); x.translate(0, oy);
        { const e = M * 0.045; const [gc, gx] = buf('pglow', pw + e * 4, ph + e * 4); gx.filter = `blur(${e * 0.7}px)`; gx.fillStyle = '#000'; rrect(gx, e, e, pw + e * 2, ph + e * 2, M * 0.06); gx.fill(); gx.filter = 'none'; gx.globalCompositeOperation = 'source-in'; mesh(gx, gc.width, gc.height, theme.grad, lt, 60 + k, 1); x.drawImage(gc, px - e * 2, py - e * 2); }
        rrect(x, px, py, pw, ph, M * 0.035); x.fillStyle = '#fff'; x.shadowColor = 'rgba(0,0,0,0.08)'; x.shadowBlur = M * 0.02; x.fill(); x.shadowColor = 'transparent';
        const panels = story.brand.images || [];
        if (panels.length) cardImage(x, k, px + pw * 0.06, py + ph * 0.22, pw * 0.88, ph * 0.72, M * 0.02, lt);
        else placeholder(x, px + pw * 0.06, py + ph * 0.22, pw * 0.88, ph * 0.72, M * 0.02, 70 + k, lt, [theme.grad[k % 4], '#FFE2D1', theme.grad[(k + 2) % 4]]);
        uiLines(x, px, py, pw, ph * 0.22, k + 3, false);
        x.restore();
      });
    },
  };

  // A9. Muro de tarjetas en movimiento + label con toggle que se activa
  SC.toggleWall = {
    sfx: (s) => [{ t: 0, type: 'whooshRev' }, { t: 0.6, type: 'toggle' }],
    draw(x, lt, s) {
      bg(x, theme.bg); const cs = M * 0.2, gap = cs * 0.12;
      const rows = Math.ceil(H / (cs + gap)) + 2, cols = Math.ceil(W / (cs + gap)) + 3;
      for (let r = 0; r < rows; r++) {
        const dir = r % 2 ? 1 : -1, off = ((lt * M * 0.06 * dir) % (cs + gap)) - (cs + gap);
        for (let c = 0; c < cols; c++) {
          const X = off + c * (cs + gap), Y = -cs * 0.5 + r * (cs + gap);
          cardImage(x, r * 7 + c, X, Y, cs, cs, cs * 0.08, lt);
        }
      }
      const label = s.text || 'Autopilot', ts = M * 0.11, tw = measure(label, ts, 600);
      const bw = tw + ts * 4.4, bh = ts * 2.6, p = Ease.outBack(P(lt, 0, 0.5));
      x.save(); x.translate(W / 2, H / 2); x.scale(p, p);
      x.shadowColor = 'rgba(0,0,0,0.2)'; x.shadowBlur = M * 0.05; rrect(x, -bw / 2, -bh / 2, bw, bh, bh * 0.3); x.fillStyle = '#fff'; x.fill(); x.shadowColor = 'transparent';
      txt(x, label, -bw / 2 + ts * 0.8, 0, ts, { align: 'left', weight: 600 });
      const on = Ease.spring(lt - 0.6, 260, 20), tW = ts * 1.9, tH = ts * 1.1, tx = bw / 2 - ts * 0.8 - tW;
      rrect(x, tx, -tH / 2, tW, tH, tH / 2); x.fillStyle = mix('#E5E5EA', theme.ok, clamp(on)); x.fill();
      x.beginPath(); x.arc(tx + tH / 2 + (tW - tH) * on, 0, tH * 0.42, 0, TAU); x.fillStyle = '#fff'; x.shadowColor = 'rgba(0,0,0,0.2)'; x.shadowBlur = ts * 0.15; x.fill();
      x.restore();
    },
  };

  // A10. Rueda/lista vertical que hace scroll con item activo
  SC.wheel = {
    sfx: (s) => { const o = []; const st = s.step || 0.45; for (let t = 0.2; t < s.dur - 0.2; t += st) o.push({ t, type: 'tick' }); return o; },
    draw(x, lt, s) {
      bg(x, theme.bg); const items = s.items, st = s.step || 0.45, ts = M * 0.1, gap = ts * 1.28;
      const k = Math.floor(lt / st), pos = k + Ease.spring(lt - k * st, 300, 26) - 1 + 1;
      const n = items.length, cx = H > W ? W * 0.14 : W * 0.3;
      for (let j = -6; j <= 6; j++) {
        const idx = Math.floor(pos) + j, d = idx - pos + (pos % 1 === 0 ? 0 : 0);
        const dd = idx - pos; const y = H / 2 + dd * gap; const a = clamp(1 - Math.abs(dd) * 0.15);
        if (a <= 0) continue; const it = items[((idx % n) + n) % n];
        x.save(); x.globalAlpha = a; txt(x, it, cx, y, ts * (1 - Math.abs(dd) * 0.03), { align: 'left', color: mix(theme.fg, '#A9A9B2', clamp(Math.abs(dd) * 1.5)), weight: 500 }); x.restore();
      }
      glow(x, cx - ts * 0.55, H / 2, ts * 0.22, ts * 0.22, '#FF3D6E', 1);
      const p = P(lt, 0, 0.3); if (p < 1) { x.save(); x.globalAlpha = 1 - p; bg(x, theme.bg); x.restore(); }
    },
  };

  // A11. Contador tipo odómetro + barras con gradiente
  SC.counter = {
    sfx: (s) => { const o = [{ t: 0, type: 'whooshRev' }]; for (let t = 0.25; t < s.dur * 0.75; t += 0.07) o.push({ t, type: 'tick', gain: 0.5 }); o.push({ t: s.dur * 0.78, type: 'pop' }); return o; },
    draw(x, lt, s) {
      bg(x, theme.bg); const D = s.dur, N = 10, r = rng(4);
      for (let i = 0; i < N; i++) {
        const p = Ease.outExpo(P(lt, 0.1 + i * 0.05, 1.0)), hgt = H * (0.15 + (i / N) * 0.5 + r() * 0.08) * p;
        const bw = W / N, X = i * bw + bw * 0.08, Y = H - hgt;
        const g = x.createLinearGradient(0, Y, 0, H); g.addColorStop(0, '#6E8BFF'); g.addColorStop(0.3, '#C04DFF'); g.addColorStop(0.6, '#FF3D6E'); g.addColorStop(1, '#FF5E1A');
        x.save(); x.filter = `blur(${M * 0.012}px)`; rrect(x, X, Y, bw * 0.9, hgt + 10, bw * 0.12); x.fillStyle = g; x.fill(); x.restore();
      }
      const v = lerp(s.from ?? 0, s.to ?? 100, Ease.outExpo(P(lt, 0.15, D * 0.7)));
      const str = (s.prefix || '') + Math.round(v).toLocaleString('en-US').replace(/,/g, ' ') + (s.suffix || '');
      const ts = fitSize((s.prefix || '') + Math.round(s.to).toLocaleString('en-US') + (s.suffix || ''), 800, W * 0.9, M * 0.3);
      const pin = Ease.outExpo(P(lt, 0, 0.5));
      x.save(); x.globalAlpha = pin; x.filter = `blur(${(1 - pin) * M * 0.02}px)`;
      txt(x, str, W / 2, H * 0.4, ts, { weight: 800, track: -0.04, color: mix('#C04DFF', theme.fg, P(lt, 0.3, 0.5)) }); x.restore();
      if (s.caption) { x.save(); x.globalAlpha = P(lt, 0.6, 0.4); txt(x, s.caption, W / 2, H * 0.4 + ts * 0.85, M * 0.035, { color: theme.sub, weight: 500 }); x.restore(); }
    },
  };

  // A12. Título con palabras + íconos insertados entre ellas
  SC.iconTitle = {
    sfx: (s) => (s.words || []).map((w, i) => ({ t: 0.1 + i * 0.35, type: i % 2 ? 'blipDown' : 'blipUp' })).concat((s.words || []).slice(1).map((w, i) => ({ t: 0.6 + i * 0.35, type: 'pop' }))),
    draw(x, lt, s) {
      bg(x, theme.bg); const words = s.words, ts = fitSize(words.join('  ') + '    ', 600, W * 0.88, M * 0.1);
      const icS = ts * 0.95, gap = ts * 0.3;
      const ws = words.map((w) => measure(w, ts, 600)); const total = ws.reduce((a, b) => a + b, 0) + (words.length - 1) * (icS + gap * 2);
      let X = W / 2 - total / 2;
      words.forEach((w, i) => {
        const p = Ease.outExpo(P(lt, 0.1 + i * 0.35, 0.6));
        x.save(); x.globalAlpha = p; x.filter = `blur(${(1 - p) * ts * 0.25}px)`;
        txt(x, w, X + (1 - p) * ts * 0.4, H / 2, ts, { align: 'left', weight: 600, color: mix(theme.grad[(i + 1) % 4], theme.fg, P(lt, 0.4 + i * 0.35, 0.5)) });
        x.restore(); X += ws[i];
        if (i < words.length - 1) {
          const q = Ease.outBack(P(lt, 0.6 + i * 0.35, 0.45), 2.2);
          if (q > 0) iconTile(x, i + 2, X + gap + icS / 2, H / 2, icS * q);
          X += icS + gap * 2;
        }
      });
    },
  };

  // A13. Cierre: logo/nombre + URL que se escribe
  SC.endCard = {
    sfx: (s) => { const o = [{ t: 0, type: 'sub' }, { t: 0.05, type: 'shimmer' }]; const u2 = s.url || ''; for (let i = 0; i < u2.length; i++) o.push({ t: 0.6 + i * 0.06, type: 'type', gain: 0.6 }); return o; },
    draw(x, lt, s) {
      bg(x, theme.bg); const name = s.text || story.brand.name, ts = fitSize(name, 700, W * 0.84, M * 0.15), logo = IMG.logo;
      const p = Ease.outCubic(P(lt, 0, 0.5));
      x.save(); x.globalAlpha = p; x.filter = `blur(${(1 - p) * M * 0.02}px)`;
      if (logo) { const lh = ts * 1.6, lw = lh * logo.width / logo.height; x.drawImage(logo, W / 2 - lw / 2, H / 2 - ts * 1.9, lw, lh); }
      txt(x, name, W / 2, H / 2, ts, { weight: 700, color: theme.fg }); x.restore();
      if (s.url) { const n = Math.floor(clamp((lt - 0.6) / 0.06, 0, s.url.length)); txt(x, s.url.slice(0, n), W / 2, H / 2 + ts * 1.1, ts * 0.55, { color: theme.sub, weight: 500 }); }
    },
  };

  // ---------- escenas modo oscuro ("midnight") ----------
  // D1. Título blur-focus con fantasma gigante detrás
  SC.blurTitle = {
    sfx: (s) => [{ t: 0, type: 'swell' }, { t: 0.1, type: 'blip', gain: 0.5 }],
    draw(x, lt, s) {
      bg(x, theme.bg); const D = s.dur, ts = fitSize(s.text, theme.weight, W * 0.7, M * (s.size || 0.06));
      const pout = Ease.inCubic(P(lt, D - 0.35, 0.35));
      const gs = fitSize(s.text, 700, W * 1.25, M * 0.4);
      x.save(); x.globalAlpha = 0.09 * P(lt, 0, 0.6) * (1 - pout); x.filter = `blur(${M * 0.012}px)`;
      txt(x, s.text, W / 2 + (lt - D / 2) * M * 0.02, H / 2, gs, { weight: 700, color: theme.fg }); x.restore();
      x.save(); x.globalAlpha = 1 - pout; if (pout > 0) x.filter = `blur(${pout * ts * 0.5}px)`;
      blurChars(x, s.text, W / 2, H / 2, ts, lt, { start: 0.1, stagger: 0.04, d: 0.45, blur: ts * 0.5, color: theme.fg }); x.restore();
      if (s.glow) floorGlow(x, P(lt, 0, 1));
    },
  };

  // D2. Íconos orbitando alrededor del texto con profundidad; luego convergen
  SC.iconRing = {
    sfx: (s) => [{ t: 0, type: 'swell' }, { t: s.dur * 0.5 - 0.2, type: 'whooshRev' }, { t: s.dur * 0.5, type: 'sub' }],
    draw(x, lt, s) {
      bg(x, theme.bg); const D = s.dur, half = D * 0.5, N = s.count || 12, r = rng(5);
      const conv = Ease.inOutExpo(P(lt, half - 0.25, 0.7));
      const pout = Ease.inCubic(P(lt, D - 0.35, 0.35));
      const its = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU + lt * 0.25 + r() * 0.2, k = 0.85 + r() * 0.3;
        const z = Math.sin(a);
        let X = W / 2 + Math.cos(a) * W * 0.36 * k, Y = H / 2 + z * M * 0.2 * k;
        const tgtX = W / 2 + (r() - 0.5) * W * 0.5, tgtY = H / 2 + (r() - 0.5) * M * 0.35;
        X = lerp(X, tgtX, conv); Y = lerp(Y, tgtY, conv);
        its.push({ i, X, Y, z: lerp(z, (r() - 0.3) * 2, conv), d: i * 0.05 });
      }
      its.sort((a, b) => a.z - b.z);
      const drawIt = (it) => {
        const p = Ease.outBack(P(lt, it.d, 0.5)); if (p <= 0) return;
        const depth = (it.z + 1) / 2, sz = M * lerp(0.06, 0.11, depth) * p;
        x.save(); x.globalAlpha = lerp(0.35, 1, depth) * (1 - pout);
        const bl = (1 - depth) * M * 0.008 + Math.abs(it.z) * conv * M * 0.004; if (bl > 0.4) x.filter = `blur(${bl}px)`;
        iconTile(x, it.i, it.X, it.Y, sz); x.restore();
      };
      its.filter((i) => i.z < 0.3).forEach(drawIt);
      const t1 = s.text || 'comes from everywhere.', t2 = s.text2 || 'Connected.';
      const ts1 = fitSize(t1, 500, W * 0.6, M * 0.065), ts2 = fitSize(t2, 600, W * 0.7, M * 0.13);
      const o1 = P(lt, half - 0.3, 0.3);
      if (o1 < 1) { x.save(); x.globalAlpha = 1 - o1; if (o1 > 0) x.filter = `blur(${o1 * ts1 * 0.6}px)`; blurChars(x, t1, W / 2, H / 2, ts1, lt - 0.2, { stagger: 0.035 }); x.restore(); }
      if (lt > half - 0.1) { x.save(); x.globalAlpha = 1 - pout; if (pout > 0) x.filter = `blur(${pout * ts2 * 0.4}px)`; blurChars(x, t2, W / 2, H / 2, ts2, lt - half, { stagger: 0.05, d: 0.5, weight: 600 }); x.restore(); }
      its.filter((i) => i.z >= 0.3).forEach(drawIt);
    },
  };

  // D3. Pila de tarjetas (tickets/notificaciones) en perspectiva + cursor
  SC.cardStack = {
    sfx: (s) => (s.items || []).map((_, i) => ({ t: 0.15 + i * (s.step || 0.4), type: 'swish' })).concat([{ t: 0, type: 'whooshRev' }]),
    draw(x, lt, s) {
      bg(x, theme.bg); floorGlow(x, P(lt, 0, 0.8)); const items = s.items, st = s.step || 0.4, D = s.dur;
      const cw = Math.min(W * 0.88, M * 1.15), ch = M * 0.19, gap = ch * 1.16;
      const arrived = (lt - 0.15) / st, scroll = Math.max(0, arrived - (H > W ? 4.2 : 3)) * gap;
      const pout = Ease.inCubic(P(lt, D - 0.35, 0.35));
      x.save(); x.globalAlpha = 1 - pout; x.translate(W / 2, H * 0.36); x.transform(1, -0.05, 0.06, 1, 0, 0);
      items.forEach((it, i) => {
        const p = Ease.outExpo(P(lt, 0.15 + i * st, 0.7)); if (p <= 0) return;
        const y = i * gap - scroll + (1 - p) * H * 0.35, depth = clamp(1 - Math.abs(y - gap) / (H * 0.9));
        x.save(); x.globalAlpha *= p * lerp(0.3, 1, depth); x.translate(0, y); const k = lerp(0.92, 1, depth); x.scale(k, k);
        rrect(x, -cw / 2, -ch / 2, cw, ch, ch * 0.18); x.fillStyle = theme.card; x.fill(); x.strokeStyle = theme.stroke; x.lineWidth = Math.max(1, M * 0.0015); x.stroke();
        rrect(x, -cw / 2 + ch * 0.25, -ch * 0.2, ch * 0.4, ch * 0.4, ch * 0.08); x.strokeStyle = '#6B6B75'; x.stroke();
        txt(x, it.title || it, -cw / 2 + ch * 0.9, -ch * 0.13, ch * 0.22, { align: 'left', color: theme.fg, weight: 500 });
        if (it.sub) txt(x, it.sub, -cw / 2 + ch * 0.9, ch * 0.18, ch * 0.16, { align: 'left', color: theme.sub, weight: 400 });
        txt(x, '+', cw / 2 - ch * 0.35, 0, ch * 0.22, { color: theme.muted });
        x.restore();
      });
      x.restore();
      const last = clamp(Math.floor(arrived), 0, items.length - 1);
      const cy = H * 0.36 + Math.min(last, H > W ? 4.2 : 3) * gap * 0.98 + ch * 0.1;
      const cxp = W / 2 + cw * 0.18 + Math.sin(lt * 2) * M * 0.01;
      x.save(); x.globalAlpha = P(lt, 0.3, 0.3) * (1 - pout); cursor(x, cxp, cy, M * 0.0048); x.restore();
    },
  };

  // D4. Texto gigante tecleado con cámara que lo sigue -> zoom out a un input
  SC.bigType = {
    sfx: (s) => { const o = []; const n = s.text.length, cut = s.bigChars || Math.min(n, 9), cps1 = 8, t1 = 0.4 + cut / cps1, cps2 = 30;
      for (let i = 0; i < cut; i++) o.push({ t: 0.4 + i / cps1, type: 'type' });
      o.push({ t: t1, type: 'whoosh' });
      for (let i = cut; i < n; i += 2) o.push({ t: t1 + 0.35 + (i - cut) / cps2, type: 'type', gain: 0.5 }); return o; },
    draw(x, lt, s) {
      bg(x, theme.bg); floorGlow(x, 0.8); const n = s.text.length, cut = s.bigChars || Math.min(n, 9), cps1 = 8, t1 = 0.4 + cut / cps1, cps2 = 30;
      const z = Ease.inOutExpo(P(lt, t1 - 0.1, 0.6));
      // fase 1: gigante
      if (z < 1) {
        const ts = M * 0.24, k = Math.floor(clamp((lt - 0.4) * cps1, 0, cut)), shown = s.text.slice(0, k);
        const w = measure(shown, ts, 500), camX = Math.max(0, w - W * 0.55);
        x.save(); x.globalAlpha = 1 - z; x.translate(W / 2, H / 2); x.scale(lerp(1, 0.15, z), lerp(1, 0.15, z));
        const blur = (k > 0 && k < cut) ? M * 0.002 : 0; if (blur) x.filter = `blur(${blur}px)`;
        txt(x, shown, -W * 0.38 - camX, 0, ts, { align: 'left', weight: 500 });
        if (Math.floor(lt * 2.4) % 2 === 0 || k < cut) { x.fillStyle = '#fff'; x.fillRect(-W * 0.38 - camX + w + ts * 0.06, -ts * 0.55, ts * 0.05, ts * 1.1); }
        x.restore();
      }
      if (z > 0) {
        const bw = Math.min(W * 0.86, M * 1.2), bh = M * 0.26, ts = M * 0.042;
        x.save(); x.globalAlpha = z; x.translate(W / 2, H / 2); const k2 = lerp(2.2, 1, z); x.scale(k2, k2);
        rrect(x, -bw / 2, -bh / 2, bw, bh, M * 0.02); x.fillStyle = '#121216'; x.fill(); x.strokeStyle = theme.stroke; x.lineWidth = 1.5; x.stroke();
        const k = Math.floor(clamp(cut + (lt - t1 - 0.35) * cps2, cut, n)); const shown = s.text.slice(0, k);
        setFont(x, ts, 400); x.fillStyle = theme.fg; x.textBaseline = 'top'; x.textAlign = 'left';
        const words = shown.split(' '); let line = '', ly = -bh / 2 + ts * 0.9, lines = [];
        words.forEach((wd) => { const tst = line ? line + ' ' + wd : wd; if (x.measureText(tst).width > bw - ts * 2.5) { lines.push(line); line = wd; } else line = tst; });
        lines.push(line); lines.slice(0, 3).forEach((l, i) => x.fillText(l, -bw / 2 + ts, ly + i * ts * 1.4));
        x.beginPath(); x.arc(bw / 2 - ts * 1.3, bh / 2 - ts * 1.3, ts * 0.65, 0, TAU); x.fillStyle = theme.accent; x.fill();
        x.restore();
      }
    },
  };

  // D5. Botón circular + cursor que hace click (press + anillo de pulso)
  SC.clickButton = {
    sfx: (s) => [{ t: 0.1, type: 'swish' }, { t: 0.75, type: 'click' }, { t: 0.78, type: 'pop' }],
    draw(x, lt, s) {
      bg(x, theme.bg); floorGlow(x, 0.7); const D = s.dur, R = M * 0.11, cx = W / 2, cy = H / 2;
      const pin = Ease.outBack(P(lt, 0, 0.45)), press = Math.exp(-Math.pow((lt - 0.75) / 0.06, 2));
      const after = Ease.spring(lt - 0.78, 200, 14), pout = Ease.inCubic(P(lt, D - 0.3, 0.3));
      const sc = pin * (1 - press * 0.12) * (1 + 0.12 * clamp(after)) * (1 - pout);
      const rot = lerp(-2.4, 0, Ease.outBack(P(lt, 0.2, 0.5)));
      x.save(); x.translate(cx, cy);
      if (lt > 0.78) { const rp = P(lt, 0.78, 0.6); x.beginPath(); x.arc(0, 0, R * (1 + rp * 0.8) * sc, 0, TAU); x.strokeStyle = rgba(theme.accent, 0.5 * (1 - rp)); x.lineWidth = R * 0.18; x.stroke(); }
      x.scale(sc, sc); x.beginPath(); x.arc(0, 0, R, 0, TAU); x.fillStyle = theme.accent; x.shadowColor = rgba(theme.accent, 0.6); x.shadowBlur = R * 0.6; x.fill(); x.shadowBlur = 0;
      x.rotate(rot); x.strokeStyle = '#fff'; x.lineWidth = R * 0.12; x.lineCap = 'round'; x.lineJoin = 'round';
      x.beginPath(); x.moveTo(0, R * 0.42); x.lineTo(0, -R * 0.42); x.moveTo(-R * 0.32, -R * 0.1); x.lineTo(0, -R * 0.42); x.lineTo(R * 0.32, -R * 0.1); x.stroke();
      x.restore();
      const cp = Ease.outCubic(P(lt, 0.1, 0.6));
      cursor(x, lerp(W * 0.75, cx + R * 0.2, cp), lerp(H * 0.85, cy + R * 0.25, cp), M * 0.0075 * (1 - pout), press);
    },
  };

  // D6. Texto "Working..." con barrido brillante
  SC.shimmer = {
    sfx: (s) => [{ t: 0, type: 'swell', gain: 0.6 }],
    draw(x, lt, s) {
      bg(x, theme.bg); const text = s.text || 'Working', dots = '.'.repeat(1 + (Math.floor(lt * 3) % 3)), ts = M * 0.07;
      const full = text + dots, w = measure(text + '...', ts, 500), x0 = W / 2 - w / 2;
      const [c, g] = buf('shim', w + ts, ts * 1.6); setFont(g, ts, 500); g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(full, ts * 0.2, ts * 0.8);
      g.globalCompositeOperation = 'source-in'; const sx = ((lt * 0.9) % 1.6 - 0.3) * c.width;
      const lg = g.createLinearGradient(sx - ts * 3, 0, sx + ts * 3, 0); lg.addColorStop(0, '#5C5C66'); lg.addColorStop(0.5, '#E0E3FF'); lg.addColorStop(1, '#5C5C66');
      g.fillStyle = lg; g.fillRect(0, 0, c.width, c.height);
      const p = Ease.outCubic(P(lt, 0, 0.4)), pout = P(lt, s.dur - 0.3, 0.3);
      x.save(); x.globalAlpha = p * (1 - pout); x.filter = `blur(${(1 - p + pout) * ts * 0.3}px)`; x.drawImage(c, x0 - ts * 0.2, H / 2 - ts * 0.8); x.restore();
    },
  };

  // D7. Panel de código con diff (rojo/verde) que barre
  SC.codeDiff = {
    sfx: (s) => [{ t: 0, type: 'whooshRev' }, { t: 0.6, type: 'swish' }, { t: 1.0, type: 'swish' }],
    draw(x, lt, s) {
      bg(x, theme.bg); const lines = s.lines || ['export const launch = create({', '  screen: HomeScreen,', '  source: await sync({ full: true }),', "  render: 'after-sync',", "  render: 'instant',", '  sync: () => sync({ since: last }),', '  onError: (e) => report(e),', '})'];
      const del = s.del || [2, 3], add = s.add || [4, 5]; const pw = Math.min(W * 0.92, M * 1.4), lh = M * 0.058, ph = lh * (lines.length + 2);
      const pin = Ease.outExpo(P(lt, 0, 0.7)), z = lerp(1.15, 1, pin) + lt * 0.01;
      x.save(); x.globalAlpha = pin * (1 - P(lt, s.dur - 0.3, 0.3)); x.translate(W / 2, H / 2); x.scale(z, z);
      rrect(x, -pw / 2, -ph / 2, pw, ph, M * 0.02); x.fillStyle = '#0D0D10'; x.fill(); x.strokeStyle = theme.stroke; x.stroke();
      lines.forEach((ln, i) => {
        const y = -ph / 2 + lh * (i + 1.5);
        const isD = del.includes(i), isA = add.includes(i);
        const hp = Ease.outCubic(P(lt, (isD ? 0.6 : 1.0) + i * 0.05, 0.35));
        if ((isD || isA) && hp > 0) { x.fillStyle = isD ? 'rgba(239,68,68,0.28)' : 'rgba(74,222,128,0.25)'; x.fillRect(-pw / 2, y - lh / 2, pw * hp, lh); }
        txt(x, String(i + 1), -pw / 2 + lh * 0.8, y, lh * 0.45, { color: '#4A4A55', family: '"DejaVu Sans Mono", monospace', weight: 400, track: 0 });
        txt(x, ln, -pw / 2 + lh * 1.8, y, lh * 0.5, { align: 'left', color: isD ? '#FCA5A5' : isA ? '#BBF7D0' : '#C9C9D1', family: '"DejaVu Sans Mono", monospace', weight: 400, track: 0 });
      });
      x.restore();
    },
  };

  // D8. Botón "Approve" que se vuelve verde con glow
  SC.approve = {
    sfx: (s) => [{ t: 0.2, type: 'swish' }, { t: 0.8, type: 'click' }, { t: 0.82, type: 'success' }],
    draw(x, lt, s) {
      bg(x, theme.bg); const D = s.dur, label = s.text || 'Approve', ts = M * 0.06, bw = measure('✓ ' + label, ts, 500) + ts * 1.6, bh = ts * 2.1;
      const pin = Ease.outBack(P(lt, 0, 0.4)), ok = Ease.outCubic(P(lt, 0.8, 0.25)), press = Math.exp(-Math.pow((lt - 0.8) / 0.05, 2));
      const collapse = Ease.inExpo(P(lt, D - 0.4, 0.4));
      x.save(); x.translate(W / 2, H / 2); const k = pin * (1 - press * 0.08) * (1 + Ease.spring(lt - 0.82, 260, 14) * 0.06);
      x.scale(k, k);
      const w = lerp(bw, bh * 0.4, collapse), h = lerp(bh, bh * 0.4, collapse);
      if (ok > 0) { x.shadowColor = rgba(theme.ok, 0.55 * ok); x.shadowBlur = bh * 0.8; }
      rrect(x, -w / 2, -h / 2, w, h, h * 0.25);
      const g = x.createLinearGradient(0, -h / 2, 0, h / 2); g.addColorStop(0, mix('#0A0A0C', '#86EFAC', ok)); g.addColorStop(1, mix('#0A0A0C', '#22C55E', ok));
      x.fillStyle = g; x.fill(); x.shadowBlur = 0; x.strokeStyle = mix('#3A3A42', '#4ADE80', ok); x.lineWidth = 1.5; x.stroke();
      if (collapse < 0.6) txt(x, '✓ ' + label, 0, 0, ts, { color: mix('#F2F2F5', '#052E12', ok * 0.0 + 0), alpha: 1 - collapse * 1.6, weight: 500 });
      x.restore();
      const cp = Ease.outCubic(P(lt, 0.15, 0.6));
      x.save(); x.globalAlpha = 1 - P(lt, 1.2, 0.3); cursor(x, lerp(W * 0.7, W / 2 + bw * 0.1, cp), lerp(H * 0.8, H / 2 + bh * 0.15, cp), M * 0.005, press); x.restore();
    },
  };

  // D9. Estadística que cuenta + fantasma borroso + barras comparativas
  SC.stat = {
    sfx: (s) => { const o = [{ t: 0, type: 'whooshRev' }]; for (let t = 0.1; t < s.dur * 0.45; t += 0.06) o.push({ t, type: 'tick', gain: 0.45 }); o.push({ t: s.dur * 0.5, type: 'sub' }); return o; },
    draw(x, lt, s) {
      bg(x, theme.bg); const D = s.dur, dec = s.decimals ?? 1;
      const v = lerp(s.from, s.to, Ease.outExpo(P(lt, 0.05, D * 0.45)));
      const str = (s.prefix || '') + v.toFixed(dec) + (s.suffix || ''); const ts = M * 0.2;
      const mv = Ease.inOutExpo(P(lt, D * 0.5, 0.6)), vertical = H > W;
      const cx = lerp(W / 2, vertical ? W / 2 : W * 0.38, mv), cy = lerp(H / 2, vertical ? H * 0.36 : H / 2, mv), k = lerp(1, 0.55, mv);
      x.save(); x.globalAlpha = 0.12 * (1 - mv * 0.5); x.filter = `blur(${M * 0.012}px)`; txt(x, str, cx, cy, ts * 2.4 * k, { weight: 600 }); x.restore();
      const pin = Ease.outCubic(P(lt, 0, 0.3));
      txt(x, str, cx, cy, ts * k, { weight: 500, alpha: pin, color: mix('#BBF7D0', theme.fg, P(lt, 0.2, D * 0.4)) });
      if (s.caption) txt(x, s.caption, cx, cy + ts * k * 0.75, M * 0.02, { color: theme.sub, alpha: mv });
      if (mv > 0) {
        const bx = vertical ? W / 2 - M * 0.12 : W * 0.6, by = vertical ? H * 0.75 : H * 0.72, bw = M * 0.1, maxH = M * 0.38;
        [[s.from, '#1E1E24', '#2A2A31'], [s.to, '#4ADE80', '#22C55E']].forEach(([val, c1, c2], i) => {
          const p = Ease.outExpo(P(lt, D * 0.5 + 0.2 + i * 0.15, 0.7)), hh = Math.max(M * 0.01, (val / Math.max(s.from, s.to)) * maxH * p);
          const X = bx + i * bw * 1.4, g = x.createLinearGradient(0, by - hh, 0, by); g.addColorStop(0, c1); g.addColorStop(1, c2);
          x.save(); x.globalAlpha = P(lt, D * 0.5, 0.3); if (i) { x.shadowColor = rgba(theme.ok, 0.4); x.shadowBlur = M * 0.04; }
          x.fillStyle = g; x.fillRect(X, by - hh, bw, hh); x.restore();
          txt(x, (s.prefix || '') + val.toFixed(dec) + (s.suffix || ''), X + bw / 2, by - hh - M * 0.02, M * 0.016, { color: theme.sub, alpha: p });
        });
      }
    },
  };

  // D10. Tagline palabra a palabra con blur
  SC.tagline = {
    sfx: (s) => (s.words || []).map((w, i) => ({ t: 0.05 + i * (s.gap || 0.55), type: i === s.words.length - 1 ? 'sub' : 'blip' })),
    draw(x, lt, s) {
      bg(x, theme.bg); const words = s.words, ts = fitSize(words.join(' '), theme.weight, W * 0.82, M * 0.095);
      const full = layout(words.join(' '), ts); let X = W / 2 - full.width / 2;
      const pout = Ease.inCubic(P(lt, s.dur - 0.35, 0.35));
      words.forEach((w, i) => {
        const wv = measure(w + ' ', ts);
        x.save(); x.globalAlpha = 1 - pout; if (pout) x.filter = `blur(${pout * ts * 0.4}px)`;
        blurChars(x, w, X, H / 2, ts, lt - 0.05 - i * (s.gap || 0.55), { align: 'left', stagger: 0.03, d: 0.4, blur: ts * 0.45 });
        x.restore(); X += wv;
      });
    },
  };

  // D11. Cierre oscuro: logo + URL con anillos tenues
  SC.logoEnd = {
    sfx: (s) => [{ t: 0, type: 'sub' }, { t: 0.05, type: 'shimmer' }],
    draw(x, lt, s) {
      bg(x, theme.bg); const R = M * 0.075, p = Ease.outCubic(P(lt, 0, 0.6));
      for (let i = 1; i <= 3; i++) { x.beginPath(); x.arc(W / 2, H / 2, M * 0.16 * i * lerp(0.9, 1, p), 0, TAU); x.strokeStyle = `rgba(255,255,255,${0.035 * p})`; x.lineWidth = 1; x.stroke(); }
      x.save(); x.globalAlpha = p; x.filter = `blur(${(1 - p) * R * 0.5}px)`;
      if (IMG.logo) { const lw = R * 2.2 * IMG.logo.width / IMG.logo.height; x.drawImage(IMG.logo, W / 2 - lw / 2, H / 2 - R * 1.6, lw, R * 2.2); }
      else { x.beginPath(); x.arc(W / 2, H / 2 - R * 0.5, R, 0, TAU); x.fillStyle = theme.fg; x.fill(); txt(x, (story.brand.name || 'B')[0], W / 2, H / 2 - R * 0.5, R * 1.1, { color: theme.bg, weight: 700 }); }
      x.restore();
      txt(x, s.url || story.brand.url || story.brand.name, W / 2, H / 2 + R * 1.2, M * 0.04, { alpha: Ease.outCubic(P(lt, 0.35, 0.5)), color: theme.fg, weight: 500 });
    },
  };

  // ---------- transiciones ----------
  const TR = {
    cut: (x, A, B, p) => x.drawImage(B, 0, 0),
    fade: (x, A, B, p) => { x.drawImage(A, 0, 0); x.globalAlpha = p; x.drawImage(B, 0, 0); x.globalAlpha = 1; },
    blur: (x, A, B, p) => {
      const e = Ease.inOutCubic(p), b = M * 0.03;
      x.save(); x.filter = `blur(${e * b}px)`; x.globalAlpha = 1 - e; x.translate(W / 2, H / 2); x.scale(1 + e * 0.05, 1 + e * 0.05); x.drawImage(A, -W / 2, -H / 2); x.restore();
      x.save(); x.filter = `blur(${(1 - e) * b}px)`; x.globalAlpha = e; x.translate(W / 2, H / 2); x.scale(1.06 - e * 0.06, 1.06 - e * 0.06); x.drawImage(B, -W / 2, -H / 2); x.restore();
    },
    zoom: (x, A, B, p) => {
      const e = Ease.inOutExpo(p);
      x.save(); x.globalAlpha = 1 - e; x.filter = `blur(${e * M * 0.04}px)`; x.translate(W / 2, H / 2); x.scale(1 + e * 1.2, 1 + e * 1.2); x.drawImage(A, -W / 2, -H / 2); x.restore();
      x.save(); x.globalAlpha = e; x.filter = `blur(${(1 - e) * M * 0.04}px)`; x.translate(W / 2, H / 2); x.scale(0.6 + 0.4 * e, 0.6 + 0.4 * e); x.drawImage(B, -W / 2, -H / 2); x.restore();
    },
    slideUp: (x, A, B, p) => { const e = Ease.inOutExpo(p); x.drawImage(A, 0, -e * H * 0.35); x.globalAlpha = e; x.drawImage(B, 0, (1 - e) * H * 0.5); x.globalAlpha = 1; },
    // disolución en puntos/píxeles (firma del estilo aurora)
    dots: (x, A, B, p) => {
      const cell = Math.round(M * 0.042), cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
      const [sc, s] = buf('dotsS', cols, rows); s.drawImage(B, 0, 0, cols, rows); const data = s.getImageData(0, 0, cols, rows).data;
      x.drawImage(A, 0, 0);
      const r = rng(42);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const th = r() * 0.55, q = P(p, th, 0.22); const keep = r() < lerp(0.35, 1, P(p, 0.45, 0.15)); if (q <= 0 || !keep) continue;
        const k = (j * cols + i) * 4; let cr = data[k], cg = data[k + 1], cb = data[k + 2];
        if (data[k + 3] < 10) { cr = cg = cb = 255; }
        const sq = P(p, 0.55, 0.25);
        const white = cr + cg + cb > 690; if (white && sq < 0.05) { if (r() > 0.18) continue; const c = hex(theme.grad[(i * 7 + j * 3) % 4]); [cr, cg, cb] = c; }
        x.fillStyle = `rgb(${cr},${cg},${cb})`;
        if (sq < 0.05) { x.beginPath(); x.arc(i * cell + cell / 2, j * cell + cell / 2, cell * 0.32 * Ease.outBack(q), 0, TAU); x.fill(); }
        else { const sz = lerp(cell * 0.64, cell + 1, sq); x.fillRect(i * cell + (cell - sz) / 2, j * cell + (cell - sz) / 2, sz, sz); }
      }
      const f = P(p, 0.8, 0.2); if (f > 0) { x.globalAlpha = f; x.drawImage(B, 0, 0); x.globalAlpha = 1; }
    },
    // vidrio acanalado: A se deshace en franjas y B entra por franjas
    flute: (x, A, B, p) => {
      const e = Ease.inOutCubic(p);
      x.save(); x.globalAlpha = 1 - e; fluted(x, A, 0, 0, { sw: M * 0.1, mag: 1 + e * 3, jitter: e * 0.15, phase: e, slot: 'trA' }); x.restore();
      x.save(); x.globalAlpha = e; fluted(x, B, 0, 0, { sw: M * 0.1, mag: 1 + (1 - e) * 3, jitter: (1 - e) * 0.15, phase: e, slot: 'trB' }); x.restore();
    },
  };
  const TR_SFX = { blur: 'swish', zoom: 'whoosh', dots: 'sparkle', flute: 'whoosh', slideUp: 'swish', fade: null, cut: null };

  // ---------- API ----------
  function loadImg(src) { return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
  const K = {};
  K.init = async function (st) {
    story = st; W = st.width || 1080; H = st.height || 1920; M = Math.min(W, H); u = M / 1080;
    theme = Object.assign({}, THEMES[st.style || 'aurora'], st.theme || {});
    if (st.brand && st.brand.colors) theme.grad = st.brand.colors;
    if (st.brand && st.brand.font) theme.font = `"${st.brand.font}", ${theme.font}`;
    story.brand = story.brand || { name: 'Brand' };
    CV = document.getElementById('c'); CV.width = W; CV.height = H; CTX = CV.getContext('2d');
    const b = story.brand;
    if (b.logo) IMG.logo = await loadImg(b.logo);
    if (b.product) IMG.product = await loadImg(b.product);
    for (const [i, s] of (b.images || []).entries()) IMG['img' + i] = await loadImg(s);
    for (const [i, s] of (b.icons || []).entries()) IMG['ico' + i] = await loadImg(s);
    try { await document.fonts.load(fontStr(40, 700)); await document.fonts.load(fontStr(40, 500)); await document.fonts.load(fontStr(40, 800)); } catch (e) {}
    // línea de tiempo
    const bpm = st.bpm; let t = 0; scenes = []; cueList = [];
    st.scenes.forEach((s, i) => {
      if (s.beats && bpm) s.dur = (s.beats * 60) / bpm;
      s.dur = s.dur || 2;
      const tr = s.trans || st.defaultTrans || (theme.dark ? 'blur' : 'blur');
      const td = tr === 'cut' ? 0 : s.transDur ?? (tr === 'dots' ? 0.7 : 0.35);
      scenes.push({ s, start: t, end: t + s.dur, tr, td });
      const def = SC[s.type]; if (!def) throw new Error('Escena desconocida: ' + s.type);
      if (def.sfx && s.sfx !== false) def.sfx(s).forEach((c) => cueList.push({ t: t + c.t, type: c.type, gain: c.gain ?? 1 }));
      if (i < st.scenes.length - 1 && TR_SFX[tr]) cueList.push({ t: t + s.dur - td, type: TR_SFX[tr], gain: 0.8 });
      (s.cues || []).forEach((c) => cueList.push({ t: t + c.t, type: c.type, gain: c.gain ?? 1 }));
      t += s.dur - (i < st.scenes.length - 1 ? td : 0);
    });
    total = t; return { duration: total, cues: cueList };
  };
  const themeCache = {};
  function themeFor(name) {
    if (!themeCache[name]) {
      const t = Object.assign({}, THEMES[name], story.theme || {});
      if (story.brand.colors) t.grad = story.brand.colors;
      if (story.brand.font) t.font = `"${story.brand.font}", ${THEMES[name].font}`;
      themeCache[name] = t;
    }
    return themeCache[name];
  }
  function drawScene(x, sc, gt) {
    const prevTheme = theme; theme = themeFor(sc.s.style || story.style || 'aurora');
    const lt = gt - sc.start; x.save();
    const drift = sc.s.drift ?? 0.035, k = 1 + drift * (lt / sc.s.dur);
    x.translate(W / 2, H / 2); x.scale(k, k); x.translate(-W / 2, -H / 2);
    SC[sc.s.type].draw(x, lt, sc.s); x.restore(); theme = prevTheme;
  }
  K.render = function (gt) {
    const x = CTX; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.filter = 'none'; bg(x, theme.bg);
    let i = scenes.findIndex((sc) => gt >= sc.start && gt < sc.end); if (i < 0) i = scenes.length - 1;
    const cur = scenes[i], nxt = scenes[i + 1];
    if (nxt && gt >= nxt.start && cur.td > 0) {
      const [ac, a] = buf('LA'), [bc, b] = buf('LB');
      drawScene(a, cur, gt); drawScene(b, nxt, gt);
      TR[cur.tr](x, ac, bc, P(gt, nxt.start, cur.td));
    } else drawScene(x, cur, gt);
    if (story.grain !== false) { // grano sutil para evitar banding
      const [gc, g] = buf('grain', 256, 256); const id = g.createImageData(256, 256), r = rng(Math.floor(gt * 30) + 1);
      for (let k = 0; k < id.data.length; k += 4) { const v = r() * 255; id.data[k] = id.data[k + 1] = id.data[k + 2] = v; id.data[k + 3] = 10; }
      g.putImageData(id, 0, 0); x.save(); x.globalCompositeOperation = theme.dark ? 'screen' : 'multiply'; x.globalAlpha = 0.5; x.fillStyle = x.createPattern(gc, 'repeat'); x.fillRect(0, 0, W, H); x.restore();
    }
  };
  K.frame = function (t, q = 0.92) { K.render(t); return CV.toDataURL('image/jpeg', q); };
  K.duration = () => total;
  K.cues = () => cueList;
  K.scenes = () => scenes.map((s) => ({ type: s.s.type, start: s.start, end: s.end }));
  K.types = () => Object.keys(SC);
  window.K = K;
})();
