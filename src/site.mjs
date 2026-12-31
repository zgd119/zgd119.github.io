import { marked } from "marked";
import { createHash } from "node:crypto";
import sanitize from "sanitize-html";
import katex from "katex";
import hljs from "highlight.js";
import { labels, videoUrl } from "./model.mjs";
export const esc = (s = "") =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const safe = (s) =>
  /^(https?:\/\/|\/(?![\/\\])|mailto:|#)/i.test(s || "") ? esc(s) : "";
const link = (url, t) =>
  safe(url) ? `<a href="${safe(url)}">${esc(t)} ↗</a>` : "";
const img = (src, cls = "") =>
  safe(src)
    ? `<img class="${cls}" loading="lazy" src="${safe(src)}" alt="配图">`
    : "";
function player(url) {
  const src = esc(videoUrl(url));
  return !src
    ? ""
    : /^https:\/\/(www.youtube-nocookie.com|player.bilibili.com)\//.test(src)
      ? `<iframe allowfullscreen loading="lazy" title="视频" src="${src}"></iframe>`
      : `<video controls preload="metadata" src="${src}"></video>`;
}
export function md(input = "", toc = false) {
  const parts = [],
    heads = [];
  const source = input
    .replace(
      /^\s*::video\[(.+?)\]\s*$/gm,
      (_, v) => "ZZMEDIA" + (parts.push(player(v)) - 1) + "ZZ",
    )
    .replace(
      /\$\$([\s\S]*?)\$\$|\$([^$\n]+)\$/g,
      (_, a, b) =>
        "ZZMEDIA" +
        (parts.push(
          katex.renderToString(a || b, {
            throwOnError: false,
            displayMode: !!a,
          }),
        ) -
          1) +
        "ZZ",
    );
  const html = sanitize(marked.parse(source), {
    allowedTags: [...sanitize.defaults.allowedTags, "img"],
    allowedAttributes: {
      ...sanitize.defaults.allowedAttributes,
      code: ["class"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
  })
    .replace(/<h([1-3])>(.*?)<\/h\1>/g, (_, n, t) => {
      heads.push(t.replace(/<[^>]+>/g, ""));
      return `<h${n} id="part-${heads.length}">${t}</h${n}>`;
    })
    .replace(/<pre><code([^>]*)>([\s\S]*?)<\/code><\/pre>/g, (_, attr, c) => {
      const lang = attr.match(/language-([\w-]+)/)?.[1];
      const raw = c
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&quot;", '"')
        .replaceAll("&#39;", "'")
        .replaceAll("&amp;", "&");
      return `<pre><button class="copy">复制</button><code>${lang && hljs.getLanguage(lang) ? hljs.highlight(raw, { language: lang }).value : c}</code></pre>`;
    })
    .replace(/ZZMEDIA(\d+)ZZ/g, (_, i) => parts[i] || "");
  return (
    (toc && heads.length
      ? '<nav class="toc">目录 ' +
        heads.map((t, i) => `<a href="#part-${i + 1}">${t}</a>`).join("") +
        "</nav>"
      : "") +
    '<div class="prose">' +
    html +
    "</div>"
  );
}
function withSlugs(list, prefix) {
  const used = new Set(list.map((i) => i.slug).filter(Boolean));
  return list.map((i) => {
    if (i.slug?.trim()) return i;
    const base = prefix + "-" + createHash("sha256").update(i.title || "").digest("hex").slice(0, 10);
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = base + "-" + n;
    used.add(slug);
    return { ...i, slug };
  });
}
function items(d, k) {
  const list = d.sections.find((s) => s.key === k)?.items || [];
  if (k !== "projects") return list;
  return withSlugs(list, "project").map((i) => ({
    ...i,
    docs: withSlugs(i.docs || [], "doc"),
  }));
}
const pages = (i) =>
  [
    ["", "概览", i.body],
    ["quick-start", "快速开始", i.start],
    ...(i.docs || []).map((x) => [
      "documentation/" + x.slug,
      x.title,
      x.body,
      x.level,
    ]),
    ["examples", "使用案例", i.examples],
    ["changelog", "更新日志", i.changes],
  ].filter((x) => !x[0] || x[2]);
export function routes(d) {
  return [
    "",
    "blog",
    "projects",
    ...items(d, "blog").map((i) => "blog/" + i.slug),
    ...items(d, "projects").flatMap((i) =>
      pages(i).map(([id]) => "projects/" + i.slug + (id ? "/" + id : "")),
    ),
  ];
}
const tags = (i, k) =>
  (i.tags?.trim() || (k === "projects" && i.body?.match(/^\s*(?:\*\*)?技术栈(?:\*\*)?\s*[:：]\s*([^\n]+)/m)?.[1]) || "")
    .split(/[,，、]/)
    .map((x) => x.trim())
    .filter(Boolean);
function projectSummary(i) {
  if (i.summary?.trim()) return esc(i.summary);
  const text = (i.body || "").trim()
    .replace(/^(?:\*\*)?项目描述(?:\*\*)?\s*[:：]\s*/, "")
    .split(/\n\s*\n|^\s*(?:\*\*)?技术栈(?:\*\*)?\s*[:：]/m)[0];
  const plain = sanitize(marked.parse(text), { allowedTags: [] })
    .replace(/\s+/g, " ").trim();
  const chars = Array.from(plain);
  if (chars.length <= 110) return plain;
  const excerpt = chars.slice(0, 110).join("");
  const end = excerpt.lastIndexOf("。");
  return end >= 45 ? excerpt.slice(0, end + 1) : excerpt.trimEnd() + "…";
}
function card(i, k) {
  const tech = tags(i, k);
  const href = `/${k}/${esc(i.slug)}/`;
  if (k === "projects") {
    const summary = projectSummary(i);
    const links = [link(i.repo, "源码"), link(i.demo, "在线演示"), link(i.url, "相关链接"), link(i.download, "下载")].filter(Boolean);
    const detail = i.body?.trim() || i.video || i.cover || i.logo || pages(i).length > 1;
    const heading = detail ? `<a href="${href}">${esc(i.title)} ↗</a>` : esc(i.title);
    return `<div class="card project-card" data-tags="${esc(tech.join("|"))}">
      ${img(i.cover)}${i.date ? `<small>${esc(i.date)}</small>` : ""}
      <h3>${heading}</h3>${summary ? `<p>${summary}</p>` : ""}
      ${tech.length ? `<ul>${tech.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
      ${links.length ? `<nav>${links.join("")}</nav>` : ""}
    </div>`;
  }
  return `<a class="card" data-tags="${esc(tech.join("|"))}" href="${href}">${img(i.cover)}<div><small>${esc(i.date)}　${esc(tech.join(" · "))}</small><h3>${esc(i.title)} ↗</h3><p>${esc(i.summary)}</p></div></a>`;
}
export function render(d, path) {
  const p = d.profile,
    [k, id, ...rest] = path.split("/"),
    list = items(d, k),
    entry = id && list.find((x) => x.slug === id);
  const blogUrl = p.blogUrl?.trim() || "";
  const blogLink = /^https?:\/\//i.test(blogUrl) ? link(blogUrl, "个人博客") : "";
  const social = `${link(p.github, "GitHub")}${blogLink}${link(p.scholar, "Scholar")}${link(p.social, "社交主页")}${link(p.pdf, "下载简历 PDF")}`;
  const email = p.email?.trim()
    ? link("mailto:" + p.email.trim(), p.email.trim())
    : "";
  const contacts = `<div class="links">${email}${social}</div>`;
  const name = esc(p.name || "个人主页");
  const phone = p.phone?.trim() || "";
  const dial = phone.replace(/[\s()（）-]/g, "");
  const details = [
    ["姓名", esc(p.name?.trim())],
    [
      "手机号",
      /^\+?\d+$/.test(dial)
        ? `<a href="tel:${dial}">${esc(phone)}</a>`
        : esc(phone),
    ],
    ["邮箱", email],
    ["微信号", esc(p.wechat?.trim())],
    ["QQ 号", esc(p.qq?.trim())],
  ]
    .filter(([, v]) => v)
    .map(([label, v]) => `<div><dt>${label}</dt><dd>${v}</dd></div>`)
    .join("");
  const contactBlock = `<dl class="contact-info">${details}</dl><div class="links">${social}</div>`;
  let title = entry?.title || labels[k] || "个人简历",
    main = "";
  if (!k) {
    const intro =
      d.sections[0]?.key === "about" ? items(d, "about")[0]?.body : "";
    const photo = safe(p.avatar);
    main = `<div class="folio"><div class="intro${photo ? " with-photo" : ""}">
    <div class="identity"><div class="identity-heading"><div class="byline">${[p.role, p.org].filter(Boolean).map(esc).join("　/　")}</div>
    <h1>${name}</h1><div class="topics">${esc(p.topics)}</div></div>
    <div class="identity-body">${intro ? md(intro) : ""}
    ${contacts}</div></div>
    ${photo ? `<img class="portrait" src="${photo}" alt="${name}的证件照">` : '<div class="landscape" aria-hidden="true"></div>'}
    </div>${d.sections
      .filter((s) => s.items.length && (s.key !== "about" || (!intro && s.items[0]?.body?.trim())))
      .map(({ key }, index) => {
        const a = items(d, key);
        const cards = ["blog", "projects"].includes(key);
        const body = cards
          ? `<div class="cards">${
              a
                .filter((i) => i.featured)
                .slice(0, 4)
                .map((i) => card(i, key))
                .join("") ||
              a
                .slice(0, key === "projects" ? 4 : 2)
                .map((i) => card(i, key))
                .join("")
            }</div>`
          : a
              .map((i) =>
                i.title
                  ? `<div class="line"><time>${esc(i.date)}</time><div><b>${link(i.url, i.title) || esc(i.title)}</b><p>${esc(i.summary)}</p>${img(i.cover)}</div></div>`
                  : md(i.body),
              )
              .join("");
        return `<section id="${key}"><h2><small>${String(index + 1).padStart(2, "0")} / ${key.toUpperCase()}</small>${labels[key]}${cards ? `<a href="/${key}/">查看全部 →</a>` : ""}</h2>${body}${key === "contact" ? contactBlock : ""}</section>`;
      })
      .join("")}</div>`;
  } else if (!entry) {
    main = `<h1>${labels[k]}</h1><nav class="filters">${["全部", ...new Set(list.flatMap(i => tags(i, k)))].map((t) => `<button>${esc(t)}</button>`).join("")}</nav><div class="cards">${list.map((i) => card(i, k)).join("")}</div>`;
  } else {
    const i = entry,
      hero = `<small>${esc(i.date)}　${esc(i.tags)}</small><h1>${img(i.logo, "logo")}${esc(title)}</h1><p>${esc(i.summary)}</p><div class="links">${link(i.repo, "源码")}${link(i.demo, "在线演示")}${link(i.download, "下载")}${link(i.url, "相关资源")}</div>`;
    if (k === "blog") {
      const others = list
        .filter((x) => x !== i)
        .sort(
          (a, b) =>
            Number(tags(b).some((t) => tags(i).includes(t))) -
            Number(tags(a).some((t) => tags(i).includes(t))),
        );
      main = `<article>${hero}约 ${Math.ceil((i.body || " ").length / 400)} 分钟阅读${img(i.cover)}${player(i.video)}${md(i.body, true)}<hr>相关阅读<div class="cards">${others
        .slice(0, 2)
        .map((x) => card(x, k))
        .join("")}</div></article>`;
    } else {
      const all = pages(i),
        n = all.findIndex((a) => a[0] === rest.join("/")),
        cur = all[n];
      const tab = (a, l = "") =>
        a
          ? `<a class="${a === cur ? "active" : ""}" style="padding-left:${Math.min(4, Number(a[3]) || 1)}em" href="/projects/${esc(id)}/${a[0] ? esc(a[0]) + "/" : ""}">${l}${esc(a[1])}</a>`
          : "";
      title += " · " + cur[1];
      main = `<div style="--blue:${/^#[0-9a-f]{6}$/i.test(i.color) ? i.color : "var(--ink)"}">${hero}<div class="home"><aside class="docs">${all.map((a, j) => (a[0].startsWith("documentation/") && !all[j - 1][0].startsWith("documentation/") ? "<small>配套文档</small>" : "") + tab(a)).join("")}</aside><div>${n ? "<h2>" + esc(cur[1]) + "</h2>" : img(i.cover) + player(i.video)}${md(cur[2], true)}<hr><nav>${tab(all[n - 1], "← ")}${tab(all[n + 1], "下一篇 · ")}</nav></div></div></div>`;
    }
  }
  const nav = ["education", "projects", "blog", "awards", "contact"]
    .filter((x) => items(d, x).length)
    .map(
      (x) =>
        `<a href="/${["projects", "blog"].includes(x) ? x + "/" : "#" + x}">${labels[x]}</a>`,
    )
    .join("");
  return {
    title: p.name ? (k ? title + " | " + p.name : p.name + " | 个人简历") : title,
    html: `<header><nav><a class="brand" href="/"><i aria-hidden="true"></i>${name}</a><div id="navigation">${nav}</div><button id="find">搜索</button><button id="theme" aria-label="切换主题">◐</button><button id="menu" aria-expanded="false" aria-controls="navigation">菜单</button></nav></header><dialog><button onclick="this.parentNode.close()">关闭 ×</button><div id="search"></div></dialog><main data-pagefind-body>${main}</main><footer>© ${name}　<a href="/rss.xml">RSS</a>　<a href="#">回到顶部 ↑</a></footer>`,
  };
}
