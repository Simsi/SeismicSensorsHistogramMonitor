// assets/10_seismo_bootstrap.js
(function () {
  const BOOT_KEY = "__seismo_bootstrap_html_mount_v2__";
  if (window[BOOT_KEY]) return;
  window[BOOT_KEY] = true;

  // Глобальный промис для clientside callbacks Dash
  window.seismoReady = new Promise((resolve) => {
    function mount() {
      const host = document.getElementById("mon-container");
      if (!host) { requestAnimationFrame(mount); return; }

      // Не создаём второй экземпляр
      let el = host.querySelector("seismo-amplitude-monitor#mon");
      if (!el) {
        // Монтируем ТОЛЬКО HTML-ом, без createElement*, чтобы не ловить NotSupportedError
        host.insertAdjacentHTML(
          "beforeend",
          '<seismo-amplitude-monitor id="mon" style="display:block;height:460px"></seismo-amplitude-monitor>'
        );
        el = host.querySelector("seismo-amplitude-monitor#mon");
      }

      // Ждём апгрейда кастомного элемента и после этого трогаем его методы
      const waitDefined = (window.customElements && customElements.whenDefined)
        ? customElements.whenDefined("seismo-amplitude-monitor").catch(() => {})
        : Promise.resolve();

      waitDefined.then(() => {
        try {
          // вызывать только если метод реально есть
          if (typeof el.setRange === "function")    el.setRange(12000);
          if (typeof el.setThreshold === "function") el.setThreshold(10000);
          // если у тебя есть setTheme — можно сразу тёмную включить:
          if (typeof el.setTheme === "function")     el.setTheme("dark");
        } catch (e) {
          console.warn("[seismo] init methods failed:", e);
        }
        window.seismoMon = el; // на всякий случай оставим ссылку, как у тебя было
        resolve(el);
      });
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", mount, { once: true });
    } else {
      mount();
    }
  });
})();
