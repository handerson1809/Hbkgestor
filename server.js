"use strict";

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");
const initSqlJs = require("sql.js");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const app = express();

const PORT = Number(process.env.PORT || 8080);
const JWT_SECRET = String(process.env.JWT_SECRET || "HBK_SUPER_SECRET");
const NODE_ENV = String(process.env.NODE_ENV || "development");
const CORS_ORIGIN = String(process.env.CORS_ORIGIN || "*");

// ✅ Em produção (Render), use DB_PATH=./data/hbkgestor.sqlite
const DB_PATH =
  process.env.DB_PATH ||
  (NODE_ENV === "production" ? "./data/hbkgestor.sqlite" : path.join(__dirname, "hbkgestor.sqlite"));

app.use(
  cors({
    origin: CORS_ORIGIN === "*" ? true : CORS_ORIGIN,
    credentials: true,
  })
);

app.use(express.json({ limit: "1mb" }));

// ✅ Helmet SEM CSP (necessário porque seu HTML usa <script> inline)
app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);

// ✅ Rate limit básico
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// ✅ Static frontend
app.use(express.static("public"));

// HBK_FEATURES_V2_BEGIN
// ✅ Auth + RBAC + Users/Revendedores + Financeiro + Troca senha
function nowISO(){ return new Date().toISOString(); }
function safeJSON(s, fallback){ try { return JSON.parse(s); } catch(e){ return fallback; } }

function authRequired(req,res,next){
  try{
    const h=req.headers.authorization||"";
    const token=h.startsWith("Bearer ")?h.slice(7):"";
    if(!token) return res.status(401).json({error:"Sem token"});
    const jwt=require("jsonwebtoken");
    const payload=jwt.verify(token, process.env.JWT_SECRET||"HBK_SUPER_SECRET");
    req.user=payload;
    return next();
  }catch(e){
    return res.status(401).json({error:"Token inválido"});
  }
}
function requireRole(role){
  return (req,res,next)=>{
    if(!req.user) return res.status(401).json({error:"Sem auth"});
    if(req.user.role!==role) return res.status(403).json({error:"Sem permissão"});
    return next();
  };
}

