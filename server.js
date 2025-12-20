require("dotenv").config();

const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const initSqlJs = require("sql.js");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const app = express();

const PORT = Number(process.env.PORT || 8080);
const SECRET = String(process.env.JWT_SECRET || "HBK_SUPER_SECRET");
const NODE_ENV = String(process.env.NODE_ENV || "development");
const CORS_ORIGIN = String(process.env.CORS_ORIGIN || "*");

app.use(helmet());
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

app.use(cors({ origin: CORS_ORIGIN === "*" ? true : CORS_ORIGIN }));
app.use(express.json());
app.use(express.static("public"));

let db;

/* ================= UTIL ================= */

function nowIso() {
  return new Date().toISOString();
}

function saveDb() {
  try {
    fs.writeFileSync("hbkgestor.sqlite", Buffer.from(db.export()));
  } catch (e) {
    console.error("❌ Falha ao salvar DB:", e);
  }
}

function parseDateRange(req) {
  const de = (req.query.de || "").trim();
  const ate = (req.query.ate || "").trim();

  const okDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);

  let deIso = null;
  let ateIso = null;

  if (de) {
    if (!okDate(de)) return { erro: "Data 'de' inválida. Use YYYY-MM-DD" };
    deIso = `${de}T00:00:00.000Z`;
  }
  if (ate) {
    if (!okDate(ate)) return { erro: "Data 'ate' inválida. Use YYYY-MM-DD" };
    ateIso = `${ate}T23:59:59.999Z`;
  }
  if (deIso && ateIso && deIso > ateIso) return { erro: "'de' não pode ser maior que 'ate'" };

  return { deIso, ateIso };
}

function ensureSchema() {
  // revendedores
  db.run(`
    CREATE TABLE IF NOT EXISTS revendedores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE,
      senha TEXT,
      role TEXT DEFAULT 'vendedor',
      ativo INTEGER DEFAULT 1
    );
  `);

  // clientes
  db.run(`
    CREATE TABLE IF NOT EXISTS clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      revendedor_id INTEGER,
      nome TEXT NOT NULL,
      whatsapp TEXT,
      plano TEXT,
      criado_em TEXT DEFAULT (datetime('now')),
      telefone TEXT,
      cidade TEXT
    );
  `);

  // coluna criado_em em ISO (garantia)
  // (se já existir, ok)
}

function ensureAdminUser() {
  const email = "admin@hbk.com";
  const senha = "123456";
  const senhaHash = bcrypt.hashSync(senha, 10);

  const stmt = db.prepare("SELECT id FROM revendedores WHERE email = ?");
  stmt.bind([email]);

  if (stmt.step()) {
    stmt.free();
    console.log("✅ Admin já existe no banco:", email);
    return;
  }
  stmt.free();

  db.run(
    "INSERT INTO revendedores (email, senha, role, ativo) VALUES (?, ?, 'admin', 1)",
    [email, senhaHash]
  );
  saveDb();
  console.log("✅ Admin criado:", email, "| senha:", senha);
}

function getAuthToken(req) {
  const h = req.headers.authorization || "";
  if (!h.startsWith("Bearer ")) return null;
  return h.slice(7).trim();
}

function auth(req, res, next) {
  const token = getAuthToken(req);
  if (!token) return res.status(401).json({ erro: "Token ausente" });

  try {
    const decoded = jwt.verify(token, SECRET);
    req.user = decoded;
    next();
  } catch (e) {
    return res.status(401).json({ erro: "Token inválido" });
  }
}

function adminOnly(req, res, next) {
  if (req.user?.role !== "admin") return res.status(403).json({ erro: "Acesso negado (somente admin)" });
  next();
}

/* ================= ROTAS ================= */

app.get("/api/ping", (req, res) => {
  res.json({ ok: true, hora: nowIso(), env: NODE_ENV });
});

// RESET ADMIN (debug/recuperação)
app.get("/api/reset-admin", (req, res) => {
  const senhaHash = bcrypt.hashSync("123456", 10);
  db.run("UPDATE revendedores SET senha = ?, role='admin', ativo=1 WHERE email = ?", [senhaHash, "admin@hbk.com"]);
  saveDb();
  res.json({ ok: true, msg: "Senha do admin resetada para 123456" });
});

// LOGIN
app.post("/api/login", (req, res) => {
  const { email, senha } = req.body || {};
  if (!email || !senha) return res.status(400).json({ erro: "Informe email e senha" });

  const stmt = db.prepare("SELECT id, email, senha, role, ativo FROM revendedores WHERE email = ?");
  stmt.bind([email]);

  if (!stmt.step()) {
    stmt.free();
    return res.status(401).json({ erro: "Usuário não encontrado" });
  }

  const user = stmt.getAsObject();
  stmt.free();

  if (Number(user.ativo) !== 1) return res.status(403).json({ erro: "Usuário desativado" });
  if (!bcrypt.compareSync(String(senha), String(user.senha))) return res.status(401).json({ erro: "Senha inválida" });

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    SECRET,
    { expiresIn: "2h" }
  );

  res.json({ token });
});

