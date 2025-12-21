/**
 * HBK Gestor - Backend (Render/Termux)
 * Rotas:
 *  - GET  /api/ping
 *  - GET  /api/build   (mostra se Render está rodando essa versão)
 *  - POST /api/login   {email, senha} (ou {email, password})
 *  - GET  /api/me      (Bearer token)
 *  - GET  /api/resumo  (Bearer token) (placeholder)
 *
 * Admin:
 *  email: admin@hbk.com
 *  senha aceita: 123456 OU admin   (para não travar acesso)
 *
 * Dependências:
 *   npm i express cors dotenv jsonwebtoken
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

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin@hbk.com").toLowerCase();

// aceita 2 senhas para não travar login no deploy
const ADMIN_SENHAS = new Set(["123456", "admin"]);
if (process.env.ADMIN_SENHA && String(process.env.ADMIN_SENHA).trim()) {
  ADMIN_SENHAS.add(String(process.env.ADMIN_SENHA).trim());
}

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
  if (!token) return res.status(401).json({ ok: false, erro: "Token ausente" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (e) {
    return res.status(401).json({ ok: false, erro: "Token inválido" });
  }
}

// ===== API =====
app.get("/api/ping", (req, res) => {
  res.json({ ok: true, hora: new Date().toISOString(), env: process.env.NODE_ENV || "production" });
});

// MOSTRA SE O RENDER ESTÁ RODANDO ESTA VERSÃO
app.get("/api/build", (req, res) => {
  res.json({
    ok: true,
    build: "HBK_BUILD_2025-12-21T06:10Z",
    node: process.version,
    env: process.env.NODE_ENV || "production",
    port: PORT,
    adminEmail: ADMIN_EMAIL,
    aceitaSenhas: ["123456", "admin", process.env.ADMIN_SENHA ? "(ENV)" : null].filter(Boolean),
  });
});

// LOGIN
app.post("/api/login", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const senha = String(req.body?.senha || req.body?.password || "").trim();

  if (!email || !senha) {
    return res.status(400).json({ ok: false, erro: "Email e senha são obrigatórios" });
  }

  if (email === ADMIN_EMAIL && ADMIN_SENHAS.has(senha)) {
    const user = { id: 1, email: ADMIN_EMAIL, role: "admin" };
    const token = signToken(user);
    return res.json({ ok: true, token, user });
  }

  return res.status(401).json({ ok: false, error: "LOGIN_INVALIDO" });
});

// ME
app.get("/api/me", auth, (req, res) => {
  res.json({ id: req.user.id, email: req.user.email, role: req.user.role || "admin" });
});

// RESUMO placeholder
app.get("/api/resumo", auth, (req, res) => {
  res.json({ total: 0, porCidade: [], porRevendedor: [], msg: "placeholder" });
});

// ROOT -> login.html
app.get("/", (req, res) => {
  const loginPath = path.join(PUBLIC_DIR, "login.html");
  if (fs.existsSync(loginPath)) return res.sendFile(loginPath);
  return res.type("text").send("HBK Gestor online. (public/login.html não encontrado)");
});

// fallback: qualquer coisa não-api vai pro login
app.get(/^\/(?!api).*/, (req, res) => {
  const loginPath = path.join(PUBLIC_DIR, "login.html");
  if (fs.existsSync(loginPath)) return res.sendFile(loginPath);
  return res.status(404).type("text").send("Arquivo não encontrado.");
});

// START
app.listen(PORT, "0.0.0.0", () => {
  console.log("🔥 Servidor rodando em http://localhost:" + PORT);
  console.log("Admin:", ADMIN_EMAIL, "/ (123456 ou admin)");
});
