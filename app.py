import dash
from dash import Dash, html, dcc, Input, Output, State

app = Dash(__name__)
app.title = "Seismo Monitor – API control"

HSTACK = {"display": "flex", "gap": "8px", "alignItems": "center", "flexWrap": "wrap"}

CARD = {
    "border": "1px solid #2a2d32",
    "borderRadius": "12px",
    "padding": "12px",
    "background": "rgba(0,0,0,0.025)",
}

LEGEND = {"fontWeight": "700", "padding": "0 6px"}

HELP = {"opacity": 0.7, "margin": "4px 0 0 0"}

app.layout = html.Div(
    style={"padding": "16px", "fontFamily": "system-ui, -apple-system, Segoe UI, Roboto"},
    children=[
        html.H2("Seismo Amplitude Monitor — управление API и демо", style={"margin": "4px 0 12px"}),

        # Виджет
        html.Div(
            id="mon-container",
            style={
                "height": "520px",
                "border": "1px solid #2a2d32",
                "borderRadius": "12px",
                "background": "transparent",
                "margin": "12px 0",
                "position": "relative",
                "overflow": "hidden",  # скролл внутри — по hover/фокусу
            },
        ),

        # ==== Тема ====
        html.Fieldset(
            style={**CARD, "marginBottom": "12px"},
            children=[
                html.Legend("Тема компонента", style=LEGEND),
                html.P(
                    "Переключает светлую/тёмную тему компонента. В тёмной теме фон — чёрный, подписи и сетка адаптированы.",
                    style=HELP,
                ),
                html.Div(
                    [
                        dcc.Dropdown(
                            id="theme_sel",
                            options=[{"label": "Тёмная", "value": "dark"}, {"label": "Светлая", "value": "light"}],
                            value="dark",
                            clearable=False,
                            style={"width": "180px"},
                        ),
                        html.Button("Применить тему", id="btn_theme"),
                    ],
                    style=HSTACK,
                ),
            ],
        ),

        # ==== Демо: один датчик ====
        html.Fieldset(
            style={**CARD, "marginBottom": "12px"},
            children=[
                html.Legend("Демо сигналов для одного устройства (UpdateSignals)", style=LEGEND),
                html.P(
                    "Алгоритм: каждые ~100 мс отправляется пачка из 100 отсчётов (1 кГц) для E/N/Z. "
                    "Базовый синус + шум, редкие пики с амплитудой x2..x10 от текущего уровня — для наглядности локальных событий. "
                    "Каналы независимы по частоте/фазе. Пачки формируются синхронно для всех трёх каналов устройства.",
                    style=HELP,
                ),
                html.Div(
                    [
                        dcc.Input(id="sig_dev", type="text", placeholder="ID датчика (напр. xx.15)", style={"width": "200px"}),
                        html.Button("Старт/Стоп демо (один датчик)", id="btn_sig_toggle"),
                    ],
                    style=HSTACK,
                ),
            ],
        ),

        # ==== Демо: все устройства ====
        html.Fieldset(
            style={**CARD, "marginBottom": "12px"},
            children=[
                html.Legend("Демо: генерация на ВСЕ существующие устройства", style=LEGEND),
                html.P(
                    "Алгоритм: для КАЖДОГО уже существующего устройства (есть после любых ваших апдейтов/сэмплов) "
                    "запускается свой таймер. Каждые T мс отправляется пачка длины L отсчётов на все три канала (E/N/Z). "
                    "Частоты/фазы и период таймера — разные, т.е. сигналы рассинхронизированы. "
                    "Дополнительно раз в 5–15 секунд создаётся «мощный всплеск» приблизительно в 50× от шумового уровня "
                    "(узкий пик 3–4 отсчёта), одинаково по времени для всех трёх каналов конкретного устройства.",
                    style=HELP,
                ),
                html.Div(
                    [
                        dcc.Input(
                            id="all_len",
                            type="number",
                            value=100,
                            min=20,
                            max=5000,
                            step=10,
                            placeholder="Длина массива L",
                            style={"width": "160px"},
                        ),
                        dcc.Input(
                            id="all_period",
                            type="number",
                            value=100,
                            min=16,
                            max=2000,
                            step=1,
                            placeholder="Период T (мс)",
                            style={"width": "160px"},
                        ),
                        html.Button("Старт/Стоп демо (все датчики)", id="btn_all_toggle"),
                    ],
                    style=HSTACK,
                ),
                html.Small(
                    "Подсказка: если список устройств пуст — сначала добавьте устройства через формы ниже "
                    "(например, вызовами updateDevice / UpdateSignals).",
                    style=HELP,
                ),
            ],
        ),

        # ==== Демо: уведомления ====
        html.Fieldset(
            style={**CARD, "marginBottom": "12px"},
            children=[
                html.Legend("Демо: sendNotification(devid, message, timespan)", style=LEGEND),
                html.P(
                    "Алгоритм: поверх графика устройства показывается «пилюля»-уведомление на заданный интервал. "
                    "Повторный вызов с тем же текстом продлевает показ, но не создаёт дубликатов.",
                    style=HELP,
                ),
                html.Div(
                    [
                        dcc.Input(id="notif_id", type="text", placeholder="ID датчика", style={"width": "180px"}),
                        dcc.Input(id="notif_msg", type="text", placeholder="Текст сообщения", style={"width": "360px"}),
                        dcc.Input(id="notif_span", type="text", placeholder="Время: 2000 (мс) или 2s", style={"width": "180px"}),
                        html.Button("Показать уведомление", id="btn_notif"),
                    ],
                    style=HSTACK,
                ),
            ],
        ),

        # ==== Базовый API ====
        html.Fieldset(
            style={**CARD, "marginBottom": "12px"},
            children=[
                html.Legend("setThreshold(threshold)", style=LEGEND),
                html.P(
                    "Линия порога — центр шкалы. Когда включён порог, шкала адаптируется как 2×threshold.",
                    style=HELP,
                ),
                html.Div(
                    [
                        dcc.Input(
                            id="th_value",
                            type="number",
                            placeholder="Напр. 10000",
                            value=10000,
                            step=100,
                            style={"width": "160px"},
                        ),
                        html.Button("Применить порог", id="btn_set_th"),
                        html.Span("  (пусто = отключить линию порога)", style={"opacity": 0.7}),
                    ],
                    style=HSTACK,
                ),
            ],
        ),

        html.Fieldset(
            style={**CARD, "marginBottom": "12px"},
            children=[
                html.Legend("setRange(maxAbs)", style=LEGEND),
                html.P("Используется, когда порог отключён — вручную задаёт верх шкалы.", style=HELP),
                html.Div(
                    [
                        dcc.Input(
                            id="range_value",
                            type="number",
                            placeholder="Напр. 12000",
                            value=12000,
                            step=100,
                            style={"width": "160px"},
                        ),
                        html.Button("Установить диапазон", id="btn_set_range"),
                    ],
                    style=HSTACK,
                ),
            ],
        ),

        html.Fieldset(
            style={**CARD, "marginBottom": "12px"},
            children=[
                html.Legend("updateDevice(id, {E,N,Z}, meta)", style=LEGEND),
                html.P(
                    "Обновляет значения столбцов (E/N/Z) для устройства и/или подпись (meta.label). "
                    "Пустое поле канала — не обновлять его.",
                    style=HELP,
                ),
                html.Div(
                    [
                        dcc.Input(id="upd_id", type="text", placeholder="ID датчика (обязательно)", style={"width": "180px"}),
                        dcc.Input(id="upd_e", type="number", placeholder="E", style={"width": "100px"}),
                        dcc.Input(id="upd_n", type="number", placeholder="N", style={"width": "100px"}),
                        dcc.Input(id="upd_z", type="number", placeholder="Z", style={"width": "100px"}),
                        dcc.Input(id="upd_label", type="text", placeholder="meta.label (необязательно)", style={"width": "200px"}),
                        html.Button("Обновить устройство", id="btn_update"),
                    ],
                    style=HSTACK,
                ),
            ],
        ),

        html.Fieldset(
            style={**CARD, "marginBottom": "12px"},
            children=[
                html.Legend("UpdateSignals(id, E[], N[], Z[], meta)", style=LEGEND),
                html.P(
                    "Добавляет массивы (1 кГц, диапазон примерно ±10000) в буфер waterfall и "
                    "одновременно обновляет столбцы по блочному максимуму (~5.2 c окна). "
                    "Можно отправлять только нужные каналы.",
                    style=HELP,
                ),
                html.Div([dcc.Input(id="push_id", type="text", placeholder="ID датчика (обязательно)", style={"width": "180px"})],
                         style={"marginBottom": "6px"}),
                html.Div([dcc.Textarea(id="push_e", placeholder="Массив для E. Примеры: 1,2,-3 или [1,2,-3]",
                                       style={"width": "100%", "height": "70px"})], style={"marginBottom": "6px"}),
                html.Div([dcc.Textarea(id="push_n", placeholder="Массив для N. Примеры: 10,20,30 или [10,20,30]",
                                       style={"width": "100%", "height": "70px"})], style={"marginBottom": "6px"}),
                html.Div([dcc.Textarea(id="push_z", placeholder="Массив для Z. Примеры: -5,0,5 или [-5,0,5]",
                                       style={"width": "100%", "height": "70px"})], style={"marginBottom": "6px"}),
                html.Div(
                    [
                        dcc.Input(id="push_label", type="text", placeholder="meta.label (необязательно)", style={"width": "200px"}),
                        html.Button("Отправить сигнал(ы)", id="btn_push"),
                    ],
                    style=HSTACK,
                ),
            ],
        ),

        html.Fieldset(
            style={**CARD, "marginBottom": "12px"},
            children=[
                html.Legend("removeDevice(id) / clearAll()", style=LEGEND),
                html.Div(
                    [
                        dcc.Input(id="rm_id", type="text", placeholder="ID датчика", style={"width": "180px"}),
                        html.Button("Удалить устройство", id="btn_remove"),
                        html.Button("Очистить все устройства", id="btn_clear", style={"marginLeft": "8px"}),
                    ],
                    style=HSTACK,
                ),
            ],
        ),

        # hidden outputs
        html.Div(id="out_theme", style={"display": "none"}),
        html.Div(id="out_sig_demo", style={"display": "none"}),
        html.Div(id="out_all_demo", style={"display": "none"}),
        html.Div(id="out_notif", style={"display": "none"}),
        html.Div(id="out_th", style={"display": "none"}),
        html.Div(id="out_range", style={"display": "none"}),
        html.Div(id="out_update", style={"display": "none"}),
        html.Div(id="out_push", style={"display": "none"}),
        html.Div(id="out_remove", style={"display": "none"}),
        html.Div(id="out_clear", style={"display": "none"}),
    ],
)

