/**
 * HBK Gestor - server.js
 * - /api/ping
 * - /api/login
 * - /api/me
 * - Serve arquivos estáticos (login.html, dashboard.html, admin.html)
 *
 * Requisitos:
 *   npm i express cors dotenv jsonwebtoken
 */

const path = require("path");
const fs = require("fs");

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");

const app = express();

// ===== Config =====
const PORT = Number(process.env.PORT || 8080);
const JWT_SECRET = process.env.JWT_SECRET || "dev_secret_change_me";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@hbk.com";
const ADMIN_SENHA = process.env.ADMIN_SENHA || "admin"; // só pra dev/local

// ===== Middlewares =====
app.use(cors());
app.use(express.json({ limit: "2mb" }));

// Servir arquivos estáticos (seu front .html)
const publicDir = path.join(__dirname, "public");
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
} else {
  // fallback: se seus .html estão na raiz do projeto
  app.use(express.static(__dirname));
}

// ===== Helpers =====
function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

function auth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ ok: false, error: "SEM_TOKEN" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    return next();
  } catch (e) {
    return res.status(401).json({ ok: false, error: "TOKEN_INVALIDO" });
  }
}

// ===== Rotas API =====
app.get("/api/ping", (req, res) => {
  res.json({ ok: true, hora: new Date().toISOString(), env: process.env.NODE_ENV || "production" });
});

/**
 * POST /api/login
 * body: { email, senha }  (ou { email, password })
 */
app.post("/api/login", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const senha = String(req.body?.senha || req.body?.password || "").trim();

  if (!email || !senha) {
    return res.status(400).json({ ok: false, error: "EMAIL_E_SENHA_OBRIGATORIOS" });
  }

  // Login simples (admin)
  if (email === ADMIN_EMAIL.toLowerCase() && senha === ADMIN_SENHA) {
    const user = { id: 1, email: ADMIN_EMAIL, role: "admin" };
    const token = signToken(user);
    return res.json({ ok: true, token, user });
  }

  // Se depois você tiver banco/usuarios, implementa aqui.
  return res.status(401).json({ ok: false, error: "LOGIN_INVALIDO" });
});

app.get("/api/me", auth, (req, res) => {
  // O token já carrega {id,email,role}
  res.json({ id: req.user.id, email: req.user.email, role: req.user.role });
});

// ===== Fallback do front =====
// Se abrir /, manda para login.html (se existir)
app.get("/", (req, res) => {
  // tenta login.html na pasta estática
  const loginPath1 = path.join(publicDir, "login.html");
  const loginPath2 = path.join(__dirname, "login.html");

  if (fs.existsSync(loginPath1)) return res.sendFile(loginPath1);
  if (fs.existsSync(loginPath2)) return res.sendFile(loginPath2);

  res.type("text").send("HBK Gestor online. (login.html não encontrado)");
});

// ===== Start =====
app.listen(PORT, "0.0.0.0", () => {
  console.log("🔥 Servidor rodando em http://localhost:" + PORT);
  console.log("URLs:");
  console.log("  http://127.0.0.1:" + PORT + "/login.html");
  console.log("  http://127.0.0.1:" + PORT + "/dashboard.html");
  console.log("  http://127.0.0.1:" + PORT + "/admin.html");
});
