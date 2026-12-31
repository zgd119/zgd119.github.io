import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { published, validate } from "../src/model.mjs";
const run = promisify(execFile);
const win = process.platform === "win32";
const ghPath = win
  ? [
      path.join(process.env.ProgramFiles || "C:/Program Files", "GitHub CLI", "gh.exe"),
      path.resolve(".local/gh/bin/gh.exe"),
    ].find((file) => fs.existsSync(file)) || "gh"
  : "gh";
export async function cmd(bin, ...args) {
  try {
    return (
      await run(bin === "gh" ? ghPath : bin, args, {
        windowsHide: true,
        timeout: 180000,
        maxBuffer: 8e6,
        env: {
          ...process.env,
          GH_PROMPT_DISABLED: "1",
          GIT_TERMINAL_PROMPT: "0",
          ASTRO_TELEMETRY_DISABLED: "1",
        },
      })
    ).stdout.trim();
  } catch (e) {
    if (bin === "gh" && e.code === "ENOENT")
      throw Error("找不到 GitHub CLI（gh）。请安装后重启管理工具，再双击「连接GitHub.bat」登录。");
    if (bin === "gh" && e.code === 4)
      throw Error("GitHub CLI 尚未登录，请双击「连接GitHub.bat」完成授权后再发布。");
    throw Error((e.stderr || e.stdout || e.message).slice(-1600));
  }
}
const git = (...args) => cmd("git", ...args),
  gh = (...args) => cmd("gh", ...args);
export const references = (d) =>
  new Set(
    JSON.stringify(d).match(
      /\/uploads\/[a-zA-Z0-9_-]+\.(?:webp|gif|mp4|webm|pdf)/g,
    ) || [],
  );
export function size(dir) {
  return fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .reduce(
          (s, e) =>
            s +
            (e.isDirectory()
              ? size(dir + "/" + e.name)
              : fs.statSync(dir + "/" + e.name).size),
          0,
        )
    : 0;
}
export async function connect() {
  const { login, id } = JSON.parse(
    await gh("api", "user", "--jq", "{login,id}"),
  );
  const repo = login.toLowerCase() + ".github.io",
    full = login + "/" + repo,
    url = "https://github.com/" + full + ".git";
  const origin = await git("remote", "get-url", "origin").catch(() => "");
  if (origin && origin.toLowerCase() !== url.toLowerCase())
    throw Error("origin 与登录账号不匹配，已停止");
  let info;
  try {
    info = JSON.parse(await gh("api", "repos/" + full));
  } catch (e) {
    if (!e.message.includes("404")) throw e;
    await gh(
      "repo",
      "create",
      full,
      "--public",
      "--description",
      "个人学术主页与项目文档",
    );
    info = {};
  }
  if (info.private || (!origin && info.size > 0))
    throw Error("发现已有非空或私有仓库，请先核对并合并");
  await gh("auth", "setup-git", "--hostname", "github.com");
  if (!origin) await git("remote", "add", "origin", url);
  if (!(await git("config", "--local", "user.name").catch(() => "")))
    await git("config", "--local", "user.name", login);
  if (!(await git("config", "--local", "user.email").catch(() => "")))
    await git(
      "config",
      "--local",
      "user.email",
      id + "+" + login + "@users.noreply.github.com",
    );
  const heads = await git("ls-remote", "--heads", "origin");
  if (heads && !heads.includes("refs/heads/main"))
    throw Error("远端已有其他分支，请先核对");
  if (heads) {
    await git("fetch", "origin", "main");
    await git("merge-base", "--is-ancestor", "origin/main", "HEAD").catch(
      () => {
        throw Error("远端有新提交，请先合并。已保留本地修改。");
      },
    );
  }
  const api = "repos/" + full + "/pages";
  let pages;
  try {
    pages = JSON.parse(await gh("api", api));
  } catch (e) {
    if (!e.message.includes("404")) throw e;
  }
  if (pages && pages.build_type !== "workflow")
    throw Error("已有 Pages 部署配置，请先核对");
  if (!pages) await gh("api", api, "-X", "POST", "-f", "build_type=workflow");
  return { full, site: "https://" + repo + "/" };
}
export async function publish(data, log) {
  const d = published(data);
  validate(d);
  if ((await git("branch", "--show-current")) !== "main")
    throw Error("请切换到 main 分支");
  if (await git("diff", "--cached", "--name-only"))
    throw Error("暂存区已有手动修改，请先处理");
  log("检查登录、仓库与远端更新");
  const { full, site } = await connect();
  process.env.SITE_URL = site;
  fs.mkdirSync("public/uploads", { recursive: true });
  const refs = references(d);
  for (const ref of refs) {
    if (fs.existsSync(".local" + ref))
      fs.copyFileSync(".local" + ref, "public" + ref);
    if (!fs.existsSync("public" + ref)) throw Error("缺少资源 " + ref);
  }
  for (const file of fs.readdirSync("public/uploads")) {
    if (!refs.has("/uploads/" + file)) {
      if (!fs.existsSync(".local/uploads/" + file))
        fs.copyFileSync("public/uploads/" + file, ".local/uploads/" + file);
      fs.unlinkSync("public/uploads/" + file);
    }
  }
  fs.writeFileSync("content/site.json", JSON.stringify(d, null, 2) + "\n");
  log("生成静态页面并建立索引");
  await cmd(process.execPath, "node_modules/astro/astro.js", "build");
  await cmd(
    process.execPath,
    "node_modules/pagefind/lib/runner/bin.cjs",
    "--site",
    "dist",
  );
  if (size("dist") >= 1e9) throw Error("站点达到 1 GB，请减少媒体资源");
  log("提交并推送 main");
  await git(
    "add",
    "-u",
    "--",
    "content/site.json",
    "public",
    "src",
    "editor",
    "tests",
    "package.json",
    "package-lock.json",
    "astro.config.mjs",
    ".gitignore",
    ".github/workflows/pages.yml",
    "README.md",
    "*.bat",
  );
  for (const ref of refs) await git("add", "--", "public" + ref);
  if (await git("diff", "--cached", "--name-only"))
    await git(
      "commit",
      "-m",
      "更新个人主页 " + new Date().toISOString().slice(0, 10),
    );
  await git("push", "-u", "origin", "main");
  const sha = await git("rev-parse", "HEAD");
  log("已推送，等待 GitHub Actions · " + site);
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const runs = JSON.parse(
      await gh(
        "api",
        "repos/" + full + "/actions/workflows/pages.yml/runs?head_sha=" + sha,
      ),
    ).workflow_runs;
    if (runs[0]?.status === "completed") {
      if (runs[0].conclusion !== "success")
        throw Error("部署失败 " + runs[0].html_url);
      return "已上线 " + site;
    }
  }
  return "已推送，请查看部署进度 https://github.com/" + full + "/actions";
}