# ==== Тема ====
app.clientside_callback(
    """
    function(n, theme){
      if(!n) return 0;
      if(!window.seismoReady) return 0;
      window.seismoReady.then(function(el){ if(el && typeof el.setTheme==='function'){ el.setTheme(theme || "dark"); } });
      return n;
    }
    """,
    Output("out_theme", "children"),
    Input("btn_theme", "n_clicks"),
    State("theme_sel", "value"),
    prevent_initial_call=True,
)

# ==== Демо: один датчик x2..x10 ====
app.clientside_callback(
    """
    function(n_clicks, devid){
      if(!n_clicks) return window._sigDemoRunning || false;
      if(!window.seismoReady) return false;

      function makeGen(fs){
        const len = 100;
        const st = {
          t: 0,
          freq: {E: 4+Math.random()*2, N: 7+Math.random()*2, Z: 10+Math.random()*2},
          phase:{E: Math.random()*6.28, N: Math.random()*6.28, Z: Math.random()*6.28},
          drift: Math.random()*0.003 + 0.0015
        };
        const mk = (f, ph, t) => {
          const arr = new Float32Array(len);
          for(let i=0;i<len;i++){
            const tt = t+i;
            const baseAmp = 1800*(1+0.5*Math.sin(tt*st.drift));
            let v = baseAmp*Math.sin(2*Math.PI*f/fs*tt + ph) + (Math.random()-0.5)*250;
            if (Math.random() < 0.04) { // редкие пики x2..x10
              const k = 2 + Math.random()*8;
              const A = baseAmp * k;
              v += (Math.random()<0.5?-1:1) * A * (0.5 + 0.5*Math.random());
            }
            arr[i] = v;
          }
          return arr;
        };
        return { len, st, mk };
      }

      function startDemo(el, id){
        if(!id) return false;
        stopDemo();
        const fs = 1000;
        const g = makeGen(fs);
        const tick = () => {
          g.st.t += g.len;
          const e = g.mk(g.st.freq.E, g.st.phase.E, g.st.t);
          const n = g.mk(g.st.freq.N, g.st.phase.N, g.st.t);
          const z = g.mk(g.st.freq.Z, g.st.phase.Z, g.st.t);
          el.UpdateSignals(String(id).trim(), e, n, z, {label:String(id).trim()});
        };
        tick();
        window._sigDemoTimer = setInterval(tick, 100);
        window._sigDemoRunning = true;
        return true;
      }
      function stopDemo(){
        if(window._sigDemoTimer){ clearInterval(window._sigDemoTimer); window._sigDemoTimer = null; }
        window._sigDemoRunning = false;
      }

      if(window._sigDemoRunning){ stopDemo(); return false; }
      else {
        window.seismoReady.then(function(el){ if(el){ startDemo(el, devid || "xx.15"); } });
        return true;
      }
    }
    """,
    Output("out_sig_demo", "children"),
    Input("btn_sig_toggle", "n_clicks"),
    State("sig_dev", "value"),
    prevent_initial_call=True,
)

