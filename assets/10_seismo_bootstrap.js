// ждём, пока контейнер появится в DOM (Dash может рендерить асинхронно)
window.seismoReady = new Promise((resolve) => {
  function mount() {
    const host = document.getElementById('mon-container');
    if (!host) { requestAnimationFrame(mount); return; }
    const el = document.createElement('seismo-amplitude-monitor');
    el.id = 'mon';
    el.style.height = '460px';
    el.setRange(12000);
    el.setThreshold(10000);
    host.appendChild(el);
    window.seismoMon = el;
    resolve(el);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
});
