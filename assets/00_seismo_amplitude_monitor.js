/* ===== Global style for context menu (rendered into document.body) ===== */
(function ensureMenuStyle(){
  if (!document.getElementById('seismo-menu-style')) {
    const s = document.createElement('style');
    s.id = 'seismo-menu-style';
    s.textContent = `
      .seismo-menu { position: fixed; width: 360px; max-width: calc(100vw - 12px); background:#1b1f27; color:#e8e8ea;
        border:1px solid #2a2d32; border-radius:10px; padding:10px; box-shadow: 0 12px 36px rgba(0,0,0,0.45); z-index: 2147483646;
        box-sizing: border-box; overflow: hidden; }
      .seismo-menu.hidden { display:none; }
      .seismo-menu h4 { margin: 0 0 8px 0; font: 600 13px ui-sans-serif, system-ui; color:#cfd2d8; }
      .seismo-menu .content { display:flex; flex-direction: column; gap: 8px; max-height: min(60vh, 460px); overflow: auto; padding-right: 2px; }
      .seismo-row { display:grid; grid-template-columns: minmax(160px, 1fr) minmax(120px, 1fr); align-items:center; gap:12px; }
      .seismo-row label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .seismo-row input[type="number"], .seismo-row input[type="text"], .seismo-row select {
        width: 100%; background:#101318; color:#e8e8ea; border:1px solid #2a2d32; border-radius:8px; padding:6px 8px; box-sizing: border-box;
      }
      .seismo-row input[type="checkbox"] { width: 18px; height: 18px; }
      .seismo-row input[type="color"] { width: 100%; height: 32px; background:#101318; border:1px solid #2a2d32; border-radius:8px; padding:0; box-sizing: border-box; }
      .seismo-actions { display:flex; gap:10px; justify-content:flex-end; margin-top:10px; }
      .seismo-actions button { background:#1f6feb; border:none; color:white; padding:8px 12px; border-radius:10px; font-weight:600; cursor:pointer; }
      .seismo-actions button.secondary { background:#2a2d32; }
      .seismo-devlist { border:1px solid #2a2d32; border-radius:8px; padding:6px; max-height:160px; overflow:auto; }
      .seismo-dev { display:flex; align-items:center; gap:8px; padding:4px 2px; }
      .seismo-dev span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    `;
    document.head.appendChild(s);
  }
})();

