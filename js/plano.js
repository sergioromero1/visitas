// ─────────────────────────────────────────────
//  Visor con zoom y pines, editor para enderezar planos y lienzo de croquis
// ─────────────────────────────────────────────

import { esc, ocupado, toast, siguienteCuadro, confirmar, dialogo } from './util.js';
import { enderezar, rotar90, lienzo } from './imagenes.js';

const limitar = (v, a, b) => Math.min(b, Math.max(a, v));

// ── Visor: imagen con desplazamiento, zoom (pellizco, rueda, doble clic) y pines ──
// alTocar(x, y, pinId): toque corto; x, y entre 0 y 1 sobre la imagen; pinId si se tocó un pin
export class Visor {
  constructor(cont, { alTocar = null } = {}) {
    this.cont = cont;
    this.alTocar = alTocar;
    cont.classList.add('visor');
    cont.innerHTML = `<div class="visor-capa"><img class="visor-img" alt="" draggable="false"><div class="visor-pines"></div></div>`;
    this.capa = cont.firstElementChild;
    this.img = this.capa.querySelector('img');
    this.pinesEl = this.capa.querySelector('.visor-pines');
    this.s = 1; this.tx = 0; this.ty = 0; this.w = 1; this.h = 1;
    this.min = 0.1; this.max = 4;
    this.tocado = false;
    this.url = null;
    this.clave = null;
    this.ptrs = new Map();
    cont.addEventListener('pointerdown', e => this.bajar(e));
    cont.addEventListener('pointermove', e => this.mover(e));
    cont.addEventListener('pointerup', e => this.subir(e, false));
    cont.addEventListener('pointercancel', e => this.subir(e, true));
    cont.addEventListener('wheel', e => this.rueda(e), { passive: false });
    cont.addEventListener('dblclick', e => { const p = this.local(e); this.zoomEn(p.x, p.y, this.s * 2); });
    this.ro = new ResizeObserver(() => {
      const r = cont.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (!this.tocado || !this.ancho) this.ajustar();
      this.ancho = r.width;
    });
    this.ro.observe(cont);
  }

  // Cambia de imagen. Mientras la "clave" no cambie se conserva el zoom.
  ponerImagen(src, w, h, clave) {
    if (clave === this.clave) return;
    this.clave = clave;
    this.w = w || 1; this.h = h || 1;
    this.capa.style.width = this.w + 'px';
    this.capa.style.height = this.h + 'px';
    this.soltarUrl();
    this.img.src = src || '';
    this.tocado = false;
    this.ajustar();
  }

  // Reemplaza la fuente por la imagen completa (mismas proporciones)
  cambiarFuente(url) {
    this.soltarUrl();
    this.url = url;
    this.img.src = url;
  }

  soltarUrl() { if (this.url) URL.revokeObjectURL(this.url); this.url = null; }

  ajustar() {
    const r = this.cont.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const ajuste = Math.min(r.width / this.w, r.height / this.h);
    this.min = ajuste * 0.8;
    this.max = Math.max(ajuste * 12, 3);
    this.s = ajuste;
    this.tx = (r.width - this.w * ajuste) / 2;
    this.ty = (r.height - this.h * ajuste) / 2;
    this.aplicar();
  }

  aplicar() {
    this.capa.style.transform = `translate(${this.tx}px, ${this.ty}px) scale(${this.s})`;
    this.capa.style.setProperty('--s', this.s);
  }

  zoomEn(px, py, s2) {
    s2 = limitar(s2, this.min, this.max);
    const cx = (px - this.tx) / this.s, cy = (py - this.ty) / this.s;
    this.s = s2;
    this.tx = px - cx * s2;
    this.ty = py - cy * s2;
    this.tocado = true;
    this.aplicar();
  }