# ==== Демо: все устройства с параметрами L/T и x50 всплесками ====
app.clientside_callback(
    """
    function(n_clicks, arr_len, period_ms){
      if(!n_clicks) return window._allSimRunning || false;
      if(!window.seismoReady) return false;

      // нормализация параметров
      var L = Math.max(20, Math.min(5000, Number(arr_len)||100));   // длина массива
      var T = Math.max(16, Math.min(2000, Number(period_ms)||100)); // период мс

      // генератор для одного канала, шум + синус, с возможной вставкой «мега-пика»
      function spikeGenFactory(L){
        const fs = 1000;
        const freq  = 3 + Math.random()*9;
        const phase = Math.random()*6.28;
        const drift = Math.random()*0.003 + 0.0015;
        const noiseAmp = 180;           // базовый шум ≈ 180 (чтобы x50 ~ 9000)
        const spikeFactor = 50;         // «мощный всплеск»

        return function(state, injectSpike){
          const arr = new Float32Array(L);
          for(let i=0;i<L;i++){
            const tt = state.t + i;
            let v = noiseAmp*Math.sin(2*Math.PI*freq/fs*tt + phase) + (Math.random()-0.5)*120;
            v *= (1 + 0.5*Math.sin(tt*drift)); // медленная модуляция
            arr[i] = v;
          }

          if (injectSpike) {
            const sign = Math.random()<0.5 ? -1 : 1;
            const peak = noiseAmp * spikeFactor * (0.9 + 0.2*Math.random()); // около 50×
            const pos  = (Math.random()*(L-4))|0;
            // узкий пик 3–4 отсчёта треугольного вида
            for(let k=0;k<4;k++){
              const w = [1.0, 0.7, 0.4, 0.2][k];
              const val = arr[pos+k] + sign*peak*w;
              arr[pos+k] = Math.max(-9500, Math.min(9500, val));
            }
          }

          state.t += L;
          return arr;
        };
      }

      function startAll(el){
        stopAll();
        window._allSimTimers = {};

        // список устройств: prefer API, иначе — приватная Map
        var ids = (typeof el.getDeviceIds==='function')
          ? el.getDeviceIds()
          : (el._devices && typeof el._devices.keys==='function' ? Array.from(el._devices.keys()) : []);

        if (!ids || !ids.length) {
          console.warn('[demo] нет устройств — добавьте хотя бы одно через формы выше');
          return;
        }

        ids.forEach((id) => {
          // общее состояние устройства
          const st = {
            t: 0,
            nextBurstAt: performance.now() + (5000 + Math.random()*10000) // 5..15 c
          };
          // отдельные генераторы на канал: разные частоты/фазы
          const genE = spikeGenFactory(L), genN = spikeGenFactory(L), genZ = spikeGenFactory(L);

          const tick = () => {
            const now = performance.now();
            const needSpike = (now >= st.nextBurstAt);
            if (needSpike) st.nextBurstAt = now + (5000 + Math.random()*10000);

            const e = genE(st, needSpike), n = genN(st, needSpike), z = genZ(st, needSpike);
            el.UpdateSignals(String(id), e, n, z, {label:String(id)});
          };

          // старт немедленно + периодически
          tick();
          // лёгкая асинхронность таймеров вокруг заданного периода
          const jitter = Math.max(0, Math.min(40, Math.round(Math.random()*20 - 10)));
          window._allSimTimers[id] = setInterval(tick, Math.max(16, T + jitter));
        });

        window._allSimRunning = true;
      }

      function stopAll(){
        if(window._allSimTimers){
          Object.values(window._allSimTimers).forEach(h => clearInterval(h));
        }
        window._allSimTimers = {};
        window._allSimRunning = false;
      }

      window.seismoReady.then(function(el){
        if (!el) return;
        if (window._allSimRunning) stopAll();
        else startAll(el);
      });

      return window._allSimRunning || false;
    }
    """,
    Output("out_all_demo", "children"),
    Input("btn_all_toggle", "n_clicks"),
    State("all_len", "value"),
    State("all_period", "value"),
    prevent_initial_call=True,
)

