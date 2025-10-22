import dash
from dash import Dash, html, dcc, Input, Output, State, callback

app = Dash(__name__)
app.title = "Seismo Monitor – API control"

app.layout = html.Div(
    style={"padding": "16px", "fontFamily": "system-ui, -apple-system, Segoe UI, Roboto"},
    children=[
        html.H3("Seismo Amplitude Monitor — управление API из Dash"),
        html.Div(
            id="mon-container",
            style={
                "height": "480px",
                "border": "1px solid #2a2d32",
                "borderRadius": "12px",
                "background": "transparent",
                "margin": "12px 0",
                "position": "relative",
                "overflow": "hidden",  # сам компонент показывает скролл только при наведении
            },
        ),

        # --- setThreshold ---
        html.Fieldset([
            html.Legend("setThreshold(threshold)"),
            html.Div([
                dcc.Input(id="th_value", type="number", placeholder="Напр. 10000", value=10000, step=100, style={"width":"160px"}),
                html.Button("Применить порог", id="btn_set_th"),
                html.Span("  (пусто = отключить линию порога)", style={"marginLeft":"8px", "opacity":0.7})
            ], style={"display":"flex", "gap":"8px", "alignItems":"center", "flexWrap":"wrap"}),
        ], style={"marginBottom":"12px"}),

        # --- setRange ---
        html.Fieldset([
            html.Legend("setRange(maxAbs)"),
            html.Div([
                dcc.Input(id="range_value", type="number", placeholder="Напр. 12000", value=12000, step=100, style={"width":"160px"}),
                html.Button("Установить диапазон", id="btn_set_range"),
                html.Span("  (используется, когда порог отключён)", style={"marginLeft":"8px", "opacity":0.7})
            ], style={"display":"flex", "gap":"8px", "alignItems":"center", "flexWrap":"wrap"}),
        ], style={"marginBottom":"12px"}),

        # --- updateDevice ---
        html.Fieldset([
            html.Legend("updateDevice(id, {E,N,Z}, meta)"),
            html.Div([
                dcc.Input(id="upd_id", type="text", placeholder="ID датчика (обязательно)", style={"width":"180px"}),
                dcc.Input(id="upd_e", type="number", placeholder="E", style={"width":"100px"}),
                dcc.Input(id="upd_n", type="number", placeholder="N", style={"width":"100px"}),
                dcc.Input(id="upd_z", type="number", placeholder="Z", style={"width":"100px"}),
                dcc.Input(id="upd_label", type="text", placeholder="meta.label (необязательно)", style={"width":"200px"}),
                html.Button("Обновить устройство", id="btn_update"),
            ], style={"display":"flex", "gap":"8px", "alignItems":"center", "flexWrap":"wrap"}),
            html.Small("Пустые поля E/N/Z = не обновлять соответствующий канал (передаётся null).", style={"opacity":0.7})
        ], style={"marginBottom":"12px"}),

        # --- pushSamples ---
        html.Fieldset([
            html.Legend("pushSamples(id, {E[],N[],Z[]}, meta)"),
            html.Div([
                dcc.Input(id="push_id", type="text", placeholder="ID датчика (обязательно)", style={"width":"180px"}),
            ], style={"marginBottom":"6px"}),
            html.Div([
                dcc.Textarea(id="push_e", placeholder="Массив для E. Примеры: 1,2,-3 или [1,2,-3]", style={"width":"100%","height":"70px"}),
            ], style={"marginBottom":"6px"}),
            html.Div([
                dcc.Textarea(id="push_n", placeholder="Массив для N. Примеры: 10,20,30 или [10,20,30]", style={"width":"100%","height":"70px"}),
            ], style={"marginBottom":"6px"}),
            html.Div([
                dcc.Textarea(id="push_z", placeholder="Массив для Z. Примеры: -5,0,5 или [-5,0,5]", style={"width":"100%","height":"70px"}),
            ], style={"marginBottom":"6px"}),
            html.Div([
                dcc.Input(id="push_label", type="text", placeholder="meta.label (необязательно)", style={"width":"200px"}),
                html.Button("Отправить сэмплы", id="btn_push"),
            ], style={"display":"flex", "gap":"8px", "alignItems":"center", "flexWrap":"wrap"}),
            html.Small("Можно заполнять только нужные каналы. Пустое поле канала — не передавать этот канал.", style={"opacity":0.7})
        ], style={"marginBottom":"12px"}),

        # --- removeDevice / clearAll ---
        html.Fieldset([
            html.Legend("removeDevice(id) / clearAll()"),
            html.Div([
                dcc.Input(id="rm_id", type="text", placeholder="ID датчика", style={"width":"180px"}),
                html.Button("Удалить устройство", id="btn_remove"),
                html.Button("Очистить все устройства", id="btn_clear", style={"marginLeft":"8px"}),
            ], style={"display":"flex", "gap":"8px", "alignItems":"center", "flexWrap":"wrap"}),
        ], style={"marginBottom":"12px"}),

        # скрытые выходы для clientside callbacks
        html.Div(id="out_th", style={"display":"none"}),
        html.Div(id="out_range", style={"display":"none"}),
        html.Div(id="out_update", style={"display":"none"}),
        html.Div(id="out_push", style={"display":"none"}),
        html.Div(id="out_remove", style={"display":"none"}),
        html.Div(id="out_clear", style={"display":"none"}),
    ],
)

