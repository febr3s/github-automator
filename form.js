// form.js
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import multer from "multer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.urlencoded({ extended: true }));

const upload = multer({ storage: multer.memoryStorage() });

app.get("/", (_req, res) => {
  res.send(`<!doctype html>
<html><head><meta charset="utf-8"><title>Site Setup</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 640px; margin: 3rem auto; padding: 0 1rem; }
  label { display: block; margin-top: 1rem; font-weight: 600; }
  input { width: 100%; padding: .5rem; margin-top: .25rem; box-sizing: border-box; }
  button { margin-top: 1.5rem; padding: .6rem 1.2rem; font-size: 1rem; cursor: pointer; }
  button:disabled { opacity: .5; cursor: not-allowed; }
  hr { margin: 2rem 0; border: 0; border-top: 1px solid #ddd; }
  #auth-panel { display: none; border: 1px solid #ddd; padding: 1rem; margin-top: 1rem; background: #f9f9f9; }
  #auth-panel h3 { margin-top: 0; }
  #auth-code { font-size: 1.5em; background: #fff; padding: .3rem .6rem; border: 1px solid #ccc; letter-spacing: .1em; }
  #log { background: #111; color: #eee; padding: 1rem; margin-top: 1rem; max-height: 420px; overflow: auto; font-size: .85em; white-space: pre-wrap; }
</style></head>
<body>
  <h1>Configure your site</h1>
  <form id="config-form">
    <label>Site title
      <input name="title" required maxlength="120" placeholder="My Site">
    </label>
    <label>Tagline
      <input name="tagline" maxlength="200" placeholder="Optional">
    </label>
    <label>Description
      <input name="description" maxlength="300" placeholder="Optional">
    </label>
    <label>Books CSV
      <input type="file" name="csv" accept=".csv,text/csv">
    </label>
    <button type="button" id="run-btn">Save &amp; run automation</button>
  </form>

  <hr>

  <div id="auth-panel">
    <h3>Authorize on GitHub</h3>
    <p>Open <a id="auth-url" target="_blank" rel="noopener">this link</a> and enter the code:</p>
    <p><code id="auth-code"></code></p>
    <p style="font-size:.9em; color:#666; margin-bottom:0;">Waiting for authorization…</p>
  </div>

  <pre id="log"></pre>
  <div id="site-ready" style="display:none; border:1px solid #4caf50; background:#e8f5e9; padding:1rem; margin-top:1rem; border-radius:4px;">
    <h3 style="margin-top:0; color:#2e7d32;">🌐 Your site</h3>
    <p style="margin-bottom:.5rem;">It should be available shortly at:<br>
      <a id="site-url" href="#" target="_blank" rel="noopener" style="font-size:1.1em; word-break:break-all;"></a>
    </p>
    <p style="margin-bottom:0; font-size:.85em; color:#555;">
      GitHub Pages typically takes 1–3 minutes to deploy after the workflow runs.
      If you see a 404, wait a bit and refresh.
    </p>
  </div>
  <script>
    const btn       = document.getElementById("run-btn");
    const logEl     = document.getElementById("log");
    const authPanel = document.getElementById("auth-panel");
    const authUrl   = document.getElementById("auth-url");
    const authCode  = document.getElementById("auth-code");
    const siteReady = document.getElementById("site-ready");
    const siteUrlEl = document.getElementById("site-url");
    const appendLog = (s) => {
      logEl.textContent += s + "\\n";
      logEl.scrollTop = logEl.scrollHeight;
    };

    const handleEvent = (ev) => {
      switch (ev.type) {
        case "log":            appendLog(ev.message); break;
        case "stderr":         appendLog("[stderr] " + ev.message); break;
        case "auth_required":
          authUrl.href = ev.url;
          authUrl.textContent = ev.url;
          authCode.textContent = ev.code;
          authPanel.style.display = "block";
          break;
        case "done":
          appendLog("\\n✅ Run finished (exit code " + ev.exitCode + ").");
          authPanel.style.display = "none";
          btn.disabled = false;
          break;
        case "error":
          appendLog("❌ " + ev.message);
          btn.disabled = false;
          break;
        case "site_url":
          siteUrlEl.href = ev.url;
          siteUrlEl.textContent = ev.url;
          siteReady.style.display = "block";
          break;
      }
    };

    btn.onclick = async () => {
  btn.disabled = true;
  logEl.textContent = "";
  authPanel.style.display = "none";
  siteReady.style.display = "none";

  // 1. Save the form (including the CSV file) via multipart
  const fd = new FormData();
  for (const el of document.querySelectorAll("#config-form input")) {
    if (el.type === "file") {
      if (el.files && el.files[0]) fd.append(el.name, el.files[0]);
    } else if (el.value) {
      fd.append(el.name, el.value);
    }
  }
  const saveRes = await fetch("/save", { method: "POST", body: fd });
  if (!saveRes.ok) {
    appendLog("❌ Save failed: " + (await saveRes.text()));
    btn.disabled = false;
    return;
  }
  appendLog("✅ Site config saved.");

  // 2. Run automation (unchanged)
  const res = await fetch("/api/run", { method: "POST" });
  // ... rest unchanged ...
      if (!res.ok) {
        appendLog("❌ " + (await res.text()));
        btn.disabled = false;
        return;
      }

      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\\n\\n");
        buffer = chunks.pop();
        for (const chunk of chunks) {
          if (!chunk.startsWith("data: ")) continue;
          try { handleEvent(JSON.parse(chunk.slice(6))); }
          catch { /* ignore malformed frames */ }
        }
      }
    };
  </script>
</body></html>`);
});