# ==== Уведомления ====
app.clientside_callback(
    """
    function(n_clicks, id, msg, span){
      if(!n_clicks) return 0;
      if(!window.seismoReady) return 0;
      if(!id || !msg) return 0;
      window.seismoReady.then(function(el){
        if(!el) return;
        el.sendNotification(String(id).trim(), String(msg), span);
      });
      return n_clicks;
    }
    """,
    Output("out_notif", "children"),
    Input("btn_notif", "n_clicks"),
    State("notif_id", "value"),
    State("notif_msg", "value"),
    State("notif_span", "value"),
    prevent_initial_call=True,
)

# ==== Базовые вызовы ====
app.clientside_callback(
    """
    function(n_clicks, th){
      if(!n_clicks) return 0;
      if(!window.seismoReady) return 0;
      window.seismoReady.then(function(el){
        if(!el) return;
        if(th === "" || th === null || th === undefined){ el.setThreshold(null); }
        else { el.setThreshold(Number(th)); }
      });
      return n_clicks;
    }
    """,
    Output("out_th", "children"),
    Input("btn_set_th", "n_clicks"),
    State("th_value", "value"),
    prevent_initial_call=True,
)

app.clientside_callback(
    """
    function(n_clicks, r){
      if(!n_clicks) return 0;
      if(!window.seismoReady) return 0;
      window.seismoReady.then(function(el){
        if(!el) return;
        if(r !== null && r !== undefined && r !== "") el.setRange(Number(r));
      });
      return n_clicks;
    }
    """,
    Output("out_range", "children"),
    Input("btn_set_range", "n_clicks"),
    State("range_value", "value"),
    prevent_initial_call=True,
)