# --- setThreshold(th) ---
app.clientside_callback(
    """
    function(n_clicks, th){
      if(!n_clicks) return 0;
      if(!window.seismoReady) return 0;
      window.seismoReady.then(function(el){
        if(!el) return;
        // пустая строка/None -> отключить порог (null)
        if(th === "" || th === null || th === undefined){ el.setThreshold(null); }
        else { el.setThreshold(Number(th)); }
      });
      return n_clicks;
    }
    """,
    Output("out_th","children"),
    Input("btn_set_th","n_clicks"),
    State("th_value","value"),
    prevent_initial_call=True,
)

# --- setRange(maxAbs) ---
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
    Output("out_range","children"),
    Input("btn_set_range","n_clicks"),
    State("range_value","value"),
    prevent_initial_call=True,
)

# --- updateDevice(id, {E,N,Z}, meta) ---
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
    Output("out_update","children"),
    Input("btn_update","n_clicks"),
    State("upd_id","value"),
    State("upd_e","value"),
    State("upd_n","value"),
    State("upd_z","value"),
    State("upd_label","value"),
    prevent_initial_call=True,
)

# --- pushSamples(id, {E[],N[],Z[]}, meta) ---
app.clientside_callback(
    """
    function(n_clicks, id, tE, tN, tZ, label){
      if(!n_clicks) return 0;
      if(!id) return 0;
      if(!window.seismoReady) return 0;

      function parseArray(txt){
        if(!txt) return null;
        try{
          // допускаем JSON-массив
          if(String(txt).trim().startsWith("[")) {
            const a = JSON.parse(txt);
            return Array.isArray(a) ? a.map(Number).filter(v => isFinite(v)) : null;
          }
        }catch(e){}
        // CSV: "1, 2, -3"
        const parts = String(txt).split(/[,\\s]+/).map(s => s.trim()).filter(Boolean);
        const nums = parts.map(Number).filter(v => isFinite(v));
        return nums.length ? nums : null;
      }

      const sE = parseArray(tE);
      const sN = parseArray(tN);
      const sZ = parseArray(tZ);

      const samples = {};
      if(sE) samples.E = new Float32Array(sE);
      if(sN) samples.N = new Float32Array(sN);
      if(sZ) samples.Z = new Float32Array(sZ);

      window.seismoReady.then(function(el){
        if(!el) return;
        const meta = (label && String(label).trim()) ? {label: String(label).trim()} : undefined;
        el.pushSamples(String(id).trim(), samples, meta);
      });
      return n_clicks;
    }
    """,
    Output("out_push","children"),
    Input("btn_push","n_clicks"),
    State("push_id","value"),
    State("push_e","value"),
    State("push_n","value"),
    State("push_z","value"),
    State("push_label","value"),
    prevent_initial_call=True,
)

# --- removeDevice(id) ---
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
    Output("out_remove","children"),
    Input("btn_remove","n_clicks"),
    State("rm_id","value"),
    prevent_initial_call=True,
)

# --- clearAll() ---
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
    Output("out_clear","children"),
    Input("btn_clear","n_clicks"),
    prevent_initial_call=True,
)

if __name__ == "__main__":
    app.run(debug=True)