// ME
app.get("/api/me", auth, (req, res) => {
  res.json({ id: req.user.id, email: req.user.email, role: req.user.role });
});

/* ================= CLIENTES ================= */

// LISTAR (paginação)
app.get("/api/clientes", auth, (req, res) => {
  const limit = Math.max(1, Math.min(50, Number(req.query.limit || 5)));
  const offset = Math.max(0, Number(req.query.offset || 0));

  const isAdmin = req.user.role === "admin";
  const where = isAdmin ? "" : "WHERE revendedor_id = ?";
  const args = isAdmin ? [] : [req.user.id];

  const stmtTotal = db.prepare(`SELECT COUNT(*) AS total FROM clientes ${where}`);
  stmtTotal.bind(args);
  stmtTotal.step();
  const total = stmtTotal.getAsObject().total;
  stmtTotal.free();

  const stmt = db.prepare(`
    SELECT id, revendedor_id, nome, whatsapp, plano, criado_em, telefone, cidade
    FROM clientes
    ${where}
    ORDER BY id DESC
    LIMIT ? OFFSET ?
  `);
  stmt.bind([...args, limit, offset]);

  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();

  res.json({ items: rows, total });
});

// CRIAR
app.post("/api/clientes", auth, (req, res) => {
  const { nome, telefone, cidade } = req.body || {};
  if (!nome) return res.status(400).json({ erro: "Nome é obrigatório" });

  const isAdmin = req.user.role === "admin";
  const revendedor_id = isAdmin ? null : req.user.id;

  db.run(
    "INSERT INTO clientes (revendedor_id, nome, telefone, cidade, criado_em) VALUES (?, ?, ?, ?, ?)",
    [revendedor_id, nome, telefone || null, cidade || null, nowIso()]
  );
  saveDb();

  const stmt = db.prepare("SELECT * FROM clientes ORDER BY id DESC LIMIT 1");
  stmt.step();
  const created = stmt.getAsObject();
  stmt.free();

  res.json(created);
});

// EDITAR
app.put("/api/clientes/:id", auth, (req, res) => {
  const id = Number(req.params.id);
  const { nome, telefone, cidade } = req.body || {};

  const stmt = db.prepare("SELECT id, revendedor_id FROM clientes WHERE id = ?");
  stmt.bind([id]);
  if (!stmt.step()) {
    stmt.free();
    return res.status(404).json({ erro: "Cliente não encontrado" });
  }
  const row = stmt.getAsObject();
  stmt.free();

  const isAdmin = req.user.role === "admin";
  if (!isAdmin && Number(row.revendedor_id) !== Number(req.user.id)) {
    return res.status(403).json({ erro: "Sem permissão para editar este cliente" });
  }

  db.run(
    "UPDATE clientes SET nome = COALESCE(?, nome), telefone = COALESCE(?, telefone), cidade = COALESCE(?, cidade) WHERE id = ?",
    [nome || null, telefone || null, cidade || null, id]
  );
  saveDb();

  const out = db.prepare("SELECT * FROM clientes WHERE id = ?");
  out.bind([id]);
  out.step();
  const updated = out.getAsObject();
  out.free();

  res.json(updated);
});

// EXCLUIR (somente admin)
app.delete("/api/clientes/:id", auth, adminOnly, (req, res) => {
  const id = Number(req.params.id);
  db.run("DELETE FROM clientes WHERE id = ?", [id]);
  saveDb();
  res.json({ ok: true });
});

// CSV (somente admin)
app.get("/api/clientes.csv", auth, adminOnly, (req, res) => {
  const stmt = db.prepare(`
    SELECT id, nome, telefone, cidade, criado_em
    FROM clientes
    ORDER BY id DESC
  `);

  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();

  const header = ["id","nome","telefone","cidade","criado_em"];
  const csvLines = [header.join(",")];

  for (const r of rows) {
    const line = [
      r.id,
      (r.nome || "").toString().replaceAll('"','""'),
      (r.telefone || "").toString().replaceAll('"','""'),
      (r.cidade || "").toString().replaceAll('"','""'),
      (r.criado_em || "").toString().replaceAll('"','""')
    ].map(v => `"${v}"`).join(",");
    csvLines.push(line);
  }

  const csv = csvLines.join("\n") + "\n";
  const filename = `clientes_admin_${new Date().toISOString().slice(0,10)}.csv`;

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
});

/* ================= RELATÓRIOS ================= */

