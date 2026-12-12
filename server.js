"use strict";

const express = require("express");
const session = require("express-session");
const SessionStore = require("memorystore")(session);
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { emptyShelf, isBackup } = require("./data-model");

function revision(text) {
  return '"' + crypto.createHash("sha256").update(text).digest("hex") + '"';
}

function createStore(file) {
  const directory = path.dirname(file);
  const base = path.basename(file);
  fs.mkdirSync(directory, { recursive: true });

  function write(data) {
    const temporary = file + ".tmp";
    try {
      fs.writeFileSync(temporary, JSON.stringify(data, null, 2));
      fs.renameSync(temporary, file);
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
  }

  function read() {
    const text = fs.readFileSync(file, "utf8");
    const data = JSON.parse(text);
    if (!isBackup(data)) throw new Error("Stored inventory is invalid; restore a valid data.json before starting.");
    return { data, revision: revision(text) };
  }

  function backups() {
    return fs.readdirSync(directory)
      .filter((name) => ["auto", "import", "manual"].some((kind) => name.startsWith(base + "." + kind + "-backup-")) && name.endsWith(".json"))
      .map((name) => ({ name, createdAt: fs.statSync(path.join(directory, name)).mtime.toISOString(),
        kind: name.slice(base.length + 1).split("-backup-")[0] }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name));
  }

  function backup(kind) {
    read();
    const name = base + "." + kind + "-backup-" + new Date().toISOString().replaceAll(":", "-") + "-" + crypto.randomBytes(4).toString("hex") + ".json";
    fs.copyFileSync(file, path.join(directory, name));
    const keep = kind === "auto" ? 5 : 10;
    backups().filter((item) => item.kind === kind).slice(keep).forEach((item) => fs.unlinkSync(path.join(directory, item.name)));
    return name;
  }

  function save(data, expectedRevision, importing = false) {
    if (!isBackup(data)) return { status: 400, error: "Choose a valid Spool Shelf inventory or backup." };
    const current = read();
    if (expectedRevision !== current.revision) return { status: 409, error: "Inventory changed on another device. Refresh before saving." };
    if (JSON.stringify(data) !== JSON.stringify(current.data)) {
      if (importing) backup("import");
      write(data);
    }
    return { status: 200, ...read() };
  }

  function readBackup(name) {
    if (path.basename(name) !== name || !backups().some((item) => item.name === name)) return null;
    const data = JSON.parse(fs.readFileSync(path.join(directory, name), "utf8"));
    if (!isBackup(data)) throw new Error("Invalid server backup.");
    return data;
  }

  if (!fs.existsSync(file)) write(emptyShelf());
  read(); // Never overwrite an unreadable existing inventory during startup.
  return { read, save, backup, backups, readBackup };
}

function createApp(options = {}) {
  const username = options.username ?? process.env.AUTH_USERNAME ?? "admin";
  const password = options.password ?? process.env.AUTH_PASSWORD;
  if (!username.trim() || typeof password !== "string" || !password.trim()) throw new Error("Set AUTH_USERNAME and AUTH_PASSWORD in Compose or your shell before starting.");
  const store = createStore(options.dataFile ?? process.env.DATA_FILE ?? path.join(__dirname, "data", "data.json"));
  const app = express();
  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
  app.use(express.json({ limit: "5mb" }));
  const sessions = new SessionStore({ checkPeriod: 60 * 60 * 1000, max: 1000 });
  app.use(session({
    store: sessions,
    secret: options.sessionSecret ?? process.env.SESSION_SECRET ?? crypto.randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", secure: "auto", maxAge: 24 * 60 * 60 * 1000 }
  }));

  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.path.startsWith("/api/") && !["GET", "HEAD"].includes(req.method) && req.get("Origin")) {
      try {
        if (new URL(req.get("Origin")).host !== req.get("Host")) return res.status(403).json({ error: "Use the app's own address to save changes." });
      } catch { return res.sendStatus(403); }
    }
    next();
  });

  const requireAuth = (req, res, next) => {
    if (req.session.authenticated) return next();
    if (req.path.startsWith("/api/")) return res.status(401).json({ error: "Session expired. Sign in again." });
    res.redirect("/login.html");
  };
  const file = (name) => (_req, res) => res.sendFile(path.join(__dirname, name));

  app.get("/login.html", file("login.html"));
  app.get("/login.js", file("login.js"));
  app.get("/style.css", file("style.css"));
  app.get("/favicon.ico", file("favicon.ico"));
  app.get("/site.webmanifest", file("site.webmanifest"));
  app.use("/assets", express.static(path.join(__dirname, "assets")));

  app.post("/api/login", (req, res, next) => {
    const matches = (a, b) => crypto.timingSafeEqual(crypto.createHash("sha256").update(String(a ?? "")).digest(), crypto.createHash("sha256").update(b).digest());
    if (!matches(req.body?.username, username) || !matches(req.body?.password, password)) return res.status(401).json({ error: "Incorrect username or password." });
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.authenticated = true;
      req.session.save((saveError) => saveError ? next(saveError) : res.json({ ok: true }));
    });
  });
  app.post("/api/logout", requireAuth, (req, res, next) => {
    req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie("connect.sid");
      res.json({ ok: true });
    });
  });

  app.get("/api/data", requireAuth, (_req, res) => {
    const current = store.read();
    res.set("ETag", current.revision).json(current.data);
  });
  for (const route of ["/api/data", "/api/import"]) {
    app.post(route, requireAuth, (req, res) => {
      const result = store.save(req.body, req.get("If-Match"), route === "/api/import");
      if (result.error) return res.status(result.status).json({ error: result.error });
      res.set("ETag", result.revision).json(result.data);
    });
  }
  app.get("/api/backups", requireAuth, (_req, res) => res.json(store.backups()));
  app.post("/api/backups", requireAuth, (_req, res) => {
    store.backup("manual");
    res.json(store.backups());
  });
  app.get("/api/backups/:name", requireAuth, (req, res) => {
    const data = store.readBackup(req.params.name);
    if (!data) return res.sendStatus(404);
    res.attachment(req.params.name).json(data);
  });
  app.use("/api", requireAuth, (_req, res) => res.sendStatus(404));
  app.get(["/", "/index.html"], requireAuth, file("index.html"));
  for (const asset of ["app.js", "data-model.js", "spool-visuals.js", "filament-colors.js"]) app.get("/" + asset, requireAuth, file(asset));
  app.use((error, _req, res, _next) => {
    const status = error.status === 400 || error.status === 413 ? error.status : 500;
    if (status === 500) console.error("Storage request failed:", error.message);
    res.status(status).json({ error: status === 500 ? "Could not access server storage. No changes were confirmed." : "Choose a valid JSON inventory under 5 MB." });
  });

  const autoBackup = () => {
    try { store.backup("auto"); } catch (error) { console.error("Automatic backup failed:", error.message); }
  };
  autoBackup();
  const interval = options.backupIntervalMs ?? 6 * 60 * 60 * 1000;
  const timer = interval > 0 ? setInterval(autoBackup, interval) : null;
  timer?.unref();
  app.locals.store = store;
  app.locals.sessionStore = sessions;
  app.locals.close = () => {
    if (timer) clearInterval(timer);
    sessions.stopInterval();
  };
  return app;
}

if (require.main === module) {
  try {
    const app = createApp();
    const server = app.listen(process.env.PORT || 3000, "0.0.0.0", () => {
      console.log(`Spool Shelf listening on port ${server.address().port}`);
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { createApp, createStore };