// ✅ DB helpers (funciona mesmo com db sendo inicializado depois)
let __extraReady=false;
function ensureExtraTables(){
  if(__extraReady) return;
  if(!db) return;
  // users (admin/revendedor)
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    senha_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT revendedor,
    criado_em TEXT NOT NULL
  )`);

  // financeiro
  db.run(`CREATE TABLE IF NOT EXISTS financeiro_lancamentos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo TEXT NOT NULL, -- entrada|saida
    descricao TEXT NOT NULL,
    valor REAL NOT NULL,
    data TEXT NOT NULL, -- YYYY-MM-DD
    revendedor_id INTEGER, -- opcional
    criado_em TEXT NOT NULL
  )`);

  __extraReady=true;
}

function rowsAll(sql, params=[]){ ensureExtraTables(); const stmt=db.prepare(sql); stmt.bind(params); const out=[]; while(stmt.step()) out.push(stmt.getAsObject()); stmt.free(); return out; }
function run(sql, params=[]){ ensureExtraTables(); const stmt=db.prepare(sql); stmt.run(params); stmt.free(); }
function one(sql, params=[]){ const r=rowsAll(sql,params); return r[0]||null; }



// ✅ (1) USERS/REVENDEDORES (ADMIN)
app.get("/api/users", authRequired, requireRole("admin"), (req,res)=>{
  try{
    const r=rowsAll("SELECT id,email,role,criado_em FROM users ORDER BY id DESC");
    return res.json(r);
  }catch(e){ return res.status(500).json({error:"Erro listar users"}); }
});

app.post("/api/users", authRequired, requireRole("admin"), async (req,res)=>{
  try{
    const {email,senha,role}=req.body||{};
    if(!email||!senha) return res.status(400).json({error:"email e senha obrigatórios"});
    const senha_hash=await bcrypt.hash(String(senha),10);
    run("INSERT INTO users(email,senha_hash,role,criado_em) VALUES (?,?,?,?)", [String(email).toLowerCase(), senha_hash, role||"revendedor", nowISO()]);
    return res.json({ok:true});
  }catch(e){ return res.status(500).json({error:"Erro criar user (talvez email já exista)"}); }
});

app.put("/api/users/:id", authRequired, requireRole("admin"), async (req,res)=>{
  try{
    const id=Number(req.params.id);
    const {role,senha}=req.body||{};
    if(role) run("UPDATE users SET role=? WHERE id=?", [role,id]);
    if(senha){ const h=await bcrypt.hash(String(senha),10); run("UPDATE users SET senha_hash=? WHERE id=?", [h,id]); }
    return res.json({ok:true});
  }catch(e){ return res.status(500).json({error:"Erro atualizar user"}); }
});

app.delete("/api/users/:id", authRequired, requireRole("admin"), (req,res)=>{
  try{
    const id=Number(req.params.id);
    run("DELETE FROM users WHERE id=?", [id]);
    return res.json({ok:true});
  }catch(e){ return res.status(500).json({error:"Erro deletar user"}); }
});

// ✅ (2) TROCAR SENHA (LOGADO)
app.post("/api/change-password", authRequired, async (req,res)=>{
  try{
    const {senhaAtual,novaSenha}=req.body||{};
    if(!senhaAtual||!novaSenha) return res.status(400).json({error:"senhaAtual e novaSenha obrigatórias"});
    ensureExtraTables();
    const u = one("SELECT * FROM users WHERE email=?", [String(req.user.email).toLowerCase()]);
    // admin pode estar fora da tabela users dependendo da sua implementação antiga
    if(!u) return res.status(400).json({error:"Usuário não está na tabela users. Crie via /api/users"});
    const ok = await bcrypt.compare(String(senhaAtual), u.senha_hash);
    if(!ok) return res.status(401).json({error:"Senha atual incorreta"});
    const h = await bcrypt.hash(String(novaSenha),10);
    run("UPDATE users SET senha_hash=? WHERE id=?", [h, u.id]);
    return res.json({ok:true});
  }catch(e){ return res.status(500).json({error:"Erro trocar senha"}); }
});

// ✅ (5) FINANCEIRO (ADMIN lista tudo; revendedor pode filtrar por revendedor_id)
app.get("/api/financeiro/lancamentos", authRequired, (req,res)=>{
  try{
    const {revendedor_id, de, ate} = req.query || {};
    let sql="SELECT * FROM financeiro_lancamentos WHERE 1=1";
    const p=[];
    if(revendedor_id){ sql+=" AND revendedor_id=?"; p.push(Number(revendedor_id)); }
    if(de){ sql+=" AND data>=?"; p.push(String(de)); }
    if(ate){ sql+=" AND data<=?"; p.push(String(ate)); }
    sql+=" ORDER BY data DESC, id DESC";
    return res.json(rowsAll(sql,p));
  }catch(e){ return res.status(500).json({error:"Erro listar lançamentos"}); }
});

app.post("/api/financeiro/lancamentos", authRequired, (req,res)=>{
  try{
    const {tipo,descricao,valor,data,revendedor_id}=req.body||{};
    if(!tipo||!descricao||valor==null||!data) return res.status(400).json({error:"tipo,descricao,valor,data obrigatórios"});
    run("INSERT INTO financeiro_lancamentos(tipo,descricao,valor,data,revendedor_id,criado_em) VALUES (?,?,?,?,?,?)",
      [String(tipo), String(descricao), Number(valor), String(data), revendedor_id==null?null:Number(revendedor_id), nowISO()]);
    return res.json({ok:true});
  }catch(e){ return res.status(500).json({error:"Erro criar lançamento"}); }
});

app.delete("/api/financeiro/lancamentos/:id", authRequired, requireRole("admin"), (req,res)=>{
  try{
    run("DELETE FROM financeiro_lancamentos WHERE id=?", [Number(req.params.id)]);
    return res.json({ok:true});
  }catch(e){ return res.status(500).json({error:"Erro deletar lançamento"}); }
});

// ✅ (6) Página admin só para role=admin (front vai redirecionar se não for)
// HBK_FEATURES_V2_END

// ✅ SEED DEMO (criar dados no Render) - protegido por admin
app.post("/api/seed", auth, (req, res) => {
  try {
    if (!req.user || req.user.role !== "admin") {
      return res.status(403).json({ error: "Apenas admin" });
    }

    const now = new Date().toISOString();
    const itens = [
      ["Cliente Demo 1", "11911111111", "São Paulo", now],
      ["Cliente Demo 2", "21922222222", "Rio de Janeiro", now],
      ["Cliente Demo 3", "22933333333", "Itaperuna", now],
      ["Cliente Demo 4", "11944444444", "Santos", now],
      ["Cliente Demo 5", "31955555555", "Belo Horizonte", now],
    ];

    // cria tabela se não existir
    db.run(`CREATE TABLE IF NOT EXISTS clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      telefone TEXT NOT NULL,
      cidade TEXT NOT NULL,
      criado_em TEXT NOT NULL,
      revendedor_id INTEGER
    )`);

    const st = db.prepare("INSERT INTO clientes (nome, telefone, cidade, criado_em, revendedor_id) VALUES (?, ?, ?, ?, NULL)");
    for (const it of itens) st.run(it);
    st.free();

    return res.json({ ok: true, inserted: itens.length });
  } catch (e) {
    return res.status(500).json({ error: String(e) });
  }
});


// 🔑 ROTA RAIZ → LOGIN AUTOMÁTICO
app.get("/", (req, res) => {
  res.redirect("/login.html");
});

let SQL = null;
let db = null;

// ---------- Helpers DB ----------
function ensureDirForFile(filePath) {
  try {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
  } catch (_) {}
}

function saveDb() {
  if (!db) return;
  try {
    ensureDirForFile(DB_PATH);
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
  } catch (e) {
    console.error("❌ Falha ao salvar banco:", e.message);
  }
}

function dbAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function dbGet(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const ok = stmt.step();
  const row = ok ? stmt.getAsObject() : null;
  stmt.free();
  return row;
}

function dbRun(sql, params = []) {
  db.run(sql, params);
  saveDb();
}

function nowIso() {
  return new Date().toISOString();
}

// ---------- Auth ----------
function auth(req, res, next) {
  const h = req.headers.authorization || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) return res.status(401).json({ erro: "Token ausente" });

  try {
    const payload = jwt.verify(m[1], JWT_SECRET);
    req.user = payload;
    return next();
  } catch (e) {
    return res.status(401).json({ erro: "Token inválido" });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") return res.status(403).json({ erro: "Acesso negado (somente admin)" });
  next();
}

// ---------- Init DB ----------
function initSchema() {
  db.run(`
    CREATE TABLE IF NOT EXISTS revendedores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE,
      senha TEXT,
      role TEXT DEFAULT 'vendedor',
      ativo INTEGER DEFAULT 1
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      revendedor_id INTEGER,
      nome TEXT,
      telefone TEXT,
      cidade TEXT,
      whatsapp TEXT,
      plano TEXT,
      criado_em TEXT,
      FOREIGN KEY (revendedor_id) REFERENCES revendedores(id)
    );
  `);

  saveDb();
}

function ensureAdminUser() {
  const adminEmail = "admin@hbk.com";
  const admin = dbGet("SELECT * FROM revendedores WHERE email = ?", [adminEmail]);

  if (admin) {
    console.log("✅ Admin já existe no banco:", adminEmail);
    return;
  }

  const senhaHash = bcrypt.hashSync("123456", 10);
  dbRun("INSERT INTO revendedores (email, senha, role, ativo) VALUES (?, ?, 'admin', 1)", [
    adminEmail,
    senhaHash,
  ]);
  console.log("✅ Admin criado:", adminEmail, "/ 123456");
}

// ---------- Rotas ----------
app.get("/api/ping", (req, res) => {
  res.json({ ok: true, hora: nowIso(), env: NODE_ENV });
});

// 🔧 Reset admin (apenas para setup)
app.get("/api/reset-admin", (req, res) => {
  const senhaHash = bcrypt.hashSync("123456", 10);
  const adminEmail = "admin@hbk.com";
  const admin = dbGet("SELECT * FROM revendedores WHERE email = ?", [adminEmail]);

  if (!admin) {
    dbRun("INSERT INTO revendedores (email, senha, role, ativo) VALUES (?, ?, 'admin', 1)", [
      adminEmail,
      senhaHash,
    ]);
    return res.json({ ok: true, msg: "Admin criado e senha setada para 123456" });
  }

  dbRun("UPDATE revendedores SET senha = ?, role = 'admin', ativo = 1 WHERE email = ?", [senhaHash, adminEmail]);
  res.json({ ok: true, msg: "Senha do admin resetada para 123456" });
});

// 🔐 LOGIN
app.post("/api/login", (req, res) => {
  if (!db) return res.status(503).json({ erro: "Banco ainda carregando" });

  const { email, senha } = req.body || {};
  if (!email || !senha) return res.status(400).json({ erro: "Email e senha são obrigatórios" });

  const user = dbGet("SELECT * FROM revendedores WHERE email = ? AND ativo = 1", [String(email).trim()]);
  if (!user) return res.status(401).json({ erro: "Usuário não encontrado" });

  if (!bcrypt.compareSync(String(senha), String(user.senha))) {
    return res.status(401).json({ erro: "Senha inválida" });
  }

  const token = jwt.sign({ id: user.id, email: user.email, role: user.role || "vendedor" }, JWT_SECRET, {
    expiresIn: "2h",
  });

  res.json({ token });
});

// 👤 ME
app.get("/api/me", auth, (req, res) => {
  res.json({ id: req.user.id, email: req.user.email, role: req.user.role });
});

// ---------- Revendedores (admin) ----------
app.get("/api/revendedores", auth, requireAdmin, (req, res) => {
  const items = dbAll("SELECT id, email, role, ativo FROM revendedores ORDER BY id ASC");
  res.json({ items });
});

app.post("/api/revendedores", auth, requireAdmin, (req, res) => {
  const { email, senha, role } = req.body || {};
  if (!email || !senha) return res.status(400).json({ erro: "Email e senha são obrigatórios" });

  const exists = dbGet("SELECT id FROM revendedores WHERE email = ?", [String(email).trim()]);
  if (exists) return res.status(409).json({ erro: "Email já existe" });

  const senhaHash = bcrypt.hashSync(String(senha), 10);
  dbRun("INSERT INTO revendedores (email, senha, role, ativo) VALUES (?, ?, ?, 1)", [
    String(email).trim(),
    senhaHash,
    role === "admin" ? "admin" : "vendedor",
  ]);

  res.json({ ok: true });
});

// ---------- Clientes ----------
function canSeeCliente(reqUser, clienteRow) {
  if (reqUser.role === "admin") return true;
  return Number(clienteRow.revendedor_id) === Number(reqUser.id);
}

app.get("/api/clientes", auth, (req, res) => {
  const limit = Math.min(Number(req.query.limit || 50), 200);
  const offset = Math.max(Number(req.query.offset || 0), 0);

  let items = [];
  let total = 0;

  if (req.user.role === "admin") {
    total = dbGet("SELECT COUNT(*) AS c FROM clientes", [])?.c || 0;
    items = dbAll(
      "SELECT * FROM clientes ORDER BY id DESC LIMIT ? OFFSET ?",
      [limit, offset]
    );
  } else {
    total = dbGet("SELECT COUNT(*) AS c FROM clientes WHERE revendedor_id = ?", [req.user.id])?.c || 0;
    items = dbAll(
      "SELECT * FROM clientes WHERE revendedor_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
      [req.user.id, limit, offset]
    );
  }

  res.json({ items, total });
});

app.post("/api/clientes", auth, (req, res) => {
  const { nome, telefone, cidade } = req.body || {};
  if (!nome) return res.status(400).json({ erro: "Nome é obrigatório" });

  const revendedor_id = req.user.role === "admin" ? null : req.user.id;

  dbRun(
    "INSERT INTO clientes (revendedor_id, nome, telefone, cidade, criado_em) VALUES (?, ?, ?, ?, ?)",
    [revendedor_id, nome, telefone || null, cidade || null, nowIso()]
  );

  const id = dbGet("SELECT last_insert_rowid() AS id")?.id;
  const row = dbGet("SELECT * FROM clientes WHERE id = ?", [id]);
  res.json(row);
});

app.put("/api/clientes/:id", auth, (req, res) => {
  const id = Number(req.params.id);
  const row = dbGet("SELECT * FROM clientes WHERE id = ?", [id]);
  if (!row) return res.status(404).json({ erro: "Cliente não encontrado" });

  if (!canSeeCliente(req.user, row)) {
    return res.status(403).json({ erro: "Sem permissão para editar este cliente" });
  }

  const { nome, telefone, cidade } = req.body || {};
  dbRun("UPDATE clientes SET nome=?, telefone=?, cidade=? WHERE id=?", [
    nome ?? row.nome,
    telefone ?? row.telefone,
    cidade ?? row.cidade,
    id,
  ]);

  res.json(dbGet("SELECT * FROM clientes WHERE id = ?", [id]));
});

app.delete("/api/clientes/:id", auth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  dbRun("DELETE FROM clientes WHERE id = ?", [id]);
  res.json({ ok: true });
});

// CSV (admin) – exporta todos
app.get("/api/clientes.csv", auth, requireAdmin, (req, res) => {
  const rows = dbAll("SELECT id, nome, telefone, cidade, criado_em FROM clientes ORDER BY id DESC");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=clientes.csv");
  res.write("id,nome,telefone,cidade,criado_em\n");
  for (const r of rows) {
    const line = [
      r.id,
      JSON.stringify(r.nome ?? ""),
      JSON.stringify(r.telefone ?? ""),
      JSON.stringify(r.cidade ?? ""),
      JSON.stringify(r.criado_em ?? ""),
    ].join(",");
    res.write(line + "\n");
  }
  res.end();
});

// ---------- Relatórios (admin) ----------
app.get("/api/relatorios/resumo", auth, requireAdmin, (req, res) => {
  const total = dbGet("SELECT COUNT(*) AS c FROM clientes")?.c || 0;

  const porCidade = dbAll(`
    SELECT COALESCE(cidade, '') AS cidade, COUNT(*) AS total
    FROM clientes
    GROUP BY cidade
    ORDER BY total DESC
  `).map((x) => ({ cidade: x.cidade || "(Sem cidade)", total: x.total }));

  const porRevendedor = dbAll(`
    SELECT c.revendedor_id AS revendedor_id,
           COALESCE(r.email, '(Sem revendedor)') AS email,
           COUNT(*) AS total
    FROM clientes c
    LEFT JOIN revendedores r ON r.id = c.revendedor_id
    GROUP BY c.revendedor_id
    ORDER BY total DESC
  `);

  res.json({ total, porCidade, porRevendedor });
});

app.get("/api/relatorios/por-dia", auth, requireAdmin, (req, res) => {
  // agrupa por dia (YYYY-MM-DD) baseado no criado_em ISO
  const rows = dbAll(`
    SELECT substr(criado_em, 1, 10) AS dia, COUNT(*) AS total
    FROM clientes
    GROUP BY substr(criado_em, 1, 10)
    ORDER BY dia ASC
  `);
  res.json(rows);
});

// ---------- Start ----------
initSqlJs()
  .then((SQLLib) => {
    SQL = SQLLib;

    try {
      ensureDirForFile(DB_PATH);

      if (fs.existsSync(DB_PATH)) {
        const filebuffer = fs.readFileSync(DB_PATH);
        db = new SQL.Database(filebuffer);
      } else {
        db = new SQL.Database();
      }

      initSchema();
      ensureAdminUser();

      console.log("✅ Banco carregado com sucesso");
      app.listen(PORT, "0.0.0.0", () => {
        console.log("🔥 Servidor rodando em http://localhost:" + PORT);
      });
    } catch (e) {
      console.error("❌ Erro init DB:", e.message);
      process.exit(1);
    }
  })
  .catch((err) => {
    console.error("❌ Erro ao iniciar sql.js:", err?.message || err);
    process.exit(1);
  });
