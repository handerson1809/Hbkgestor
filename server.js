const express = require("express");
const path = require("path");

const app = express();
app.use(express.json());

// ======= API =======
app.get("/api/ping", (req, res) => {
  res.json({ ok: true, hora: new Date().toISOString(), env: process.env.NODE_ENV || "dev" });
});

// ======= STATIC =======
const PUBLIC_DIR = path.join(__dirname, "public");

// Serve arquivos estáticos (login.html, dashboard.html, admin.html, css, js etc)
app.use(express.static(PUBLIC_DIR, { extensions: ["html"] }));

// / -> login.html
app.get("/", (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "login.html"));
});

// Qualquer rota que NÃO seja /api e NÃO exista como arquivo -> login.html
app.get(/^\/(?!api).*/, (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "login.html"));
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log("🔥 Servidor rodando em http://localhost:" + PORT);
});
