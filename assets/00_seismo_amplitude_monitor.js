/* ===== Global style for context menu (rendered into document.body) ===== */
(function ensureMenuStyle(){
  if (!document.getElementById('seismo-menu-style')) {
    const s = document.createElement('style');
    s.id = 'seismo-menu-style';
    s.textContent = `
      .seismo-menu { position: fixed; width: 320px; max-width: calc(100vw - 12px); background:#1b1f27; color:#e8e8ea;
        border:1px solid #2a2d32; border-radius:10px; padding:10px; box-shadow: 0 12px 36px rgba(0,0,0,0.45); z-index: 2147483646;
        box-sizing: border-box; overflow: hidden; }
      .seismo-menu.hidden { display:none; }
      .seismo-menu h4 { margin: 0 0 8px 0; font: 600 13px ui-sans-serif, system-ui; color:#cfd2d8; }
      .seismo-menu .content { display:flex; flex-direction: column; gap: 8px; max-height: min(60vh, 420px); overflow: auto; padding-right: 2px; }
      .seismo-row { display:grid; grid-template-columns: minmax(120px, 1fr) minmax(90px, 1fr); align-items:center; gap:12px; }
      .seismo-row label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .seismo-row input[type="number"] { width: 100%; background:#101318; color:#e8e8ea; border:1px solid #2a2d32; border-radius:8px; padding:6px 8px; box-sizing: border-box; }
      .seismo-row input[type="color"] { width: 100%; height: 32px; background:#101318; border:1px solid #2a2d32; border-radius:8px; padding:0; box-sizing: border-box; }
      .seismo-actions { display:flex; gap:10px; justify-content:flex-end; margin-top:10px; }
      .seismo-actions button { background:#1f6feb; border:none; color:white; padding:8px 12px; border-radius:10px; font-weight:600; cursor:pointer; }
      .seismo-actions button.secondary { background:#2a2d32; }
    `;
    document.head.appendChild(s);
  }
})();

