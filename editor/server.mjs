import express from "express";
import multer from "multer";
import sharp from "sharp";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { build } from "esbuild";
import { render, md } from "../src/site.mjs";
import { publish, cmd, size } from "./publish.mjs";
import { execFile } from "node:child_process";
import { published, validate } from "../src/model.mjs";
const app = express(),
  port = Number(process.env.PORT || 3000),
  host = "127.0.0.1:" + port;
fs.mkdirSync(".local/uploads", { recursive: true });
fs.mkdirSync(".local/backups", { recursive: true });
const file = ".local/work.json",
  read = () =>
    JSON.parse(
      fs.readFileSync(fs.existsSync(file) ? file : "content/site.json", "utf8"),
    );
let state = read(),
  revision = randomUUID(),
  busy = false,
  message = "本地编辑",
  lastBackup = 0;
const bundle = (
  await build({
    entryPoints: ["editor/app.jsx"],
    bundle: true,
    write: false,
    jsx: "automatic",
    minify: true,
  })
).outputFiles[0].text;
app.use((req, res, next) => {
  if (
    req.headers.host !== host ||
    req.headers["sec-fetch-site"] === "cross-site" ||
    (req.method !== "GET" && req.headers.origin !== "http://" + host)
  )
    return res.sendStatus(403);
  res
    .set("X-Content-Type-Options", "nosniff")
    .set("Cache-Control", "no-store")
    .set("X-Frame-Options", "SAMEORIGIN");
  next();
});
app.use(express.json({ limit: "10mb" }));
app.get("/", (_, r) =>
  r
    .type("html")
    .send(
      '<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>主页编辑室</title><link rel="stylesheet" href="/editor.css"><link rel="stylesheet" href="/math/katex.min.css"><link rel="stylesheet" href="/highlight/github-dark.css"><div id="root"></div><script src="/app.js"></script></html>',
    ),
);
app.get("/app.js", (_, r) => r.type("js").send(bundle));
app.get("/editor.css", (_, r) =>
  r.sendFile("editor/app.css", { root: process.cwd() }),
);
app.use("/math", express.static("node_modules/katex/dist"));
app.use("/highlight", express.static("node_modules/highlight.js/styles"));
app.use("/uploads", express.static(".local/uploads"));
app.use(express.static("public"));
app.get("/api/data", (_, r) => r.json({ data: state, revision }));
app.get("/api/status", (_, r) => r.json({ busy, message }));
app.get("/api/info", async (_, r) =>
  r.json({
    remote: await cmd("git", "remote", "get-url", "origin").catch(
      () => "尚未关联 GitHub",
    ),
    history: await cmd("git", "log", "-8", "--oneline").catch(() => ""),
    changes: await cmd("git", "status", "--short"),
    usage: size("dist"),
    log: fs.existsSync(".local/log")
      ? fs.readFileSync(".local/log", "utf8").slice(-1600)
      : "",
  }),
);
app.post("/api/save", (q, r) => {
  if (q.body.revision !== revision)
    throw Error("其他窗口已更新，请先另存当前编辑并刷新");
  if (Date.now() - lastBackup > 300000 || q.body.backup) {
    lastBackup = Date.now();
    fs.writeFileSync(
      ".local/backups/" + lastBackup + ".json",
      JSON.stringify(state),
    );
  }
  fs.writeFileSync(file + ".tmp", JSON.stringify(q.body.data, null, 2));
  fs.renameSync(file + ".tmp", file);
  state = q.body.data;
  revision = randomUUID();
  r.json({ revision });
});
app.post("/api/md", (q, r) => r.json({ html: md(q.body.text) }));
app.get(/^\/preview\/.*/, (q, r) => {
  const path = q.path.slice(9).replace(/\/$/, "");
  const { html } = render(state, path);
  r.type("html").send(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/math/katex.min.css"><link rel="stylesheet" href="/highlight/github-dark.css">' +
      html
        .replaceAll('href="/#', 'href="/preview/#')
        .replaceAll('href="/"', 'href="/preview/"')
        .replace(/href="\/(projects|blog)\//g, 'href="/preview/$1/') +
      '<script src="/site.js"></script>',
  );
});
const media = () =>
  [
    ...new Set(
      [".local/uploads", "public/uploads"].flatMap((dir) =>
        fs.existsSync(dir) ? fs.readdirSync(dir) : [],
      ),
    ),
  ].map((n) => {
    const url = "/uploads/" + n,
      used = [];
    if (JSON.stringify(state.profile).includes(url)) used.push("个人信息");
    for (const s of state.sections)
      for (const i of s.items)
        if (JSON.stringify(i).includes(url)) used.push(i.title || s.key);
    return {
      url,
      used,
      bytes: fs.statSync(
        (fs.existsSync(".local" + url) ? ".local" : "public") + url,
      ).size,
    };
  });
app.get("/api/media", (_, r) => r.json(media()));
app.post("/api/remove", (q, r) => {
  const x = media().find((m) => m.url === q.body.url);
  if (!x || x.used.length || fs.existsSync("public" + x.url) || busy)
    throw Error("资源仍被引用、已公开或正在发布，请解除引用并发布后再试");
  fs.renameSync(".local" + x.url, ".local/backups/" + x.url.split("/").pop());
  r.json({});
});
app.post(
  "/api/upload",
  multer({ limits: { fileSize: 50 * 1024 ** 2, files: 1 } }).single("file"),
  async (q, r) => {
    let { buffer: b } = q.file,
      ext = "";
    if (b.toString("ascii", 4, 8) === "ftyp") ext = "mp4";
    else if (b.toString("hex", 0, 4) === "1a45dfa3") ext = "webm";
    else if (b.toString("ascii", 0, 5) === "%PDF-") ext = "pdf";
    else {
      const image = sharp(b, { limitInputPixels: 50000000 });
      const info = await image.metadata();
      if (!["gif", "jpeg", "png", "webp"].includes(info.format))
        throw Error("图片格式不支持");
      if (info.format === "gif") ext = "gif";
      else {
        b = await image
          .rotate()
          .resize({
            width: 1920,
            height: 1920,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 86 })
          .toBuffer();
        ext = "webp";
      }
    }
    const url = "/uploads/" + randomUUID() + "." + ext;
    fs.writeFileSync(".local" + url, b);
    r.json({ url });
  },
);
function log(text) {
  message = text;
  fs.appendFileSync(
    ".local/log",
    new Date().toLocaleString() + " " + text + "\n",
  );
}
app.post("/api/publish", (q, r) => {
  if (busy || revision !== q.body.revision)
    throw Error("状态已变更，请重新检查");
  const clean = published(state);
  validate(clean);
  busy = true;
  publish(state, log)
    .then(log)
    .catch((e) => log("发布中止 · " + e.message))
    .finally(() => (busy = false));
  r.json({ message, busy });
});
app.use((e, q, r, next) => r.status(400).json({ error: e.message }));
const open = () => {
  if (process.argv.includes("--open"))
    execFile("explorer.exe", ["http://" + host]);
};
app
  .listen(port, "127.0.0.1", () => {
    console.log("http://" + host);
    open();
  })
  .on("error", (e) => {
    if (e.code === "EADDRINUSE") open();
    else throw e;
  });
