cd ~/admin-hbk

cat > server.js <<'EOF'
/**
 * HBK Gestor - Backend simples (Render/Termux)
 * Rotas:
 *  - GET  /api/ping
 *  - POST /api/login   {email, senha} (ou {email, password})
 *  - GET  /api/me      (Bearer token)
 *  - GET  /api/resumo  (Bearer token) (placeholder p/ dashboard)
 *
 * Admin fixo:
 *  email: admin@hbk.com
 *  senha: 123456
 *
 * Dependências:
 *  npm i express cors dotenv jsonwebtoken
 */

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const path = require("path");
const fs = require("fs");

const app = express();

// ===== Config =====
const PORT = Number(process.env.PORT || 8080);
const JWT_SECRET = process.env.JWT_SECRET || "HBK_SUPER_SECRET_CHANGE_ME";

// Admin fixo (padrão)
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin@hbk.com").toLowerCase();
const ADMIN_SENHA = process.env.ADMIN_SENHA || "123456";

// ===== Middlewares =====
app.use(cors({ origin: process.env.CORS_ORIGIN || "*" }));
app.use(express.json({ limit: "2mb" }));

// ===== Static =====
const PUBLIC_DIR = path.join(__dirname, "public");
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR, { extensions: ["html"] }));
}

// ===== Helpers =====
function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

function auth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) return res.status(401).json({ erro: "Token ausente" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (e) {
    return res.status(401).json({ erro: "Token inválido" });
  }
}

// ===== API =====
app.get("/api/ping", (req, res) => {
  res.json({ ok: true, hora: new Date().toISOString(), env: process.env.NODE_ENV || "production" });
});

// LOGIN
app.post("/api/login", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const senha = String(req.body?.senha || req.body?.password || "").trim();

  if (!email || !senha) {
    return res.status(400).json({ erro: "Email e senha são obrigatórios" });
  }

  // Admin fixo
  if (email === ADMIN_EMAIL && senha === ADMIN_SENHA) {
    const user = { id: 1, email: ADMIN_EMAIL, role: "admin" };
    const token = signToken(user);
    return res.json({ token, user });
  }

  return res.status(401).json({ erro: "Senha inválida" });
});

// ME
app.get("/api/me", auth, (req, res) => {
  res.json({ id: req.user.id, email: req.user.email, role: req.user.role || "admin" });
});

// RESUMO (placeholder p/ dashboard não quebrar)
app.get("/api/resumo", auth, (req, res) => {
  res.json({
    total: 0,
    porCidade: [],
    porRevendedor: [],
    msg: "Resumo placeholder (você pode ligar no banco depois)"
  });
});

// ROOT -> login.html
app.get("/", (req, res) => {
  const loginPath = path.join(PUBLIC_DIR, "login.html");
  if (fs.existsSync(loginPath)) return res.sendFile(loginPath);
  return res.type("text").send("HBK Gestor online. (public/login.html não encontrado)");
});

// fallback: qualquer coisa não-api vai pro login.html (evita Cannot GET /)
app.get(/^\/(?!api).*/, (req, res) => {
  const loginPath = path.join(PUBLIC_DIR, "login.html");
  if (fs.existsSync(loginPath)) return res.sendFile(loginPath);
  return res.status(404).type("text").send("Arquivo não encontrado.");
});

// START
app.listen(PORT, "0.0.0.0", () => {
  console.log("🔥 Servidor rodando em http://localhost:" + PORT);
  console.log("Admin:", ADMIN_EMAIL, "/", ADMIN_SENHA);
});
EOF