/** <seismo-amplitude-monitor> — high-perf canvas-based bars */
class SeismoAmplitudeMonitor extends HTMLElement {
  constructor() {
    super();
    this._root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host { --axis:#9aa0a6; --label:#e6e8eb; --muted:#9aa0a6; }
      .outer { position:relative; width:100%; height:100%; overflow: hidden; background: transparent; }
      :host(:hover) .outer, :host(:focus-within) .outer { overflow: auto; } /* show scrollbars only on hover/focus */
      canvas { position:absolute; inset:0; width:100%; height:100%; display:block; background: transparent; }
      .overlay { position:absolute; inset:8px 10px auto auto; font: 12px/1.2 ui-sans-serif, system-ui; color: var(--muted); pointer-events:none; }
    `;
    this._root.appendChild(style);

    const outer = document.createElement('div'); outer.className = 'outer';
    this._outer = outer;
    this._canvas = document.createElement('canvas');
    this._ctx = this._canvas.getContext('2d', { alpha: true, desynchronized: true });
    outer.appendChild(this._canvas);
    this._overlay = document.createElement('div'); this._overlay.className = 'overlay'; outer.appendChild(this._overlay);
    this._root.appendChild(outer);

    // floating menu in document.body
    this._menu = this._createGlobalMenu();

    // state
    this._devices = new Map();
    this._ordered = [];
    this._threshold = 10000;
    this._scaleTopFallback = 12000;
    this._channelKeys = ['E','N','Z'];
    this._channelLabelPrefix = 'CX';

    // appearance
    this._colors = { bar: '#39a0ff', over: '#ff4d57', thr: '#ffffff', grid: '#2a2d32' };
    this._spacing = { intra: 6, inter: 20 };
    this._minBarW = 10;
    this._maxBarW = 36;

    // animation
    this._running = true;
    this._lastT = performance.now();
    this._tau = 0.18;

    // events
    this.addEventListener('contextmenu', (e) => this._openMenu(e));
    this._onGlobalPointer = (ev) => { if (!this._menu.contains(ev.target)) this._hideMenu(); };
    this._onGlobalKey = (ev) => { if (ev.key === 'Escape') this._hideMenu(); };

    this._resizeObserver = new ResizeObserver(() => this._resize());
    this._resizeObserver.observe(this);
    this._resize();

    const loop = (t) => {
      if (!this._running) return;
      const dt = Math.max(0.0005, (t - this._lastT) / 1000);
      this._lastT = t;
      this._step(dt);
      this._draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  disconnectedCallback() {
    if (this._menu && this._menu.parentNode) this._menu.parentNode.removeChild(this._menu);
    document.removeEventListener('pointerdown', this._onGlobalPointer, true);
    document.removeEventListener('keydown', this._onGlobalKey, true);
  }

  // ===== Public API =====
  setThreshold(v) { this._threshold = (v === null || Number.isNaN(v)) ? null : Number(v); }
  setRange(maxAbs) { this._scaleTopFallback = Math.max(1, Number(maxAbs) || 12000); }
  updateDevice(id, values = {}, meta = undefined) {
    const dev = this._ensureDevice(id, meta);
    for (const k of this._channelKeys) {
      const v = values[k];
      if (v === null || v === undefined) continue;
      const target = Math.max(0, Math.abs(Number(v) || 0));
      dev.channels[k].target = target;
    }
  }
  pushSamples(id, samples = {}, meta = undefined) {
    const now = performance.now();
    const dev = this._ensureDevice(id, meta);
    for (const k of this._channelKeys) {
      const arr = samples[k];
      if (!arr) continue;
      let blockMax = 0;
      for (let i = 0; i < arr.length; i++) {
        const a = Math.abs(arr[i]);
        if (a > blockMax) blockMax = a;
      }
      const ch = dev.channels[k];
      const buf = ch.blocks;
      buf.push({ v: blockMax, t: now });
      while (buf.length > 0 && (now - buf[0].t) > 5200) buf.shift();
      let maxv = 0;
      for (let i = 0; i < buf.length; i++) if (buf[i].v > maxv) maxv = buf[i].v;
      ch.target = maxv;
    }
  }
  removeDevice(id) { if (this._devices.delete(String(id))) this._ordered = this._ordered.filter(d => d.id !== String(id)); }
  clearAll() { this._devices.clear(); this._ordered.length = 0; }

  // ===== Internal =====
  _createGlobalMenu() {
    const menu = document.createElement('div');
    menu.className = 'seismo-menu hidden';
    menu.innerHTML = `
      <h4>Параметры</h4>
      <div class="content">
        <div class="seismo-row"><label>Порог</label><input id="m-threshold" type="number" step="100"></div>
        <div class="seismo-row"><label>Цвет столбцов (норма)</label><input id="m-color-bar" type="color"></div>
        <div class="seismo-row"><label>Цвет столбцов (превышение)</label><input id="m-color-over" type="color"></div>
        <div class="seismo-row"><label>Цвет линии порога</label><input id="m-color-thr" type="color"></div>
        <div class="seismo-row"><label>Дистанция в группе (px)</label><input id="m-intra" type="number" min="0" step="1"></div>
        <div class="seismo-row"><label>Дистанция между датчиками (px)</label><input id="m-inter" type="number" min="0" step="1"></div>
      </div>
      <div class="seismo-actions">
        <button class="secondary" id="m-cancel">Отмена</button>
        <button id="m-apply">Применить</button>
      </div>
    `;
    document.body.appendChild(menu);
    return menu;
  }

  _openMenu(e) {
    e.preventDefault();
    this._menu.querySelector('#m-threshold').value = (this._threshold ?? '');
    this._menu.querySelector('#m-color-bar').value = this._toColor(this._colors.bar);
    this._menu.querySelector('#m-color-over').value = this._toColor(this._colors.over);
    this._menu.querySelector('#m-color-thr').value = this._toColor(this._colors.thr);
    this._menu.querySelector('#m-intra').value = this._spacing.intra;
    this._menu.querySelector('#m-inter').value = this._spacing.inter;

    this._menu.classList.remove('hidden');
    const vw = window.innerWidth, vh = window.innerHeight;
    const mw = Math.min(this._menu.offsetWidth || 320, vw - 6);
    const mh = Math.min(this._menu.offsetHeight || 200, vh - 6);
    let left = e.clientX, top = e.clientY;
    if (left + mw > vw) left = vw - mw - 6;
    if (top + mh > vh) top = vh - mh - 6;
    if (left < 6) left = 6;
    if (top < 6) top = 6;
    this._menu.style.left = left + 'px';
    this._menu.style.top = top + 'px';

    const apply = this._menu.querySelector('#m-apply');
    const cancel = this._menu.querySelector('#m-cancel');
    const onApply = () => {
      const thrStr = this._menu.querySelector('#m-threshold').value;
      this._threshold = (thrStr === '' ? null : Number(thrStr));
      this._colors.bar = this._menu.querySelector('#m-color-bar').value;
      this._colors.over = this._menu.querySelector('#m-color-over').value;
      this._colors.thr = this._menu.querySelector('#m-color-thr').value;
      this._spacing.intra = Math.max(0, Number(this._menu.querySelector('#m-intra').value) || 0);
      this._spacing.inter = Math.max(0, Number(this._menu.querySelector('#m-inter').value) || 0);
      this._hideMenu();
    };
    const onCancel = () => this._hideMenu();
    apply.onclick = onApply; cancel.onclick = onCancel;

    document.addEventListener('pointerdown', this._onGlobalPointer, true);
    document.addEventListener('keydown', this._onGlobalKey, true);
  }
  _hideMenu() {
    this._menu.classList.add('hidden');
    document.removeEventListener('pointerdown', this._onGlobalPointer, true);
    document.removeEventListener('keydown', this._onGlobalKey, true);
  }
  _toColor(c) {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = c; const s = ctx.fillStyle;
    if (s.startsWith('rgb')) {
      const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const r = Number(m[1]).toString(16).padStart(2,'0');
        const g = Number(m[2]).toString(16).padStart(2,'0');
        const b = Number(m[3]).toString(16).padStart(2,'0');
        return '#' + r + g + b;
      }
    }
    return c;
  }

  _ensureDevice(id, meta) {
    const key = String(id);
    let dev = this._devices.get(key);
    if (!dev) {
      dev = { id: key, label: (meta && meta.label) || String(id),
              channels: { E: this._makeChannel(), N: this._makeChannel(), Z: this._makeChannel() },
              crossed: { E:false, N:false, Z:false } };
      this._devices.set(key, dev);
      this._ordered.push(dev);
    } else if (meta && meta.label !== undefined) {
      dev.label = meta.label;
    }
    return dev;
  }
  _makeChannel() { return { value: 0, target: 0, blocks: [] }; }

  _resize() {
    const rect = this._outer.getBoundingClientRect();
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const w = Math.max(100, rect.width|0), h = Math.max(80, rect.height|0);
    this._canvas.width = Math.floor(w * dpr);
    this._canvas.height = Math.floor(h * dpr);
    this._canvas.style.width = w + 'px';
    this._canvas.style.height = h + 'px';
    this._dpr = dpr;
  }

  _step(dt) {
    if (this._ordered.length === 0) return;
    const k = 1 - Math.exp(-dt / this._tau);
    const thr = this._threshold;
    for (const dev of this._ordered) {
      for (const chName of this._channelKeys) {
        const ch = dev.channels[chName];
        ch.value += (ch.target - ch.value) * k;
        if (thr != null) {
          const above = ch.value >= thr;
          if (above && !dev.crossed[chName]) {
            dev.crossed[chName] = true;
            this.dispatchEvent(new CustomEvent('thresholdcross', { detail: { id: dev.id, channel: chName, value: ch.value, threshold: thr }}));
          } else if (!above && dev.crossed[chName]) dev.crossed[chName] = false;
        }
      }
    }
  }

  _draw() {
    const ctx = this._ctx; if (!ctx) return;
    const dpr = this._dpr || 1;

    const outerRect = this._outer.getBoundingClientRect();
    const visibleCSSW = Math.max(100, outerRect.width|0);
    const visibleCSSH = Math.max(80, outerRect.height|0);

    const padLcss = 46, padRcss = 10, padTcss = 10, padBcss = 46;
    const padL = padLcss * dpr, padR = padRcss * dpr, padT = padTcss * dpr, padB = padBcss * dpr;

    const intraCSS = this._spacing.intra, interCSS = this._spacing.inter;
    const devCount = this._ordered.length;

    const minBarCSS = this._minBarW;
    const maxBarCSS = this._maxBarW;
    const visiblePlotCSSW = Math.max(10, visibleCSSW - padLcss - padRcss);

    let requiredPlotCSSW = 0;
    if (devCount > 0) requiredPlotCSSW = devCount * (3*minBarCSS + 2*intraCSS) + (devCount-1) * interCSS;

    let barCSS;
    let useScroll = false;
    if (requiredPlotCSSW <= visiblePlotCSSW) {
      const totalGaps = (devCount>0) ? (devCount-1)*interCSS + devCount*2*intraCSS : 0;
      barCSS = (devCount>0) ? Math.floor((visiblePlotCSSW - totalGaps) / (devCount*3)) : maxBarCSS;
      barCSS = Math.max(minBarCSS, Math.min(maxBarCSS, barCSS));
    } else {
      barCSS = minBarCSS;
      useScroll = true;
    }

    const barW = barCSS * dpr;
    const plotCSSW = useScroll ? requiredPlotCSSW : Math.max(10, visiblePlotCSSW);
    const canvasCSSW = Math.ceil(padLcss + plotCSSW + padRcss);
    const canvasCSSH = visibleCSSH;

    const desiredPxW = Math.floor(canvasCSSW * dpr);
    const desiredPxH = Math.floor(canvasCSSH * dpr);
    if (this._canvas.width !== desiredPxW || this._canvas.height !== desiredPxH ||
        parseInt(this._canvas.style.width||'0') !== canvasCSSW || parseInt(this._canvas.style.height||'0') !== canvasCSSH) {
      this._canvas.width = desiredPxW;
      this._canvas.height = desiredPxH;
      this._canvas.style.width = canvasCSSW + 'px';
      this._canvas.style.height = canvasCSSH + 'px';
      return; // след. кадр перерисует уже в новом размере
    }

    const W = this._canvas.width, H = this._canvas.height;
    ctx.save();
    ctx.clearRect(0,0,W,H);

    const styles = getComputedStyle(this);
    const x0 = padL, y0 = H - padB;
    const plotW = Math.max(10, W - padL - padR);
    const plotH = Math.max(10, H - padT - padB);

    const thr = this._threshold;
    const scaleTop = (thr != null) ? Math.max(1, 2*thr) : this._scaleTopFallback;

    // grid
    ctx.lineWidth = 1*dpr;
    ctx.strokeStyle = this._colors.grid || '#2a2d32';
    ctx.beginPath();
    const gridStep = this._chooseGridStep(scaleTop);
    for (let a=0; a<=scaleTop; a+=gridStep) {
      const y = y0 - (a/scaleTop)*plotH;
      ctx.moveTo(x0, y); ctx.lineTo(x0 + plotW, y);
    }
    ctx.stroke();

    // axes
    ctx.strokeStyle = styles.getPropertyValue('--axis') || '#9aa0a6';
    ctx.beginPath(); ctx.moveTo(x0, y0 - plotH); ctx.lineTo(x0, y0); ctx.lineTo(x0 + plotW, y0); ctx.stroke();

    // labels
    ctx.fillStyle = styles.getPropertyValue('--label') || '#e6e8eb';
    ctx.font = `${10*dpr}px ui-sans-serif`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let a=0; a<=scaleTop; a+=gridStep) {
      const y = y0 - (a/scaleTop)*plotH;
      ctx.fillText(String(a), x0 - 6*dpr, y);
    }

    // threshold
    if (thr != null) {
      const y = y0 - plotH/2; // порог по центру шкалы
      ctx.save();
      ctx.strokeStyle = this._colors.thr || '#ffffff';
      ctx.lineWidth = 2*dpr;
      ctx.setLineDash([8*dpr, 6*dpr]);
      ctx.shadowColor = 'rgba(255,255,255,0.55)';
      ctx.shadowBlur = 2*dpr;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + plotW, y); ctx.stroke();
      ctx.restore();
    }

    // bars
    const intra = this._spacing.intra * dpr, inter = this._spacing.inter * dpr;
    let x = x0;
    for (let i=0;i<devCount;i++) {
      const dev = this._ordered[i];
      if (i>0) x += inter;
      const gx = x;
      const chs = this._channelKeys;
      for (let j=0;j<chs.length;j++) {
        const ch = dev.channels[chs[j]];
        const v = Math.max(0, ch.value);
        const h = Math.min(plotH, (v/scaleTop) * plotH);
        const bx = gx + j*(barW + intra);
        const by = y0 - h;
        const over = (thr != null) && (v >= thr);
        ctx.fillStyle = over ? (this._colors.over || '#ff4d57') : (this._colors.bar || '#39a0ff');
        ctx.fillRect(bx, by, barW, h);
        ctx.lineWidth = 1*dpr;
        ctx.strokeStyle = 'rgba(207,210,216,0.1)';
        ctx.strokeRect(bx+0.5*dpr, by+0.5*dpr, Math.max(0, barW-1*dpr), Math.max(0, h-1*dpr));
        // channel label
        ctx.save();
        ctx.translate(bx + barW/2, y0 + 14*dpr);
        ctx.rotate(-Math.PI/8);
        ctx.fillStyle = styles.getPropertyValue('--muted') || '#9aa0a6';
        ctx.font = `${10*dpr}px ui-sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(this._channelLabelPrefix + chs[j], 0, 0);
        ctx.restore();
      }
      // device label
      const centerX = gx + (3*barW + 2*intra)/2;
      ctx.save();
      ctx.translate(centerX, y0 + 30*dpr);
      ctx.rotate(-Math.PI/8);
      ctx.fillStyle = styles.getPropertyValue('--label') || '#e6e8eb';
      ctx.font = `${11*dpr}px ui-sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(dev.label, 0, 0);
      ctx.restore();

      x = gx + (3*barW + 2*intra);
    }

    this._overlay.textContent = (thr != null) ? `Порог: ${Math.round(thr)} — центр шкалы` : `Порог: выкл.`;
    ctx.restore();
  }

  _chooseGridStep(maxAbs) {
    const steps = [500, 1000, 2000, 2500, 5000];
    for (let i=0;i<steps.length;i++) { if (maxAbs/steps[i] <= 8) return steps[i]; }
    return Math.max(1000, Math.round(maxAbs/8));
  }
}

// безопасная регистрация под hot-reload Dash
if (!customElements.get('seismo-amplitude-monitor')) {
  customElements.define('seismo-amplitude-monitor', SeismoAmplitudeMonitor);
}