  local(e) {
    const r = this.cont.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  bajar(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.cont.setPointerCapture(e.pointerId);
    const p = this.local(e);
    this.ptrs.set(e.pointerId, p);
    if (this.ptrs.size === 1) {
      this.ini = { ...p, tx: this.tx, ty: this.ty, t: Date.now(), movido: false, pin: e.target.closest('.pin')?.dataset.id || null };
    } else if (this.ptrs.size === 2) {
      const [a, b] = [...this.ptrs.values()];
      this.pinza = {
        d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        s: this.s,
        cx: ((a.x + b.x) / 2 - this.tx) / this.s,
        cy: ((a.y + b.y) / 2 - this.ty) / this.s
      };
      if (this.ini) this.ini.movido = true;
    }
  }

  mover(e) {
    if (!this.ptrs.has(e.pointerId)) return;
    const p = this.local(e);
    this.ptrs.set(e.pointerId, p);
    if (this.ptrs.size === 1 && this.ini) {
      const dx = p.x - this.ini.x, dy = p.y - this.ini.y;
      if (!this.ini.movido && Math.hypot(dx, dy) > 8) this.ini.movido = true;
      if (this.ini.movido) {
        this.tx = this.ini.tx + dx;
        this.ty = this.ini.ty + dy;
        this.tocado = true;
        this.aplicar();
      }
    } else if (this.ptrs.size >= 2 && this.pinza) {
      const [a, b] = [...this.ptrs.values()];
      const s2 = limitar(this.pinza.s * Math.hypot(a.x - b.x, a.y - b.y) / this.pinza.d, this.min, this.max);
      this.s = s2;
      this.tx = (a.x + b.x) / 2 - this.pinza.cx * s2;
      this.ty = (a.y + b.y) / 2 - this.pinza.cy * s2;
      this.tocado = true;
      this.aplicar();
    }
  }

  subir(e, cancelado) {
    if (!this.ptrs.has(e.pointerId)) return;
    const p = this.local(e);
    this.ptrs.delete(e.pointerId);
    if (this.ptrs.size === 0) {
      const ini = this.ini;
      this.ini = null;
      this.pinza = null;
      if (!cancelado && ini && !ini.movido && Date.now() - ini.t < 700 && this.alTocar) {
        const x = (p.x - this.tx) / this.s / this.w;
        const y = (p.y - this.ty) / this.s / this.h;
        if (ini.pin || (x >= 0 && x <= 1 && y >= 0 && y <= 1)) this.alTocar(limitar(x, 0, 1), limitar(y, 0, 1), ini.pin);
      }
    } else if (this.ptrs.size === 1) {
      // Al soltar un dedo del pellizco se sigue desplazando con el otro, sin saltos
      const q = [...this.ptrs.values()][0];
      this.ini = { ...q, tx: this.tx, ty: this.ty, t: 0, movido: true };
      this.pinza = null;
    }
  }

  rueda(e) {
    e.preventDefault();
    const p = this.local(e);
    this.zoomEn(p.x, p.y, this.s * Math.exp(-e.deltaY * 0.0015));
  }

  // pines: [{ id, x, y, texto, color, verificar, activo }]
  ponerPines(pines) {
    this.pinesEl.innerHTML = pines.map(p =>
      `<div class="pin${p.verificar ? ' pin-verificar' : ''}${p.activo ? ' pin-activo' : ''}" data-id="${esc(p.id)}" style="left:${p.x * 100}%;top:${p.y * 100}%;--c:${p.color}">${esc(p.texto)}</div>`
    ).join('');
  }

  destruir() { this.ro.disconnect(); this.soltarUrl(); }
}

// ── Estructura común de los editores de pantalla completa ──
function crearEditor({ titulo, cuerpo, herramientas = '', nombre = '', nivel = '', niveles = [], textoGuardar = 'Guardar plano' }) {
  const ed = document.createElement('div');
  ed.className = 'editor';
  ed.innerHTML = `
    <header class="barra"><button class="btn-icono" data-acc="cancelar" aria-label="Cancelar">✕</button><div class="titulo"><b>${esc(titulo)}</b></div></header>
    <div class="ed-cuerpo">${cuerpo}</div>
    <footer class="ed-pie">
      ${herramientas ? `<div class="ed-herr">${herramientas}</div>` : ''}
      <div class="fila2">
        <label>Nombre del plano<input name="nombre" value="${esc(nombre)}" placeholder="Ej. Planta piso 2" maxlength="60"></label>
        <label>Nivel<input name="nivel" value="${esc(nivel)}" list="ed-niveles" placeholder="Ej. Piso 2" maxlength="30"></label>
      </div>
      <datalist id="ed-niveles">${niveles.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="ed-acciones"><button class="btn" data-acc="cancelar">Cancelar</button><button class="btn primario" data-acc="guardar">${esc(textoGuardar)}</button></div>
    </footer>`;
  document.body.appendChild(ed);
  document.body.classList.add('con-editor');
  let alEscape = null;
  // Con un diálogo abierto encima, Escape lo cierra a él y no al editor
  const tecla = e => { if (e.key === 'Escape' && alEscape && !document.querySelector('.dialogo-capa')) { e.stopPropagation(); alEscape(); } };
  document.addEventListener('keydown', tecla, true);
  return {
    ed,
    valores: () => ({ nombre: ed.querySelector('[name=nombre]').value.trim(), nivel: ed.querySelector('[name=nivel]').value.trim() }),
    alEscape: fn => { alEscape = fn; },
    cerrar: () => { ed.remove(); document.body.classList.remove('con-editor'); document.removeEventListener('keydown', tecla, true); }
  };
}

// Ajusta un canvas para que quepa centrado en la escena (deja margen para las esquinas)
function encajar(escena, c, margen) {
  const r = escena.getBoundingClientRect();
  const k = Math.min((r.width - 2 * margen) / c.width, (r.height - 2 * margen) / c.height);
  const w = c.width * k, h = c.height * k;
  const ox = (r.width - w) / 2, oy = (r.height - h) / 2;
  Object.assign(c.style, { width: w + 'px', height: h + 'px', left: ox + 'px', top: oy + 'px' });
  return { ox, oy, k, r };
}

// ── Enderezar / girar un plano fotografiado o convertido de PDF ──
// Devuelve { canvas, nombre, nivel } o null si se cancela
export function editorRecorte(fuente, opciones = {}) {
  return new Promise(res => {
    let c = fuente;
    let q = [];
    let g = null;
    const MARGEN = 22;
    const E = crearEditor({
      titulo: 'Ajustar plano',
      cuerpo: `<p class="ed-ayuda">Arrastra las cuatro esquinas a los bordes del plano para enderezarlo. Si ya está derecho, guarda sin moverlas.</p>
        <div class="ed-escena"><svg class="ed-svg"><polygon></polygon></svg>${[0, 1, 2, 3].map(i => `<div class="ed-esquina" data-i="${i}"></div>`).join('')}</div>`,
      herramientas: `<button class="btn chico" data-acc="girar">⟳ Girar 90°</button><button class="btn chico" data-acc="completo">Restablecer esquinas</button>`,
      ...opciones
    });
    const { ed } = E;
    const escena = ed.querySelector('.ed-escena');
    const poly = ed.querySelector('polygon');
    const esquinas = [...ed.querySelectorAll('.ed-esquina')];
    const completo = () => [{ x: 0, y: 0 }, { x: c.width, y: 0 }, { x: c.width, y: c.height }, { x: 0, y: c.height }];

    function pintar() {
      g = encajar(escena, c, MARGEN);
      const pts = q.map(p => [g.ox + p.x * g.k, g.oy + p.y * g.k]);
      esquinas.forEach((el, i) => { el.style.left = pts[i][0] + 'px'; el.style.top = pts[i][1] + 'px'; });
      poly.setAttribute('points', pts.map(p => p.join(',')).join(' '));
    }
    function poner() {
      c.classList.add('ed-lienzo');
      escena.prepend(c);
      q = completo();
      pintar();
    }
    poner();
    const ro = new ResizeObserver(pintar);
    ro.observe(escena);

    let arrastre = null;
    escena.addEventListener('pointerdown', e => {
      const el = e.target.closest('.ed-esquina');
      if (!el) return;
      arrastre = +el.dataset.i;
      escena.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    escena.addEventListener('pointermove', e => {
      if (arrastre == null) return;
      const r = escena.getBoundingClientRect();
      q[arrastre] = {
        x: limitar((e.clientX - r.left - g.ox) / g.k, 0, c.width),
        y: limitar((e.clientY - r.top - g.oy) / g.k, 0, c.height)
      };
      pintar();
    });
    const soltarEsquina = () => { arrastre = null; };
    escena.addEventListener('pointerup', soltarEsquina);
    escena.addEventListener('pointercancel', soltarEsquina);

    const terminar = v => { ro.disconnect(); E.cerrar(); res(v); };
    E.alEscape(() => terminar(null));
    ed.addEventListener('click', async e => {
      const acc = e.target.closest('[data-acc]')?.dataset.acc;
      if (acc === 'cancelar') terminar(null);
      else if (acc === 'girar') { c.remove(); c = rotar90(c); poner(); }
      else if (acc === 'completo') { q = completo(); pintar(); }
      else if (acc === 'guardar') {
        const base = completo();
        const sinCambio = q.every((p, i) => Math.abs(p.x - base[i].x) < 2 && Math.abs(p.y - base[i].y) < 2);
        let out = c;
        if (!sinCambio) {
          const fin = ocupado('Enderezando el plano…');
          await siguienteCuadro();
          try { out = enderezar(c, q); } catch (err) { fin(); toast(err.message, { tipo: 'error' }); return; }
          fin();
        }
        terminar({ canvas: out, ...E.valores() });
      }
    });
  });
}


// ── Croquis para levantamiento: lápiz, muros, cotas, ejes y texto sobre cuadrícula, con zoom ──
// opciones.datos: { W, H, trazos } de un croquis guardado (para seguir dibujando)
// opciones.pines: [{ x, y, texto, color }] hallazgos ya ubicados, solo como referencia
// Devuelve { canvas, nombre, nivel, croquis: { W, H, trazos } } o null si se cancela
const CQ = {
  cuadro: 40, mayor: 200,                     // cuadrícula (unidades de la hoja)
  lapiz: 8, muro: 16, cota: 4,                // grosores
  texto: 56, txtCota: 42, radioEje: 42, txtEje: 46
};

const AYUDAS = {
  mover: 'Arrastra para mover la hoja. Pellizca con dos dedos o usa la rueda del mouse para acercar.',
  lapiz: 'Dibuja a mano alzada. Con dos dedos acercas y mueves la hoja.',
  muro: 'Arrastra de un extremo del muro al otro. Se ajusta a la cuadrícula y a los extremos cercanos.',
  cota: 'Arrastra entre los dos puntos medidos y luego escribe la medida.',
  eje: 'Toca para poner la burbuja del eje, o arrastra para trazar también la línea del eje.',
  texto: 'Toca donde va el texto: nombre del espacio, referencia, orientación…',
  borrar: 'Pasa sobre un trazo para borrarlo completo.'
};

const distancia = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Quita puntos casi alineados de un trazo a mano alzada (Ramer-Douglas-Peucker) y redondea
function simplificar(p, eps = 1.5) {
  if (p.length < 3) return p.map(q => [Math.round(q[0]), Math.round(q[1])]);
  const queda = new Uint8Array(p.length);
  queda[0] = queda[p.length - 1] = 1;
  const pila = [[0, p.length - 1]];
  while (pila.length) {
    const [i, j] = pila.pop();
    const [ax, ay] = p[i], [bx, by] = p[j];
    const L = Math.hypot(bx - ax, by - ay) || 1;
    let dMax = 0, k = -1;
    for (let m = i + 1; m < j; m++) {
      const d = Math.abs((bx - ax) * (ay - p[m][1]) - (ax - p[m][0]) * (by - ay)) / L;
      if (d > dMax) { dMax = d; k = m; }
    }
    if (dMax > eps) { queda[k] = 1; pila.push([i, k], [k, j]); }
  }
  return p.filter((_, i) => queda[i]).map(q => [Math.round(q[0]), Math.round(q[1])]);
}

function dibujarTrazo(g, t) {
  g.save();
  g.strokeStyle = g.fillStyle = t.color;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (t.tipo === 'linea') {
    g.lineWidth = t.ancho;
    g.beginPath();
    t.p.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py));
    if (t.p.length === 1) g.lineTo(t.p[0][0] + 0.1, t.p[0][1]);
    g.stroke();
  } else if (t.tipo === 'muro') {
    g.lineWidth = t.ancho;
    g.lineCap = 'square';
    g.beginPath(); g.moveTo(...t.a); g.lineTo(...t.b); g.stroke();
  } else if (t.tipo === 'cota') {
    const [ax, ay] = t.a, [bx, by] = t.b;
    const ang = Math.atan2(by - ay, bx - ax);
    const tk = 20, ca = Math.cos(ang + Math.PI / 4) * tk, sa = Math.sin(ang + Math.PI / 4) * tk;
    g.lineWidth = CQ.cota;
    g.beginPath();
    g.moveTo(ax, ay); g.lineTo(bx, by);
    for (const [px, py] of [t.a, t.b]) { g.moveTo(px - ca, py - sa); g.lineTo(px + ca, py + sa); }
    g.stroke();
    if (t.texto) {
      let giro = ang;
      if (giro > Math.PI / 2) giro -= Math.PI;
      if (giro <= -Math.PI / 2) giro += Math.PI;
      g.translate((ax + bx) / 2, (ay + by) / 2);
      g.rotate(giro);
      g.font = `600 ${CQ.txtCota}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      const w = g.measureText(t.texto).width;
      g.fillStyle = 'rgba(255, 255, 255, .85)';
      g.fillRect(-w / 2 - 6, -CQ.txtCota - 12, w + 12, CQ.txtCota + 6);
      g.fillStyle = t.color;
      g.fillText(t.texto, 0, -8);
    }
  } else if (t.tipo === 'eje') {
    const R = CQ.radioEje, [ax, ay] = t.a;
    if (t.b) {
      const L = distancia(t.a, t.b);
      if (L > R) {
        const ux = (t.b[0] - ax) / L, uy = (t.b[1] - ay) / L;
        g.lineWidth = 3;
        g.setLineDash([36, 12, 8, 12]);
        g.beginPath(); g.moveTo(ax + ux * R, ay + uy * R); g.lineTo(...t.b); g.stroke();
        g.setLineDash([]);
      }
    }
    g.lineWidth = 4;
    g.beginPath(); g.arc(ax, ay, R, 0, 2 * Math.PI);
    g.fillStyle = '#fff'; g.fill(); g.stroke();
    g.fillStyle = t.color;
    g.font = `700 ${CQ.txtEje}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t.texto, ax, ay + 2);
  } else if (t.tipo === 'texto') {
    g.font = `600 ${t.tam}px system-ui, sans-serif`;
    g.textBaseline = 'middle';
    g.fillText(t.texto, t.x, t.y);
  }
  g.restore();
}

function fondoCroquis(g, W, H) {
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.lineWidth = 1;
  for (const paso of [CQ.cuadro, CQ.mayor]) {
    g.strokeStyle = paso === CQ.cuadro ? '#eef2f6' : '#d3dbe4';
    g.beginPath();
    for (let i = 0; i <= W; i += paso) { g.moveTo(i + 0.5, 0); g.lineTo(i + 0.5, H); }
    for (let j = 0; j <= H; j += paso) { g.moveTo(0, j + 0.5); g.lineTo(W, j + 0.5); }
    g.stroke();
  }
}

// El siguiente nombre de eje: después de "B" viene "C", después de "3" viene "4"
function siguienteEje(trazos) {
  const u = [...trazos].reverse().find(t => t.tipo === 'eje')?.texto || '';
  if (/^\d+$/.test(u)) return String(+u + 1);
  if (/^[A-Ya-y]$/.test(u)) return String.fromCharCode(u.charCodeAt(0) + 1);
  return '';
}

async function pedirTexto(titulo, etiqueta, { valor = '', placeholder = '', decimal = false } = {}) {
  const r = await dialogo({
    titulo,
    html: `<label>${esc(etiqueta)}<input name="t" maxlength="40" value="${esc(valor)}" placeholder="${esc(placeholder)}" ${decimal ? 'inputmode="decimal"' : ''} autocomplete="off" required></label>`,
    botones: [{ texto: 'Cancelar', valor: null }, { texto: 'Aceptar', valor: true, clase: 'primario' }]
  });
  return r.valor ? r.form.elements.t.value.trim() : '';
}

export function editorCroquis({ datos = null, pines = [], ...opciones } = {}) {
  return new Promise(res => {
    let W = datos?.W || 3200, H = datos?.H || 2260;
    let trazos = Array.isArray(datos?.trazos) ? datos.trazos : [];
    const c = lienzo(W, H);
    const x = c.getContext('2d');
    let base = lienzo(W, H);          // hoja con todo lo confirmado; la vista previa se dibuja encima
    let bx = base.getContext('2d');
    let herr = 'lapiz';
    let color = '#111111';
    let cambios = false;

    const E = crearEditor({
      titulo: 'Croquis',
      cuerpo: `<p class="ed-ayuda" id="cq-ayuda">${AYUDAS.lapiz}</p>
        <div class="ed-escena croquis" data-herr="lapiz">
          <div class="cq-hoja"><div class="cq-pines"></div></div>
          <div class="cq-zoom"><button type="button" data-zoom="1.6" aria-label="Acercar">＋</button><button type="button" data-zoom="0.625" aria-label="Alejar">－</button></div>
        </div>`,
      herramientas: `
        <div class="segmentado" data-grupo="herr">
          <button data-v="mover" title="Mover la hoja" aria-label="Mover la hoja">✋</button>
          <button data-v="lapiz" class="activo">✎ Lápiz</button>
          <button data-v="muro">Muro</button>
          <button data-v="cota">Cota</button>
          <button data-v="eje">Eje</button>
          <button data-v="texto" title="Texto" aria-label="Texto">T</button>
          <button data-v="borrar" title="Borrar" aria-label="Borrar">⌫</button>
        </div>
        <div class="segmentado colores" data-grupo="color"><button data-v="#111111" class="activo" style="--c:#111111" aria-label="Negro"></button><button data-v="#d0312d" style="--c:#d0312d" aria-label="Rojo"></button><button data-v="#1565c0" style="--c:#1565c0" aria-label="Azul"></button></div>
        <button class="btn chico" data-acc="deshacer">↶ Deshacer</button>
        <button class="btn chico" data-acc="ajustar">⤢ Ver todo</button>
        <button class="btn chico" data-acc="orientacion">⇄ Girar hoja</button>
        <button class="btn chico" data-acc="limpiar">Limpiar</button>`,
      textoGuardar: 'Guardar croquis',
      ...opciones
    });
    const { ed } = E;
    const escena = ed.querySelector('.ed-escena');
    const hoja = ed.querySelector('.cq-hoja');
    c.className = 'cq-lienzo';
    hoja.prepend(c);
    hoja.querySelector('.cq-pines').innerHTML = pines.map(p =>
      `<div class="pin" style="left:${p.x * 100}%;top:${p.y * 100}%;--c:${p.color}">${esc(p.texto)}</div>`).join('');
    // Hoja nueva: se orienta como la pantalla
    if (!datos) {
      const r = escena.getBoundingClientRect();
      if (r.height > r.width * 1.1) {
        [W, H] = [H, W];
        c.width = W; c.height = H;
        base = lienzo(W, H); bx = base.getContext('2d');
      }
    }

    // ── Dibujo ──
    const mostrar = extra => { x.drawImage(base, 0, 0); if (extra) extra(x); };
    function reconstruir() { fondoCroquis(bx, W, H); trazos.forEach(t => dibujarTrazo(bx, t)); mostrar(); }
    // Deshacer vuelve al estado anterior a cada acción (dibujar, borrar o limpiar)
    const historial = [];
    const recordar = (previo = trazos) => { historial.push(previo.slice()); if (historial.length > 300) historial.shift(); };
    function agregar(t) { recordar(); trazos.push(t); dibujarTrazo(bx, t); mostrar(); cambios = true; }
    reconstruir();

    // ── Vista: la hoja encaja en la escena (k0) y encima va el zoom del usuario (z, tx, ty) ──
    let k0 = 1, z = 1, tx = 0, ty = 0, ox = 0, oy = 0;
    function encajarHoja(reiniciar) {
      const r = escena.getBoundingClientRect();
      if (!r.width || !r.height) return;
      k0 = Math.min((r.width - 16) / W, (r.height - 16) / H);
      ox = (r.width - W * k0) / 2;
      oy = (r.height - H * k0) / 2;
      Object.assign(hoja.style, { width: W * k0 + 'px', height: H * k0 + 'px', left: ox + 'px', top: oy + 'px' });
      if (reiniciar) { z = 1; tx = 0; ty = 0; }
      aplicarVista();
    }
    function aplicarVista() {
      hoja.style.transform = `translate(${tx}px, ${ty}px) scale(${z})`;
      hoja.style.setProperty('--s', z);
    }
    function zoomEn(px, py, z2) {
      z2 = limitar(z2, 0.6, 14);
      const lx = (px - ox - tx) / z, ly = (py - oy - ty) / z;
      z = z2;
      tx = px - ox - lx * z;
      ty = py - oy - ly * z;
      aplicarVista();
    }
    encajarHoja(true);
    const ro = new ResizeObserver(() => encajarHoja(false));
    ro.observe(escena);

    const enEscena = e => { const r = escena.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const punto = e => {
      const r = c.getBoundingClientRect();
      return [limitar((e.clientX - r.left) * W / r.width, 0, W), limitar((e.clientY - r.top) * H / r.height, 0, H)];
    };
    const enHoja = px => px / (k0 * z);   // píxeles de pantalla → unidades de la hoja

    // Ajuste: primero a extremos existentes (para cerrar espacios); si no, a la cuadrícula y,
    // desde el punto de inicio, a recto horizontal o vertical cuando la inclinación es pequeña
    const TOLERANCIA = Math.tan(10 * Math.PI / 180);
    function ajustarPunto(p, origen = null) {
      let mejor = null, d = enHoja(16);
      for (const t of trazos) for (const q of [t.a, t.b]) {
        if (q && distancia(p, q) < d) { d = distancia(p, q); mejor = q; }
      }
      if (mejor) return [...mejor];
      const g = [Math.round(p[0] / CQ.cuadro) * CQ.cuadro, Math.round(p[1] / CQ.cuadro) * CQ.cuadro];
      if (origen) {
        const dx = Math.abs(p[0] - origen[0]), dy = Math.abs(p[1] - origen[1]);
        if (dy <= dx * TOLERANCIA) g[1] = origen[1];
        else if (dx <= dy * TOLERANCIA) g[0] = origen[0];
      }
      return g;
    }

    function borrarEn(p) {
      const R = Math.max(10, enHoja(14));
      const previo = trazos;
      trazos = trazos.filter(t => {
        if (t.tipo === 'texto') {
          x.font = `600 ${t.tam}px system-ui, sans-serif`;
          const w = x.measureText(t.texto).width;
          return !(p[0] > t.x - R && p[0] < t.x + w + R && Math.abs(p[1] - t.y) < t.tam / 2 + R);
        }
        if (t.tipo === 'eje') return distancia(p, t.a) > CQ.radioEje + R && !(t.b && distSeg(p, t.a, t.b) < R);
        if (t.tipo === 'muro' || t.tipo === 'cota') return distSeg(p, t.a, t.b) > R + (t.ancho || CQ.cota) / 2;
        if (t.p.length === 1) return distancia(p, t.p[0]) > R + t.ancho / 2;
        for (let i = 1; i < t.p.length; i++) if (distSeg(p, t.p[i - 1], t.p[i]) < R + t.ancho / 2) return false;
        return true;
      });
      if (trazos.length !== previo.length) {
        if (!accion?.recordado) { recordar(previo); if (accion) accion.recordado = true; }   // una sola vez por pasada
        cambios = true;
        reconstruir();
      }
    }

    function vistaPrevia(a) {
      mostrar(g => {
        if (herr === 'muro') dibujarTrazo(g, { tipo: 'muro', a: a.a, b: a.b, color, ancho: CQ.muro });
        else if (herr === 'cota') dibujarTrazo(g, { tipo: 'cota', a: a.a, b: a.b, color });
        else if (herr === 'eje') dibujarTrazo(g, { tipo: 'eje', a: a.a, b: distancia(a.a, a.b) > CQ.radioEje ? a.b : null, color, texto: '?' });
        g.save();
        g.strokeStyle = '#e8772e';
        g.lineWidth = enHoja(2);
        for (const q of [a.a, a.b]) { g.beginPath(); g.arc(q[0], q[1], enHoja(8), 0, 2 * Math.PI); g.stroke(); }
        g.restore();
      });
    }

    function extenderTrazo(a, e) {
      const lista = e.getCoalescedEvents?.() || [];
      for (const ev of lista.length ? lista : [e]) {
        const p = punto(ev);
        const u = a.t.p[a.t.p.length - 1];
        if (distancia(p, u) < 1.5) continue;
        a.t.p.push(p);
        x.strokeStyle = a.t.color;
        x.lineWidth = a.t.ancho;
        x.lineCap = 'round';
        x.beginPath(); x.moveTo(u[0], u[1]); x.lineTo(p[0], p[1]); x.stroke();
      }
    }

    // ── Gestos: un dedo (o lápiz o mouse) usa la herramienta; dos dedos acercan y mueven ──
    const ptrs = new Map();           // id → { x, y, tipo }
    let accion = null;                // lo que hace el puntero principal
    let pinza = null;
    let bloqueo = false;              // tras un pellizco, el dedo que queda no dibuja
    let usaLapiz = false;             // con lápiz óptico, el dedo solo mueve la hoja
    const toques = () => [...ptrs.values()].filter(p => p.tipo === 'touch');

    function iniciarPinza() {
      if (accion && accion.tipo !== 'mover') mostrar();
      accion = null;
      const [a, b] = toques();
      pinza = {
        d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z,
        lx: ((a.x + b.x) / 2 - ox - tx) / z, ly: ((a.y + b.y) / 2 - oy - ty) / z
      };
    }

    escena.addEventListener('pointerdown', e => {
      if (e.target.closest('.cq-zoom')) return;
      if (e.pointerType === 'pen') usaLapiz = true;
      try { escena.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
      ptrs.set(e.pointerId, { ...enEscena(e), tipo: e.pointerType });
      if (e.pointerType === 'touch' && toques().length >= 2) { iniciarPinza(); return; }
      if (pinza || bloqueo || accion) return;
      const ini = enEscena(e);
      const mover = herr === 'mover' || (e.pointerType === 'mouse' && e.button !== 0) || (usaLapiz && e.pointerType === 'touch');
      if (mover) { accion = { tipo: 'mover', id: e.pointerId, ini, tx, ty }; return; }
      const p = punto(e);
      if (herr === 'lapiz') {
        accion = { tipo: 'trazo', id: e.pointerId, t: { tipo: 'linea', color, ancho: CQ.lapiz, p: [p] } };
        dibujarTrazo(x, accion.t);
      } else if (herr === 'borrar') {
        accion = { tipo: 'borrar', id: e.pointerId };
        borrarEn(p);
      } else if (herr === 'texto') {
        accion = { tipo: 'toque', id: e.pointerId, ini, p };
      } else {
        const a = ajustarPunto(p);
        accion = { tipo: 'recta', id: e.pointerId, ini, a, b: a };
        vistaPrevia(accion);
      }
    });

    escena.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, { ...enEscena(e), tipo: e.pointerType });
      if (pinza) {
        const [a, b] = toques();
        if (!b) return;
        z = limitar(pinza.z * Math.hypot(a.x - b.x, a.y - b.y) / pinza.d, 0.6, 14);
        tx = (a.x + b.x) / 2 - ox - pinza.lx * z;
        ty = (a.y + b.y) / 2 - oy - pinza.ly * z;
        aplicarVista();
        return;
      }
      const a = accion;
      if (!a || a.id !== e.pointerId) return;
      if (a.tipo === 'mover') {
        const p = enEscena(e);
        tx = a.tx + p.x - a.ini.x;
        ty = a.ty + p.y - a.ini.y;
        aplicarVista();
      } else if (a.tipo === 'trazo') extenderTrazo(a, e);
      else if (a.tipo === 'borrar') borrarEn(punto(e));
      else if (a.tipo === 'recta') { a.b = ajustarPunto(punto(e), a.a); vistaPrevia(a); }
    });

    async function soltar(e, cancelado) {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (pinza) {
        if (toques().length < 2) { pinza = null; bloqueo = ptrs.size > 0; }
        return;
      }
      if (bloqueo) { if (!ptrs.size) bloqueo = false; return; }
      const a = accion;
      if (!a || a.id !== e.pointerId) return;
      accion = null;
      if (cancelado) { mostrar(); return; }
      const p = enEscena(e);
      const fueToque = a.ini && Math.hypot(p.x - a.ini.x, p.y - a.ini.y) < 10;

      if (a.tipo === 'trazo') {
        extenderTrazo(a, e);
        a.t.p = simplificar(a.t.p);
        agregar(a.t);
      } else if (a.tipo === 'toque') {
        if (!fueToque) return;
        const t = await pedirTexto('Texto', 'Texto en el croquis', { placeholder: 'Ej. Baño, Escalera, Fachada norte' });
        if (t) agregar({ tipo: 'texto', x: Math.round(a.p[0]), y: Math.round(a.p[1]), texto: t, tam: CQ.texto, color });
      } else if (a.tipo === 'recta') {
        const largo = distancia(a.a, a.b);
        if (herr === 'eje') {
          const t = await pedirTexto('Eje', 'Nombre del eje', { valor: siguienteEje(trazos), placeholder: 'Ej. A o 1' });
          if (t) agregar({ tipo: 'eje', a: a.a, b: largo > CQ.radioEje ? a.b : null, texto: t, color });
          else mostrar();
        } else if (largo < 1) {
          mostrar();
          toast(herr === 'muro' ? 'Arrastra de un extremo del muro al otro' : 'Arrastra entre los dos puntos medidos');
        } else if (herr === 'muro') {
          agregar({ tipo: 'muro', a: a.a, b: a.b, color, ancho: CQ.muro });
        } else {
          const t = await pedirTexto('Cota', 'Medida', { placeholder: 'Ej. 4.20', decimal: true });
          if (t) agregar({ tipo: 'cota', a: a.a, b: a.b, texto: t, color });
          else mostrar();
        }
      }
    }
    escena.addEventListener('contextmenu', e => e.preventDefault());   // el clic derecho mueve la hoja
    escena.addEventListener('pointerup', e => soltar(e, false));
    escena.addEventListener('pointercancel', e => soltar(e, true));
    escena.addEventListener('wheel', e => {
      e.preventDefault();
      const p = enEscena(e);
      zoomEn(p.x, p.y, z * Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });

    // ── Botones ──
    const terminar = v => { ro.disconnect(); E.cerrar(); res(v); };
    const descartar = async () => {
      if (!cambios || await confirmar('¿Descartar los cambios del croquis?', { aceptar: 'Descartar', peligro: true })) terminar(null);
    };
    E.alEscape(descartar);
    ed.addEventListener('click', async e => {
      const zb = e.target.closest('[data-zoom]');
      if (zb) {
        const r = escena.getBoundingClientRect();
        zoomEn(r.width / 2, r.height / 2, z * +zb.dataset.zoom);
        return;
      }
      const seg = e.target.closest('.segmentado button');
      if (seg) {
        const grupo = seg.parentElement.dataset.grupo;
        seg.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('activo', b === seg));
        if (grupo === 'herr') {
          herr = seg.dataset.v;
          escena.dataset.herr = herr;
          ed.querySelector('#cq-ayuda').textContent = AYUDAS[herr];
        } else color = seg.dataset.v;
        return;
      }
      const acc = e.target.closest('[data-acc]')?.dataset.acc;
      if (acc === 'cancelar') descartar();
      else if (acc === 'deshacer') { if (historial.length) { trazos = historial.pop(); cambios = true; reconstruir(); } }
      else if (acc === 'ajustar') encajarHoja(true);
      else if (acc === 'limpiar') {
        if (trazos.length && await confirmar('¿Borrar todo el croquis?', { aceptar: 'Borrar', peligro: true })) { recordar(); trazos = []; cambios = true; reconstruir(); }
      } else if (acc === 'orientacion') {
        if (trazos.length || pines.length) { toast('La hoja solo se puede girar cuando está vacía'); return; }
        [W, H] = [H, W];
        c.width = W; c.height = H;
        base = lienzo(W, H); bx = base.getContext('2d');
        reconstruir();
        encajarHoja(true);
      } else if (acc === 'guardar') {
        mostrar();
        terminar({ canvas: c, ...E.valores(), croquis: { W, H, trazos } });
      }
    });
  });
}

function distSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const t = l ? limitar(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l, 0, 1) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