/** <seismo-amplitude-monitor> — bars + notifications + WATERFALL signals (top→down) */
class SeismoAmplitudeMonitor extends HTMLElement {
  constructor() {
    super();
    this._root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host { --axis:#9aa0a6; --label:#e6e8eb; --muted:#9aa0a6; }
      .outer { position:relative; width:100%; height:100%; overflow: hidden; background: transparent; }
      :host(:hover) .outer, :host(:focus-within) .outer { overflow: auto; }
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

    // меню вне shadow
    this._menu = this._createGlobalMenu();

    // state
    this._devices = new Map();
    this._ordered = [];
    this._threshold = 10000;
    this._scaleTopFallback = 12000;
    this._channelKeys = ['E','N','Z'];
    this._channelLabelPrefix = 'CX';

    // theme & appearance
    this._theme = 'dark';
    this._palettes = {
      dark:  { axis:'#b8bcc2', label:'#f2f3f5', muted:'#c3c7cd', grid:'#2a2d32', bg:'#000000' },
      light: { axis:'#5f6368', label:'#1f1f1f', muted:'#6b6f75', grid:'#e0e3e7', bg:'#ffffff' },
    };
    // Цвета: zero — для нуля, thrBar — для столбца при пороге и выше, thrLine — линия порога
    this._colors = { zero: '#39a0ff', thrBar: '#ff4d57', thrLine: '#ffffff' };

    // bars источник
    this._barsMode = 'none'; // 'none' | 'bufferMax' | 'bufferMean'

    // размещение
    this._spacing = { intra: 6, inter: 20 };
    this._minBarW = 10;
    this._maxBarW = 36;

    // notifications (визуальные параметры)
    this._notif = {
      fadeInMs: 220, fadeOutMs: 260,
      lineHcss: 18, // высота строки в px (CSS)
      vGapCss: 2,
      hPadCss: 8, vPadCss: 4,
      radiusCss: 6,
    };

    // WATERFALL signals
    this._sig = {
      enabled: false,
      timeLimitMs: 1000,
      fps: 60,
      minPointsPerFrame: 240,          // минимум точек на кадр
      colors: { E:'#39a0ff', N:'#2ecc71', Z:'#ff4d57' },
    };
    this._sigLastDraw = 0;
    this._sigLayer = document.createElement('canvas');
    this._sigCtx = this._sigLayer.getContext('2d', { alpha: true });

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
    this._applyTheme();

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
    if (this._resizeObserver) this._resizeObserver.disconnect();
  }

  // ===== Public API =====
  setThreshold(v) { this._threshold = (v === null || Number.isNaN(v)) ? null : Number(v); }
  setRange(maxAbs) { this._scaleTopFallback = Math.max(1, Number(maxAbs) || 12000); }
  setTheme(mode) {
    const m = (String(mode||'').toLowerCase()==='light') ? 'light' : 'dark';
    this._theme = m; this._applyTheme();
  }
  setSignalsEnabled(flag){ this._sig.enabled = !!flag; }
  setSignalConfig(cfg = {}) {
    if ('timeLimitMs' in cfg) this._sig.timeLimitMs = Math.max(50, Number(cfg.timeLimitMs)||1000);
    if ('fps' in cfg) this._sig.fps = Math.max(1, Math.min(120, Number(cfg.fps)||60));
    if ('minPointsPerFrame' in cfg) this._sig.minPointsPerFrame = Math.max(1, Number(cfg.minPointsPerFrame)||240);
    if ('minStep' in cfg) this._sig.minPointsPerFrame = Math.max(1, Number(cfg.minStep)||240); // back-compat
    if ('barsMode' in cfg) this.setBarsMode(cfg.barsMode);
  }
  setBarsMode(mode){
    const m = String(mode||'none').toLowerCase();
    this._barsMode = (m==='buffmax' || m==='buffermax') ? 'bufferMax'
                  : (m==='buffmean' || m==='buffermean') ? 'bufferMean'
                  : 'none';
  }
  getDeviceIds() { return this._ordered.map(d => d.id); }

  updateDevice(id, values = {}, meta = undefined) {
    const dev = this._ensureDevice(id, meta);
    for (const k of this._channelKeys) {
      const v = values[k];
      if (v === null || v === undefined) continue;
      const target = Math.max(0, Math.abs(Number(v) || 0));
      dev.channels[k].target = target;
    }
  }

  // Back-compat
  pushSamples(id, samples = {}, meta = undefined) {
    const arrE = samples.E || null, arrN = samples.N || null, arrZ = samples.Z || null;
    this.UpdateSignals(id, arrE, arrN, arrZ, meta);
  }

  /**
   * UpdateSignals(devid, cxe_arr, cxn_arr, cxz_arr)
   * Буферизуем сегменты для waterfall и апдейтим столбцы (если режим 'none' — по блочному максимуму).
   * Частота считаем 1кГц => 1 sample ≈ 1мс.
   */
  UpdateSignals(id, cxe_arr=null, cxn_arr=null, cxz_arr=null, meta=undefined) {
    const now = performance.now();
    const dev = this._ensureDevice(id, meta);

    const toF32 = (arr) => {
      if (!arr) return null;
      if (ArrayBuffer.isView(arr)) return (arr instanceof Float32Array) ? arr : Float32Array.from(arr);
      return Float32Array.from(arr);
    };

    const pushOne = (key, arrIn) => {
      const a = toF32(arrIn);
      if (!a || a.length === 0) return;

      // обновление баров (только когда barsMode='none')
      if (this._barsMode === 'none') {
        let blockMax = 0;
        for (let i=0;i<a.length;i++){ const v = Math.abs(a[i]); if (v>blockMax) blockMax=v; }
        const ch = dev.channels[key];
        const buf = ch.blocks; buf.push({ v:blockMax, t:now });
        while (buf.length > 0 && (now - buf[0].t) > 5200) buf.shift();
        let maxv = 0; for (let i=0;i<buf.length;i++) if (buf[i].v>maxv) maxv=buf[i].v;
        ch.target = maxv;
      }

      // WATERFALL: добавляем сегмент
      const seg = { arr: a, t0: now - a.length, dt: 1, ofs: 0 };
      const q = dev.sig.buf[key];
      q.push(seg);

      // ограничение хвоста по времени (≈2× окно)
      const keepMs = this._sig.timeLimitMs * 2;
      const cutoff = now - keepMs;
      while (q.length) {
        const s = q[0];
        const segEnd = s.t0 + s.arr.length * s.dt;
        if (segEnd <= cutoff) q.shift(); else break;
      }
      if (q.length > 400) q.splice(0, q.length - 400);
    };

    pushOne('E', cxe_arr);
    pushOne('N', cxn_arr);
    pushOne('Z', cxz_arr);
  }

  // notifications
  sendNotification(id, message, timespan) {
    const dev = this._ensureDevice(id);
    const msg = String(message || '').trim();
    if (!msg) return;
    const ms = this._parseTimespan(timespan);
    const now = performance.now();
    if (!dev.notifications) dev.notifications = new Map();
    const key = msg;
    let n = dev.notifications.get(key);
    if (n) { n.expiresAt = now + ms; }
    else { n = { msg, createdAt: now, expiresAt: now + ms }; dev.notifications.set(key, n); }
  }
  SendNotification(id, message, timespan) { this.sendNotification(id, message, timespan); }

  removeDevice(id) { if (this._devices.delete(String(id))) this._ordered = this._ordered.filter(d => d.id !== String(id)); }
  clearAll() { this._devices.clear(); this._ordered.length = 0; }

  // ===== Internal =====
  _applyTheme(){
    const pal = this._palettes[this._theme] || this._palettes.dark;
    this._outer.style.background = pal.bg; // фон: чёрный/белый
    this.style.setProperty('--axis', pal.axis);
    this.style.setProperty('--label', pal.label);
    this.style.setProperty('--muted', pal.muted);
    this._gridColor = pal.grid;
    this._bgColor = pal.bg;
    this._axisColor = pal.axis;
    this._labelColor = pal.label;
    this._mutedColor = pal.muted;
  }
  _parseTimespan(t) {
    if (t == null) return 2000;
    if (typeof t === 'number' && isFinite(t)) return Math.max(1, t|0);
    const s = String(t).trim().toLowerCase();
    if (s.endsWith('ms')) return Math.max(1, parseFloat(s));
    if (s.endsWith('s')) return Math.max(1, Math.round(parseFloat(s)*1000));
    const n = Number(s); if (isFinite(n)) return Math.max(1, n|0);
    return 2000;
  }
  _createGlobalMenu() {
    const menu = document.createElement('div');
    menu.className = 'seismo-menu hidden';
    menu.innerHTML = `
      <h4>Параметры</h4>
      <div class="content">
        <div class="seismo-row"><label>Тема</label>
          <select id="m-theme"><option value="dark">Тёмная</option><option value="light">Светлая</option></select>
        </div>
        <div class="seismo-row"><label>Порог</label><input id="m-threshold" type="number" step="100"></div>

        <div class="seismo-row"><label>Цвет нуля (столбцы)</label><input id="m-color-zero" type="color"></div>
        <div class="seismo-row"><label>Цвет порога (столбцы)</label><input id="m-color-thrbar" type="color"></div>
        <div class="seismo-row"><label>Цвет линии порога</label><input id="m-color-thrline" type="color"></div>

        <div class="seismo-row"><label>Источник столбцов</label>
          <select id="m-bars-mode">
            <option value="none">Ручной (updateDevice)</option>
            <option value="bufferMax">Макс. в буфере</option>
            <option value="bufferMean">Среднее в буфере</option>
          </select>
        </div>

        <div class="seismo-row"><label>Дистанция в группе (px)</label><input id="m-intra" type="number" min="0" step="1"></div>
        <div class="seismo-row"><label>Дистанция между датчиками (px)</label><input id="m-inter" type="number" min="0" step="1"></div>

        <hr style="border:none;border-top:1px solid #2a2d32;margin:4px 0;">

        <div class="seismo-row"><label>Показывать сигналы</label><input id="m-sig-enabled" type="checkbox"></div>
        <div class="seismo-row"><label>Окно сигнала (мс)</label><input id="m-sig-tl" type="number" min="50" step="50"></div>
        <div class="seismo-row"><label>FPS (целевая)</label><input id="m-sig-fps" type="number" min="1" max="120" step="1"></div>
        <div class="seismo-row"><label>Мин. точек/кадр</label><input id="m-sig-minpts" type="number" min="1" step="1"></div>

        <div class="seismo-row" style="align-items:start;">
          <label>Устройства</label>
          <div class="seismo-devlist" id="m-devlist"><div style="opacity:.7">Нет устройств</div></div>
        </div>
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
    const q = (sel)=>this._menu.querySelector(sel);
    q('#m-theme').value = this._theme;

    q('#m-threshold').value = (this._threshold ?? '');
    q('#m-color-zero').value = this._toColor(this._colors.zero);
    q('#m-color-thrbar').value = this._toColor(this._colors.thrBar);
    q('#m-color-thrline').value = this._toColor(this._colors.thrLine);

    q('#m-bars-mode').value = this._barsMode;

    q('#m-intra').value = this._spacing.intra;
    q('#m-inter').value = this._spacing.inter;

    q('#m-sig-enabled').checked = !!this._sig.enabled;
    q('#m-sig-tl').value = this._sig.timeLimitMs;
    q('#m-sig-fps').value = this._sig.fps;
    q('#m-sig-minpts').value = this._sig.minPointsPerFrame;

    // заполняем список устройств
    const list = q('#m-devlist');
    list.innerHTML = '';
    if (this._ordered.length === 0) {
      list.innerHTML = '<div style="opacity:.7">Нет устройств</div>';
    } else {
      for (const dev of this._ordered) {
        const row = document.createElement('label');
        row.className = 'seismo-dev';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !dev.hidden;
        cb.dataset.id = dev.id;
        const span = document.createElement('span');
        span.textContent = `${dev.label} (${dev.id})`;
        row.appendChild(cb); row.appendChild(span);
        list.appendChild(row);
      }
    }

    this._menu.classList.remove('hidden');
    const vw = window.innerWidth, vh = window.innerHeight;
    const mw = Math.min(this._menu.offsetWidth || 360, vw - 6);
    const mh = Math.min(this._menu.offsetHeight || 240, vh - 6);
    let left = e.clientX, top = e.clientY;
    if (left + mw > vw) left = vw - mw - 6;
    if (top + mh > vh) top = vh - mh - 6;
    if (left < 6) left = 6; if (top < 6) top = 6;
    this._menu.style.left = left + 'px'; this._menu.style.top = top + 'px';

    const apply = q('#m-apply'), cancel = q('#m-cancel');
    const onApply = () => {
      const thrStr = q('#m-threshold').value;
      this._threshold = (thrStr === '' ? null : Number(thrStr));

      this._colors.zero   = q('#m-color-zero').value;
      this._colors.thrBar = q('#m-color-thrbar').value;
      this._colors.thrLine= q('#m-color-thrline').value;

      this.setBarsMode(q('#m-bars-mode').value);

      this._spacing.intra = Math.max(0, Number(q('#m-intra').value) || 0);
      this._spacing.inter = Math.max(0, Number(q('#m-inter').value) || 0);

      this._sig.enabled = !!q('#m-sig-enabled').checked;
      this._sig.fps = Math.max(1, Math.min(120, Number(q('#m-sig-fps').value) || 60));
      this._sig.timeLimitMs = Math.max(50, Number(q('#m-sig-tl').value) || 1000);
      this._sig.minPointsPerFrame = Math.max(1, Number(q('#m-sig-minpts').value) || 240);

      // применяем видимость устройств
      const boxes = list.querySelectorAll('input[type="checkbox"][data-id]');
      boxes.forEach(cb => {
        const id = cb.dataset.id;
        const dev = this._devices.get(id);
        if (dev) dev.hidden = !cb.checked;
      });

      this.setTheme(q('#m-theme').value);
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
    if (!ctx) return c;
    ctx.fillStyle = c; const s = ctx.fillStyle;
    if (s && s.startsWith('rgb')) {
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
      dev = {
        id: key,
        label: (meta && meta.label) || String(id),
        hidden: false,
        channels: { E: this._makeChannel(), N: this._makeChannel(), Z: this._makeChannel() },
        crossed: { E:false, N:false, Z:false },
        notifications: new Map(),
        sig: { buf: { E:[], N:[], Z:[] } },
      };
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

    // sync signal layer
    this._sigLayer.width = this._canvas.width;
    this._sigLayer.height = this._canvas.height;
    this._sigLayer.style.width = this._canvas.style.width;
    this._sigLayer.style.height = this._canvas.style.height;

    this._sigLastDraw = 0;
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
      if (dev.notifications && dev.notifications.size) {
        const now = performance.now();
        for (const [key, n] of dev.notifications) {
          if (now - n.expiresAt > (this._notif.fadeOutMs + 50)) dev.notifications.delete(key);
        }
      }
    }
  }

  _draw() {
    const ctx = this._ctx; if (!ctx) return;
    const dpr = this._dpr || 1;
    const palGrid = this._gridColor || '#2a2d32';
    const palBG   = this._bgColor   || '#000';

    const now = performance.now();

    // фиксированные отступы (уведомления теперь не влияют на паддинги)
    const padLcss = 46, padRcss = 10, padBcss = 46, padTcss = 10;
    const padL = padLcss * dpr, padR = padRcss * dpr, padT = padTcss * dpr, padB = padBcss * dpr;

    const outerRect = this._outer.getBoundingClientRect();
    const visibleCSSW = Math.max(100, outerRect.width|0);
    const visibleCSSH = Math.max(80, outerRect.height|0);

    const intraCSS = this._spacing.intra, interCSS = this._spacing.inter;

    // используем только видимые устройства в раскладке
    const visibleDevices = this._ordered.filter(d => !d.hidden);
    const devCount = visibleDevices.length;

    const minBarCSS = this._minBarW, maxBarCSS = this._maxBarW;
    const visiblePlotCSSW = Math.max(10, visibleCSSW - padLcss - padRcss);

    let requiredPlotCSSW = 0;
    if (devCount > 0) requiredPlotCSSW = devCount * (3*minBarCSS + 2*intraCSS) + (devCount-1) * interCSS;

    let barCSS, useScroll = false;
    if (requiredPlotCSSW <= visiblePlotCSSW) {
      const totalGaps = (devCount>0) ? (devCount-1)*interCSS + devCount*2*intraCSS : 0;
      barCSS = (devCount>0) ? Math.floor((visiblePlotCSSW - totalGaps) / (devCount*3)) : maxBarCSS;
      barCSS = Math.max(minBarCSS, Math.min(maxBarCSS, barCSS));
    } else { barCSS = minBarCSS; useScroll = true; }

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

      this._sigLayer.width = this._canvas.width;
      this._sigLayer.height = this._canvas.height;
      this._sigLayer.style.width = this._canvas.style.width;
      this._sigLayer.style.height = this._canvas.style.height;

      return;
    }

    const W = this._canvas.width, H = this._canvas.height;
    ctx.save();
    // фон
    ctx.fillStyle = palBG; ctx.fillRect(0,0,W,H);

    const x0 = padL, y0 = H - padB;
    const plotW = Math.max(10, W - padL - padR);
    const plotH = Math.max(10, H - padT - padB);

    const thr = this._threshold;
    const scaleTop = (thr != null) ? Math.max(1, 2*thr) : this._scaleTopFallback;

    // grid
    ctx.lineWidth = 1*dpr; ctx.strokeStyle = palGrid;
    ctx.beginPath();
    const gridStep = this._chooseGridStep(scaleTop);
    for (let a=0; a<=scaleTop; a+=gridStep) {
      const y = y0 - (a/scaleTop)*plotH;
      ctx.moveTo(x0, y); ctx.lineTo(x0 + plotW, y);
    }
    ctx.stroke();

    // axes
    ctx.strokeStyle = this._axisColor || '#9aa0a6';
    ctx.beginPath(); ctx.moveTo(x0, y0 - plotH); ctx.lineTo(x0, y0); ctx.lineTo(x0 + plotW, y0); ctx.stroke();

    // labels
    ctx.fillStyle = this._labelColor || '#e6e8eb';
    ctx.font = `${10*dpr}px ui-sans-serif`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let a=0; a<=scaleTop; a+=gridStep) { const y = y0 - (a/scaleTop)*plotH; ctx.fillText(String(a), x0 - 6*dpr, y); }

    // линия порога (центр шкалы)
    if (thr != null) {
      const y = y0 - plotH/2;
      ctx.save();
      ctx.strokeStyle = this._colors.thrLine || '#ffffff';
      ctx.lineWidth = 2*dpr; ctx.setLineDash([8*dpr, 6*dpr]);
      ctx.shadowColor = (this._theme==='dark' ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.25)');
      ctx.shadowBlur = 2*dpr;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + plotW, y); ctx.stroke();
      ctx.restore();
    }

    // bars + layout
    const intra = this._spacing.intra * dpr, inter = this._spacing.inter * dpr;
    let x = x0;
    const devRects = [];
    for (let i=0;i<visibleDevices.length;i++) {
      const dev = visibleDevices[i];
      if (i>0) x += inter;
      const gx = x;
      const deviceWidth = (3*barW + 2*intra);
      const chs = this._channelKeys;

      for (let j=0;j<chs.length;j++) {
        const key = chs[j];
        const ch = dev.channels[key];
        const v = Math.max(0, ch.value);
        const h = Math.min(plotH, (v/scaleTop) * plotH);
        const bx = gx + j*(barW + intra);
        const by = y0 - h;

        // цвет по градиенту ноль→порог
        ctx.fillStyle = this._barColorForValue(v, thr, scaleTop);
        ctx.fillRect(bx, by, barW, h);
        ctx.lineWidth = 1*dpr; ctx.strokeStyle = (this._theme==='dark'?'rgba(255,255,255,0.08)':'rgba(0,0,0,0.08)');
        ctx.strokeRect(bx+0.5*dpr, by+0.5*dpr, Math.max(0, barW-1*dpr), Math.max(0, h-1*dpr));

        // channel label
        ctx.save();
        ctx.translate(bx + barW/2, y0 + 14*dpr);
        ctx.rotate(-Math.PI/8);
        ctx.fillStyle = this._mutedColor || '#9aa0a6';
        ctx.font = `${10*dpr}px ui-sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(this._channelLabelPrefix + key, 0, 0);
        ctx.restore();
      }

      // device label
      const centerX = gx + deviceWidth/2;
      ctx.save();
      ctx.translate(centerX, y0 + 30*dpr);
      ctx.rotate(-Math.PI/8);
      ctx.fillStyle = this._labelColor || '#e6e8eb';
      ctx.font = `${11*dpr}px ui-sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(dev.label, 0, 0);
      ctx.restore();

      devRects.push({ dev, gx, deviceWidth });
      x = gx + deviceWidth;
    }

    // === WATERFALL: TOP -> DOWN, окно timelimit ===
    if (this._sig.enabled) {
      const needRedrawSig = (now - this._sigLastDraw) >= (1000 / Math.max(1, this._sig.fps)) - 1;
      if (needRedrawSig) {
        this._sigLastDraw = now;
        const sctx = this._sigCtx;
        sctx.clearRect(0,0,this._sigLayer.width,this._sigLayer.height);

        const windowStart = now - this._sig.timeLimitMs;

        for (const {dev, gx} of devRects) {
          const chs = this._channelKeys;
          for (let j=0;j<chs.length;j++) {
            const key = chs[j];
            const bx = gx + j*(barW + intra);
            const cx = bx + barW/2;

            const buf = dev.sig?.buf?.[key];
            if (!buf || buf.length === 0) continue;

            // подрежем что левее окна
            while (buf.length) {
              const s = buf[0];
              const segEnd = s.t0 + s.arr.length * s.dt;
              if (segEnd <= windowStart) { buf.shift(); continue; }
              s.ofs = Math.max(0, Math.floor((windowStart - s.t0) / s.dt));
              if (s.ofs >= s.arr.length) { buf.shift(); continue; }
              break;
            }
            if (!buf.length) continue;

            // считаем total, amax, meanAbs
            let total = 0, amax = 0, sumAbs = 0, cntAbs = 0;
            for (let si=0; si<buf.length; si++){
              const seg = buf[si];
              const startIdx = Math.max(seg.ofs || 0, Math.ceil((windowStart - seg.t0) / seg.dt));
              const endIdx   = Math.min(seg.arr.length - 1, Math.floor((now - seg.t0) / seg.dt));
              if (endIdx >= startIdx) {
                const n = endIdx - startIdx + 1;
                total += n;
                for (let k=startIdx; k<=endIdx; k++){
                  const av = Math.abs(seg.arr[k]); 
                  if (av>amax) amax = av;
                  sumAbs += av; cntAbs++;
                }
              }
            }
            if (amax <= 0) amax = 1;

            // адаптивные столбцы от буфера
            if (this._barsMode !== 'none') {
              const ch = dev.channels[key];
              if (this._barsMode === 'bufferMax') ch.target = amax;
              else if (this._barsMode === 'bufferMean') ch.target = cntAbs ? (sumAbs / cntAbs) : 0;
            }

            // stride под целевое число точек
            const targetPts = Math.max(this._sig.minPointsPerFrame, Math.floor(plotH));
            const stride = Math.max(1, Math.ceil(total / targetPts));
            const half = Math.max(1, (barW*0.48)|0);

            // рисуем (клип под столбец)
            sctx.save();
            sctx.beginPath();
            sctx.rect(bx, padT, barW, plotH);
            sctx.clip();

            sctx.lineWidth = 1.5*dpr;
            sctx.lineJoin = 'round'; sctx.lineCap = 'round';
            sctx.strokeStyle = this._sig.colors[key] || '#fff';

            let first = true;
            let yPrev = -Infinity;

            for (let si = buf.length - 1; si >= 0; si--) {
              const seg = buf[si];
              const startIdx = Math.max(seg.ofs || 0, Math.ceil((windowStart - seg.t0) / seg.dt));
              const endIdx   = Math.min(seg.arr.length - 1, Math.floor((now - seg.t0) / seg.dt));
              if (endIdx < startIdx) continue;

              for (let idx = endIdx; idx >= startIdx; idx -= stride) {
                const t = seg.t0 + idx * seg.dt;
                const v = seg.arr[idx];

                const y = padT + ((now - t) / this._sig.timeLimitMs) * plotH; // вверх->вниз
                const dx = Math.max(-half, Math.min(half, (v/amax) * half));
                const x = cx + dx;

                if (first) { sctx.beginPath(); sctx.moveTo(x, y); first = false; }
                else { if (y < yPrev) sctx.moveTo(x, y); else sctx.lineTo(x, y); }
                yPrev = y;
              }
            }
            sctx.stroke();
            sctx.restore();
          }
        }
      }
      ctx.drawImage(this._sigLayer, 0, 0);
    }

    // === notifications per device (в верхней части области устройства, строго внутри) ===
    const notifLineH = this._notif.lineHcss * dpr;
    const notifVGap  = this._notif.vGapCss * dpr;
    const notifHPad  = this._notif.hPadCss * dpr;
    const notifVPad  = this._notif.vPadCss * dpr;
    const notifRadius= this._notif.radiusCss * dpr;

    const bgDark  = 'rgba(0,0,0,0.80)';
    const bgLight = 'rgba(0,0,0,0.78)'; // на светлой теме тоже тёмный фон для контраста
    const textCol = '#ffffff';

    for (const {dev, gx, deviceWidth} of devRects) {
      if (!dev.notifications || !dev.notifications.size) continue;

      // собрать видимые уведомления
      const vis = [];
      for (const n of dev.notifications.values()){
        const a = this._notifAlpha(n, now);
        if (a > 0) vis.push({ n, a });
      }
      if (!vis.length) continue;

      // область устройства внутри plot: [gx .. gx+deviceWidth] × [y0-plotH .. y0]
      const ux = gx, uy = (y0 - plotH), uw = deviceWidth, uh = plotH;

      ctx.save();
      // клип строго по устройству
      ctx.beginPath(); ctx.rect(ux, uy, uw, uh); ctx.clip();

      // рисуем строки сверху вниз
      let y = uy + 4*dpr;
      const maxW = Math.max(0, uw - 2*4*dpr);

      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.font = `${11*dpr}px ui-sans-serif`;

      for (let i=0; i<vis.length; i++){
        const { n, a } = vis[i];
        const text = this._ellipsize(ctx, n.msg, Math.max(0, maxW - 2*notifHPad));
        const tx = ux + 4*dpr + notifHPad;
        const tw = Math.min(ctx.measureText(text).width, Math.max(0, maxW - 2*notifHPad));
        const th = notifLineH - 2;
        const boxW = Math.max(tw + 2*notifHPad, 40*dpr);
        const bx = ux + 4*dpr;
        const by = y;

        ctx.globalAlpha = a;
        // фон — контрастный, прямоугольник со скруглениями
        this._roundRect(ctx, bx, by, boxW, th, notifRadius);
        ctx.fillStyle = (this._theme==='dark' ? bgDark : bgLight);
        ctx.fill();

        // текст
        ctx.fillStyle = textCol;
        ctx.fillText(text, tx, by + th/2 + 0.5);

        // перенос Y
        y += th + notifVGap;

        // если вышли за область устройства — прекращаем
        if (y > (uy + uh - th)) break;
      }
      ctx.restore();
    }

    this._overlay.textContent = (thr != null) ? `Порог: ${Math.round(thr)} — центр шкалы` : `Порог: выкл.`;
    ctx.restore();
  }

  // === helpers ===
  _barColorForValue(v, thr, scaleTop){
    const c0 = this._colors.zero || '#39a0ff';
    const c1 = this._colors.thrBar || '#ff4d57';
    const thrEff = (thr != null) ? Math.max(1, thr) : Math.max(1, scaleTop/2);
    const t = Math.max(0, Math.min(1, v / thrEff));
    return this._mixColor(c0, c1, t);
  }
  _mixColor(c0, c1, t){
    const a = this._hexToRgb(c0), b = this._hexToRgb(c1);
    const m = (x,y)=> Math.round(x + (y-x)*t);
    return `rgb(${m(a.r,b.r)}, ${m(a.g,b.g)}, ${m(a.b,b.b)})`;
  }
  _hexToRgb(h){
    let s = String(h||'').trim();
    if (s.startsWith('rgb')) {
      const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) return { r:+m[1], g:+m[2], b:+m[3] };
    }
    if (s[0]==='#') s = s.slice(1);
    if (s.length===3) s = s.split('').map(ch=>ch+ch).join('');
    const num = parseInt(s,16);
    return { r:(num>>16)&255, g:(num>>8)&255, b:num&255 };
  }

  _notifAlpha(n, now) {
    const tIn = this._notif.fadeInMs, tOut = this._notif.fadeOutMs;
    const age = now - n.createdAt, left = n.expiresAt - now;
    if (left <= 0) { if (-left >= tOut) return 0; return Math.max(0, 1 - (-left)/tOut); }
    if (age < tIn) return Math.max(0, age / tIn);
    if (left < tOut) return Math.max(0, left / tOut);
    return 1;
  }
  _roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w/2, h/2);
    ctx.beginPath();
    ctx.moveTo(x+rr, y);
    ctx.arcTo(x+w, y, x+w, y+h, rr);
    ctx.arcTo(x+w, y+h, x, y+h, rr);
    ctx.arcTo(x, y+h, x, y, rr);
    ctx.arcTo(x, y, x+w, y, rr);
    ctx.closePath();
  }
  _ellipsize(ctx, text, maxW) {
    if (!text) return '';
    const w = ctx.measureText(text).width;
    if (w <= maxW) return text;
    const ell = '…', ellW = ctx.measureText(ell).width;
    let lo = 0, hi = text.length;
    while (lo < hi) {
      const mid = ((lo + hi + 1) / 2) | 0;
      const s = text.slice(0, mid);
      if (ctx.measureText(s).width + ellW <= maxW) lo = mid; else hi = mid - 1;
    }
    return text.slice(0, lo) + ell;
  }
  _chooseGridStep(maxAbs) {
    const steps = [500, 1000, 2000, 2500, 5000];
    for (let i=0;i<steps.length;i++) { if (maxAbs/steps[i] <= 8) return steps[i]; }
    return Math.max(1000, Math.round(maxAbs/8));
  }
}

// safe registration
if (!customElements.get('seismo-amplitude-monitor')) {
  customElements.define('seismo-amplitude-monitor', SeismoAmplitudeMonitor);
}