app.post("/save", upload.single("csv"), async (req, res) => {
  const { title, tagline, description } = req.body;

  if (!title || !title.trim()) {
    return res.status(400).send("Title is required.");
  }

  // Size check BEFORE writing anything
  if (req.file && req.file.size > 1_000_000) {
    return res.status(413).send(
      "CSV is larger than 1 MB. GitHub's Contents API rejects files that big — see notes."
    );
  }

  const config = {
    title: title.trim(),
    ...(tagline && { tagline: tagline.trim() }),
    ...(description && { description: description.trim() }),
  };

  await fs.writeFile("site-config.json", JSON.stringify(config, null, 2), "utf8");

  if (req.file) {
    await fs.writeFile("uploaded-books.csv", req.file.buffer);
    console.log(`📄 CSV saved locally (${req.file.size} bytes, original: ${req.file.originalname})`);
  }

  res.json({ ok: true });
});

let running = false;

app.post("/api/run", (req, res) => {
  const origin = req.headers.origin;
  if (origin && !/^http:\/\/(localhost|127\.0\.0\.1):/.test(origin)) {
    return res.status(403).send("Forbidden origin");
  }

  if (running) {
    return res.status(409).json({ error: "A run is already in progress." });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  running = true;
  const send = (event) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  const child = spawn("node", ["automate.js"], { cwd: __dirname });
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");

  let buffer = "";
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (line.startsWith("::DEVICE_CODE::")) {
        const payload = JSON.parse(line.slice("::DEVICE_CODE::".length));
        send({ type: "auth_required", ...payload });
      } else if (line.startsWith("::SITE_URL::")) {                  // ← ADD
        const payload = JSON.parse(line.slice("::SITE_URL::".length));
        send({ type: "site_url", ...payload });                      // ← ADD
      } else {
        send({ type: "log", message: line });
      }
    }
  });

  child.stderr.on("data", (chunk) => {
    send({ type: "stderr", message: chunk });
  });

  child.on("close", (code) => {
    running = false;
    send({ type: "done", exitCode: code });
    res.end();
  });

  child.on("error", (err) => {
    running = false;
    send({ type: "error", message: err.message });
    res.end();
  });
});

const server = app.listen(0, "127.0.0.1", () => {
  const { port } = server.address();
  console.log(`\nForm is ready at: http://localhost:${port}\nOpen it in your browser.`);
});