app.clientside_callback(
    """
    function(n_clicks, id, e, n, z, label){
      if(!n_clicks) return 0;
      if(!id) return 0;
      if(!window.seismoReady) return 0;
      window.seismoReady.then(function(el){
        if(!el) return;
        const vals = {
          E: (e === "" || e === null || e === undefined) ? null : Number(e),
          N: (n === "" || n === null || n === undefined) ? null : Number(n),
          Z: (z === "" || z === null || z === undefined) ? null : Number(z),
        };
        const meta = (label && String(label).trim()) ? {label: String(label).trim()} : undefined;
        el.updateDevice(String(id).trim(), vals, meta);
      });
      return n_clicks;
    }
    """,
    Output("out_update", "children"),
    Input("btn_update", "n_clicks"),
    State("upd_id", "value"),
    State("upd_e", "value"),
    State("upd_n", "value"),
    State("upd_z", "value"),
    State("upd_label", "value"),
    prevent_initial_call=True,
)

app.clientside_callback(
    """
    function(n_clicks, id, tE, tN, tZ, label){
      if(!n_clicks) return 0;
      if(!id) return 0;
      if(!window.seismoReady) return 0;

      function parseArray(txt){
        if(!txt) return null;
        try{
          if(String(txt).trim().startsWith("[")) {
            const a = JSON.parse(txt);
            return Array.isArray(a) ? a.map(Number).filter(v => isFinite(v)) : null;
          }
        }catch(e){}
        const parts = String(txt).split(/[,\s]+/).map(s => s.trim()).filter(Boolean);
        const nums = parts.map(Number).filter(v => isFinite(v));
        return nums.length ? nums : null;
      }

      const sE = parseArray(tE);
      const sN = parseArray(tN);
      const sZ = parseArray(tZ);

      const eArr = sE ? new Float32Array(sE) : null;
      const nArr = sN ? new Float32Array(sN) : null;
      const zArr = sZ ? new Float32Array(sZ) : null;

      window.seismoReady.then(function(el){
        if(!el) return;
        const meta = (label && String(label).trim()) ? {label: String(label).trim()} : undefined;
        el.UpdateSignals(String(id).trim(), eArr, nArr, zArr, meta);
      });
      return n_clicks;
    }
    """,
    Output("out_push", "children"),
    Input("btn_push", "n_clicks"),
    State("push_id", "value"),
    State("push_e", "value"),
    State("push_n", "value"),
    State("push_z", "value"),
    State("push_label", "value"),
    prevent_initial_call=True,
)

app.clientside_callback(
    """
    function(n_clicks, id){
      if(!n_clicks) return 0;
      if(!id) return 0;
      if(!window.seismoReady) return 0;
      window.seismoReady.then(function(el){
        if(!el) return;
        el.removeDevice(String(id).trim());
      });
      return n_clicks;
    }
    """,
    Output("out_remove", "children"),
    Input("btn_remove", "n_clicks"),
    State("rm_id", "value"),
    prevent_initial_call=True,
)

app.clientside_callback(
    """
    function(n_clicks){
      if(!n_clicks) return 0;
      if(!window.seismoReady) return 0;
      window.seismoReady.then(function(el){
        if(!el) return;
        el.clearAll();
      });
      return n_clicks;
    }
    """,
    Output("out_clear", "children"),
    Input("btn_clear", "n_clicks"),
    prevent_initial_call=True,
)

if __name__ == "__main__":
    app.run(debug=True)
