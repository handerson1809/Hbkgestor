#!/data/data/com.termux/files/usr/bin/bash
set -e

cd ~/admin-hbk || exit 1

echo "== HBK :: RELEASE ALL (23+24+25+26) =="

mkdir -p public

echo "== (23) Atualizando public/dashboard.html com filtros rápidos =="
cat > public/dashboard.html <<'HTML'
<!doctype html>
<html lang="pt-br">
<head>
  <meta charset="utf-8">
  <title>HBK Gestor — Dashboard</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    body { margin:0; font-family: Arial, sans-serif; background:#0b1220; color:#fff; }
    header { display:flex; justify-content:space-between; align-items:center; padding:16px; background:#0e1628; border-bottom:1px solid #23304f; }
    h1 { margin:0; font-size:18px; }
    button { padding:8px 12px; border-radius:8px; border:0; cursor:pointer; font-weight:700; }
    .btn { background:#2f6bff; color:#fff; }
    .btn-danger { background:#ff3b3b; color:#fff; }
    .btn-neutral { background:#2a3a60; color:#fff; }
    .wrap { padding:16px; display:grid; gap:16px; }
    .card { background:#121a2b; border:1px solid #23304f; border-radius:12px; padding:16px; max-width:1100px; }
    input { padding:8px; border-radius:8px; border:1px solid #2a3a60; background:#0e1628; color:#fff; }
    table { width:100%; border-collapse:collapse; margin-top:10px; }
    th, td { border-bottom:1px solid #23304f; padding:8px; font-size:13px; text-align:left; }
    th { opacity:.8; }
    .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    .spacer { flex:1; }
    .muted { opacity:.7; font-size:13px; }
    .actions { display:flex; gap:6px; }
    .grid2 { display:grid; gap:12px; grid-template-columns: 1fr; }
    @media (min-width: 900px) { .grid2 { grid-template-columns: 1fr 1fr; } }
    .pill { padding:6px 10px; border-radius:999px; background:#0e1628; border:1px solid #23304f; font-size:13px; }
    .chartBox { background:#0e1628; border:1px solid #23304f; border-radius:12px; padding:12px; }
    canvas { width:100% !important; height:260px !important; }
    .btn-small { padding:6px 10px; font-size:13px; border-radius:999px; }
  </style>
</head>
<body>

<header>
  <h1>Dashboard</h1>
  <div class="row">
    <button class="btn-neutral" id="adminBtn" style="display:none" onclick="irAdmin()">Admin</button>
    <button class="btn" onclick="baixarCSV()">Baixar CSV</button>
    <button class="btn-danger" onclick="sair()">Sair</button>
  </div>
</header>

<div class="wrap">

  <div class="card">
    <div class="row">
      <strong>Relatório</strong>
      <span class="pill" id="totalBox">Total: …</span>
      <div class="spacer"></div>

      <label class="muted">De:</label>
      <input type="date" id="de">
      <label class="muted">Até:</label>
      <input type="date" id="ate">

      <button class="btn-neutral" onclick="carregarRelatorios()">Aplicar</button>
    </div>

    <div class="row" style="margin-top:10px">
      <span class="muted">Rápido:</span>
      <button class="btn-neutral btn-small" onclick="setHoje()">Hoje</button>
      <button class="btn-neutral btn-small" onclick="setUltimos(7)">7 dias</button>
      <button class="btn-neutral btn-small" onclick="setUltimos(30)">30 dias</button>
      <button class="btn-neutral btn-small" onclick="limparDatas()">Limpar</button>
    </div>

    <div class="grid2" style="margin-top:12px">
      <div class="card" style="margin:0">
        <strong>Por cidade</strong>
        <div class="chartBox" style="margin-top:10px">
          <canvas id="chartCidade"></canvas>
        </div>
        <table>
          <thead><tr><th>Cidade</th><th>Total</th></tr></thead>
          <tbody id="tbCidade"><tr><td colspan="2">Carregando…</td></tr></tbody>
        </table>
      </div>

      <div class="card" style="margin:0">
        <strong>Por revendedor</strong>
        <div class="chartBox" style="margin-top:10px">
          <canvas id="chartRev"></canvas>
        </div>
        <table>
          <thead><tr><th>Email</th><th>Total</th></tr></thead>
          <tbody id="tbRev"><tr><td colspan="2">Carregando…</td></tr></tbody>
        </table>
        <div class="muted" style="margin-top:8px" id="revObs"></div>
      </div>
    </div>

    <div class="card" style="margin-top:12px">
      <strong>Crescimento por dia</strong>
      <div class="chartBox" style="margin-top:10px">
        <canvas id="chartDia"></canvas>
      </div>
      <div class="muted" id="diaObs" style="margin-top:8px"></div>
    </div>
  </div>

  <div class="card">
    <div class="row">
      <input id="busca" placeholder="Buscar por nome…" oninput="renderClientes()">
      <div class="spacer"></div>
      <span class="muted" id="info"></span>
    </div>

    <table>
      <thead>
        <tr><th>ID</th><th>Nome</th><th>Telefone</th><th>Cidade</th><th>Ações</th></tr>
      </thead>
      <tbody id="tbody"><tr><td colspan="5">Carregando…</td></tr></tbody>
    </table>

    <div class="row" style="margin-top:12px">
      <button class="btn-neutral" onclick="anterior()">◀ Anterior</button>
      <span class="muted" id="pagina"></span>
      <button class="btn-neutral" onclick="proxima()">Próxima ▶</button>
    </div>
  </div>

</div>

<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>

<script>
  const LIMIT = 5;
  let offset = 0;
  let total = 0;
  let items = [];
  let user = null;

  let chartCidade = null, chartRev = null, chartDia = null;

  function token() { return localStorage.getItem("hbk_token"); }
  function sair(){ localStorage.removeItem("hbk_token"); location.href="/login.html"; }
  function irAdmin(){ location.href="/admin.html"; }

  function baixarCSV(){
    const t = token(); if(!t) return sair();
    fetch("/api/clientes.csv",{headers:{"Authorization":"Bearer "+t}})
      .then(r=>r.blob()).then(blob=>{
        const url=URL.createObjectURL(blob);
        const a=document.createElement("a");
        a.href=url; a.download="clientes.csv";
        document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(url);
      });
  }

  async function api(url, options={}){
    const r = await fetch(url, {
      ...options,
      headers:{
        "Content-Type":"application/json",
        "Authorization":"Bearer "+token()
      }
    });
    if(r.status===401||r.status===403) sair();
    return r.json();
  }

  async function carregarUser(){
    user = await api("/api/me");
    if(user.role==="admin") document.getElementById("adminBtn").style.display="inline-block";
  }

  function fmtDate(d){
    const yyyy=d.getFullYear();
    const mm=String(d.getMonth()+1).padStart(2,'0');
    const dd=String(d.getDate()).padStart(2,'0');
    return `${yyyy}-${mm}-${dd}`;
  }

  async function setHoje(){
    const v=fmtDate(new Date());
    document.getElementById("de").value=v;
    document.getElementById("ate").value=v;
    await carregarRelatorios();
  }
  async function setUltimos(n){
    const end=new Date();
    const start=new Date();
    start.setDate(start.getDate()-(n-1));
    document.getElementById("de").value=fmtDate(start);
    document.getElementById("ate").value=fmtDate(end);
    await carregarRelatorios();
  }
  async function limparDatas(){
    document.getElementById("de").value="";
    document.getElementById("ate").value="";
    await carregarRelatorios();
  }

  function buildQs(){
    const de=document.getElementById("de").value;
    const ate=document.getElementById("ate").value;
    const qs=[];
    if(de) qs.push("de="+encodeURIComponent(de));
    if(ate) qs.push("ate="+encodeURIComponent(ate));
    return qs.length?("?"+qs.join("&")):"";
  }

  function chartBar(canvasId, labels, values){
    const ctx=document.getElementById(canvasId);
    return new Chart(ctx,{
      type:"bar",
      data:{labels, datasets:[{label:"Clientes", data:values}]},
      options:{responsive:true, plugins:{legend:{display:false}}, scales:{y:{beginAtZero:true, ticks:{precision:0}}}}
    });
  }

  function renderChartsResumo(data){
    const porCidade=data.porCidade||[];
    const porRev=data.porRevendedor||[];

    if(chartCidade) chartCidade.destroy();
    if(chartRev) chartRev.destroy();

    chartCidade = chartBar("chartCidade", porCidade.map(x=>x.cidade), porCidade.map(x=>Number(x.total||0)));
    chartRev    = chartBar("chartRev", porRev.map(x=>x.email), porRev.map(x=>Number(x.total||0)));

    document.getElementById("tbCidade").innerHTML = porCidade.length
      ? porCidade.map(r=>`<tr><td>${r.cidade}</td><td>${r.total}</td></tr>`).join("")
      : `<tr><td colspan="2">Sem dados</td></tr>`;

    document.getElementById("tbRev").innerHTML = porRev.length
      ? porRev.map(r=>`<tr><td>${r.email}</td><td>${r.total}</td></tr>`).join("")
      : `<tr><td colspan="2">Sem dados</td></tr>`;

    const semRev = porRev.find(x=>x.revendedor_id===null);
    document.getElementById("revObs").textContent = semRev
      ? `Obs: existem ${semRev.total} cliente(s) antigos sem revendedor vinculado.`
      : "";
  }

  function renderChartDia(rows){
    const labels=(rows||[]).map(x=>x.dia);
    const values=(rows||[]).map(x=>Number(x.total||0));
    const ctx=document.getElementById("chartDia");
    if(chartDia) chartDia.destroy();
    chartDia=new Chart(ctx,{
      type:"line",
      data:{labels, datasets:[{label:"Cadastros", data:values, tension:0.25}]},
      options:{responsive:true, plugins:{legend:{display:false}}, scales:{y:{beginAtZero:true, ticks:{precision:0}}}}
    });
    document.getElementById("diaObs").textContent = labels.length
      ? `Dias: ${labels.length} • Total no período: ${values.reduce((a,b)=>a+b,0)}`
      : "Sem dados no período selecionado.";
  }

  async function carregarRelatorios(){
    const qs=buildQs();
    const resumo = await api("/api/relatorios/resumo"+qs);
    document.getElementById("totalBox").textContent = "Total: " + (resumo.total ?? 0);
    renderChartsResumo(resumo);
    const porDia = await api("/api/relatorios/por-dia"+qs);
    renderChartDia(porDia);
  }

  async function carregarClientes(){
    const data = await api(`/api/clientes?limit=${LIMIT}&offset=${offset}`);
    items=data.items||[];
    total=data.total||0;
    renderClientes();
  }

  function renderClientes(){
    const q=document.getElementById("busca").value.toLowerCase();
    const filtrados=items.filter(c=>(c.nome||"").toLowerCase().includes(q));
    const tbody=document.getElementById("tbody");

    if(!filtrados.length){
      tbody.innerHTML=`<tr><td colspan="5">Nenhum cliente</td></tr>`;
      return;
    }

    tbody.innerHTML = filtrados.map(c=>`
      <tr>
        <td>${c.id}</td>
        <td>${c.nome}</td>
        <td>${c.telefone||""}</td>
        <td>${c.cidade||""}</td>
        <td>
          <div class="actions">
            ${user.role==="admin" ? `<button class="btn-danger" onclick="excluir(${c.id})">Excluir</button>` : ``}
          </div>
        </td>
      </tr>
    `).join("");

    const pagAtual=Math.floor(offset/LIMIT)+1;
    const totalPags=Math.max(1,Math.ceil(total/LIMIT));
    document.getElementById("pagina").textContent=`Página ${pagAtual} de ${totalPags} (${total} registros)`;
  }

  function anterior(){ if(offset===0) return; offset-=LIMIT; carregarClientes(); }
  function proxima(){ if(offset+LIMIT>=total) return; offset+=LIMIT; carregarClientes(); }

  async function excluir(id){
    if(!confirm("Excluir cliente?")) return;
    await api("/api/clientes/"+id,{method:"DELETE"});
    await carregarClientes();
    await carregarRelatorios();
  }

  async function init(){
    if(!token()) sair();
    await carregarUser();
    await carregarRelatorios();
    await carregarClientes();
  }
  init();
</script>
</body>
</html>
HTML

echo "== (24) Criando arquivos de deploy =="
cat > Procfile <<'PROC'
web: node server.js
PROC

cat > .dockerignore <<'DIGNORE'
node_modules
backups
server.log
server.pid
*.log
*.pid
body.json
.DS_Store
.git
DIGNORE

cat > Dockerfile <<'DOCKER'
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080
CMD ["node","server.js"]
DOCKER

cat > render.yaml <<'RENDER'
services:
  - type: web
    name: hbk-gestor
    env: node
    plan: free
    buildCommand: npm ci --omit=dev
    startCommand: node server.js
    envVars:
      - key: NODE_ENV
        value: production
      - key: JWT_SECRET
        generateValue: true
      - key: CORS_ORIGIN
        value: "*"
RENDER

cat > railway.json <<'RAIL'
{
  "$schema": "https://railway.app/railway.schema.json",
  "build": { "builder": "NIXPACKS" },
  "deploy": { "startCommand": "node server.js", "restartPolicyType": "ON_FAILURE", "restartPolicyMaxRetries": 10 }
}
RAIL

echo "== (25) Criando README.md =="
cat > README.md <<'MD'
# HBK Gestor (Node + Express + SQLite via sql.js)

## Rodar
Subir servidor:
./start.sh

Testar:
./teste.sh

Launch (start + testes):
./launch.sh

Backup:
./backup.sh

## URLs
- http://127.0.0.1:8080/login.html
- http://127.0.0.1:8080/dashboard.html
- http://127.0.0.1:8080/admin.html

Admin padrão:
- admin@hbk.com / 123456
MD

echo "== (26) Empacotando release =="
TS="$(date +%Y%m%d-%H%M%S)"
OUT_TGZ="hbk-gestor-release-$TS.tar.gz"
tar -czf "$OUT_TGZ" \
  --exclude="node_modules" \
  --exclude="backups" \
  --exclude="server.log" \
  --exclude="server.pid" \
  --exclude="*.log" \
  --exclude="*.pid" \
  --exclude="body.json" \
  --exclude=".git" \
  .
echo "✅ OK: $OUT_TGZ"

echo "== FIM: rodando launch pra garantir =="
./launch.sh

echo "✅ RELEASE ALL concluído."
echo "Arquivo gerado: $OUT_TGZ"
echo "Abra: http://127.0.0.1:8080/dashboard.html"
SH

## 2.3 Salvar e rodar
No nano:
- CTRL+O, ENTER
- CTRL+X

Depois:

```bash
chmod +x release-all.sh
./release-all.sh
