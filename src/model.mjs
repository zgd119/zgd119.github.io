export const labels = {
  about: "关于我",
  news: "最新动态",
  education: "教育经历",
  projects: "项目",
  blog: "博客",
  awards: "荣誉奖项",
  skills: "技能专长",
  contact: "联系方式",
};
export const fields = {
  name: "姓名",
  role: "职位",
  org: "学校或单位",
  topics: "研究方向",
  avatar: "证件照",
  pdf: "PDF 简历",
  phone: "手机号",
  wechat: "微信号",
  qq: "QQ 号",
  email: "邮箱",
  github: "GitHub",
  blogUrl: "博客地址",
  scholar: "Google Scholar",
  social: "其他社交链接",
  title: "标题",
  date: "日期或时段",
  summary: "简介",
  tags: "标签（逗号分隔）",
  slug: "网址标识（小写英文、数字、连字符）",
  cover: "封面",
  video: "视频",
  url: "相关链接",
  repo: "源码",
  demo: "在线演示",
  download: "下载链接",
  color: "主题色",
  logo: "Logo",
  body: "正文",
  start: "快速开始",
  examples: "使用案例",
  changes: "更新日志",
  level: "目录层级",
  featured: "首页精选",
  draft: "仅草稿",
};
export const profile =
  "name phone email wechat qq role org topics avatar pdf github blogUrl scholar social".split(" ");
export function keys(k) {
  if (k === "profile") return profile;
  if (k === "docs") return ["title", "slug", "level", "body"];
  if (["about", "contact"].includes(k)) return ["body"];
  const common = ["title", "date", "summary", "cover", "url"];
  return (
    k === "projects" || k === "blog"
      ? [
          ...common,
          "slug",
          "tags",
          "video",
          "body",
          ...(k === "projects"
            ? [
                "logo",
                "color",
                "repo",
                "demo",
                "download",
                "start",
                "examples",
                "changes",
              ]
            : []),
          "featured",
        ]
      : common
  ).concat("draft");
}
export const empty = () => ({
  profile: {},
  sections: Object.keys(labels).map((key) => ({
    key,
    items: keys(key).length === 1 ? [{}] : [],
  })),
});
export function published(data) {
  const d = structuredClone(data);
  for (const s of d.sections)
    s.items = s.hidden ? [] : s.items.filter((i) => !i.draft);
  return d;
}
export function validate(d) {
  if (
    !d.profile ||
    d.sections.length !== Object.keys(labels).length ||
    new Set(d.sections.map((s) => s.key)).size !== d.sections.length
  )
    throw Error("栏目结构不完整");
  function check(items, k) {
    const used = new Set();
    for (const i of items) {
      if (keys(k).includes("title") && !i.title?.trim())
        throw Error("请补充标题 " + (labels[k] || "配套文档"));
      if (k === "blog" || (keys(k).includes("slug") && i.slug?.trim())) {
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(i.slug || "") || used.has(i.slug))
          throw Error("网址标识重复或格式有误 " + i.title);
        used.add(i.slug);
      }
      if (i.docs) check(i.docs, "docs");
      if (i.video && !videoUrl(i.video)) throw Error("视频地址无效 " + i.title);
    }
  }
  for (const s of d.sections) {
    if (!Object.hasOwn(labels, s.key)) throw Error("未知栏目");
    check(s.items, s.key);
  }
}
export function videoUrl(v) {
  if (/^\/uploads\/[\w.-]+\.(mp4|webm)$/.test(v)) return v;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:") return "";
    const host = u.hostname.replace(/^www\./, "");
    if (["youtube.com", "youtu.be"].includes(host)) {
      const id = u.searchParams.get("v") || u.pathname.split("/").pop();
      return /^[\w-]{11}$/.test(id)
        ? "https://www.youtube-nocookie.com/embed/" + id
        : "";
    }
    if (host === "bilibili.com") {
      const id = u.pathname.match(/BV\w+/)?.[0];
      return id
        ? "https://player.bilibili.com/player.html?autoplay=0&bvid=" + id
        : "";
    }
    return u.href;
  } catch {
    return "";
  }
}