app.get("/api/relatorios/resumo", auth, (req, res) => {
  const range = parseDateRange(req);
  if (range && range.erro) return res.status(400).json({ erro: range.erro });

  const isAdmin = req.user.role === "admin";
  const whereParts = [];
  const args = [];

  if (!isAdmin) {
    whereParts.push("revendedor_id = ?");
    args.push(req.user.id);
  }
  if (range && range.deIso) { whereParts.push("criado_em >= ?"); args.push(range.deIso); }
  if (range && range.ateIso) { whereParts.push("criado_em <= ?"); args.push(range.ateIso); }

  const where = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";

  // total
  const stTotal = db.prepare(`SELECT COUNT(*) AS total FROM clientes ${where}`);
  stTotal.bind(args);
  stTotal.step();
  const total = stTotal.getAsObject().total;
  stTotal.free();

  // por cidade
  const stCidade = db.prepare(`
    SELECT COALESCE(cidade,'(Sem cidade)') AS cidade, COUNT(*) AS total
    FROM clientes
    ${where}
    GROUP BY COALESCE(cidade,'(Sem cidade)')
    ORDER BY total DESC
  `);
  stCidade.bind(args);
  const porCidade = [];
  while (stCidade.step()) porCidade.push(stCidade.getAsObject());
  stCidade.free();

  // por revendedor
  const stRev = db.prepare(`
    SELECT c.revendedor_id AS revendedor_id,
           COALESCE(r.email,'(Sem revendedor)') AS email,
           COUNT(*) AS total
    FROM clientes c
    LEFT JOIN revendedores r ON r.id = c.revendedor_id
    ${where}
    GROUP BY c.revendedor_id, COALESCE(r.email,'(Sem revendedor)')
    ORDER BY total DESC
  `);
  stRev.bind(args);
  const porRevendedor = [];
  while (stRev.step()) porRevendedor.push(stRev.getAsObject());
  stRev.free();

  res.json({ total, porCidade, porRevendedor });
});

// por dia (linha)
app.get("/api/relatorios/por-dia", auth, (req, res) => {
  const range = parseDateRange(req);
  if (range && range.erro) return res.status(400).json({ erro: range.erro });

  const isAdmin = req.user.role === "admin";
  const whereParts = [];
  const args = [];

  if (!isAdmin) {
    whereParts.push("revendedor_id = ?");
    args.push(req.user.id);
  }
  if (range && range.deIso) { whereParts.push("criado_em >= ?"); args.push(range.deIso); }
  if (range && range.ateIso) { whereParts.push("criado_em <= ?"); args.push(range.ateIso); }

  const where = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";

  const stmt = db.prepare(`
    SELECT substr(criado_em,1,10) AS dia, COUNT(*) AS total
    FROM clientes
    ${where}
    GROUP BY substr(criado_em,1,10)
    ORDER BY dia ASC
  `);
  stmt.bind(args);

  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();

  res.json(rows);
});

/* ================= ✅ ADMIN: REVENDEDORES ================= */

// LISTAR
app.get("/api/revendedores", auth, adminOnly, (req, res) => {
  const stmt = db.prepare("SELECT id, email, role, ativo FROM revendedores ORDER BY id ASC");
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  res.json({ items: rows });
});

// CRIAR
app.post("/api/revendedores", auth, adminOnly, (req, res) => {
  const { email, senha, role, ativo } = req.body || {};
  if (!email || !senha) return res.status(400).json({ erro: "Email e senha são obrigatórios" });

  const senhaHash = bcrypt.hashSync(String(senha), 10);
  const r = (role === "admin" ? "admin" : "vendedor");
  const a = (ativo === 0 || ativo === "0") ? 0 : 1;

  try {
    db.run(
      "INSERT INTO revendedores (email, senha, role, ativo) VALUES (?, ?, ?, ?)",
      [email, senhaHash, r, a]
    );
    saveDb();
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: "Email já existe" });
  }
});

// ATUALIZAR (role/ativo)
app.put("/api/revendedores/:id", auth, adminOnly, (req, res) => {
  const id = Number(req.params.id);
  const { role, ativo } = req.body || {};
  const r = (role === "admin" ? "admin" : "vendedor");
  const a = (ativo === 0 || ativo === "0") ? 0 : 1;

  db.run("UPDATE revendedores SET role = ?, ativo = ? WHERE id = ?", [r, a, id]);
  saveDb();
  res.json({ ok: true });
});

/* ================= INIT DB ================= */

initSqlJs()
  .then((SQL) => {
    if (fs.existsSync("hbkgestor.sqlite")) {
      const filebuffer = fs.readFileSync("hbkgestor.sqlite");
      db = new SQL.Database(filebuffer);
    } else {
      db = new SQL.Database();
    }

    ensureSchema();
    ensureAdminUser();
    saveDb();

    console.log("✅ Banco carregado com sucesso");
    app.listen(PORT, "0.0.0.0", () => {
      console.log("🔥 Servidor rodando em http://localhost:" + PORT);
    });
  })
  .catch((err) => console.error("❌ Erro ao iniciar:", err));
