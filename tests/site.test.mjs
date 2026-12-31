import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { routes, render, md } from "../src/site.mjs";
import { validate, published, empty, videoUrl } from "../src/model.mjs";
import { references } from "../editor/publish.mjs";
const d = JSON.parse(fs.readFileSync("content/site.json"));
test("blank resume keeps contact details and supports hiding the banner", () => {
  const data = empty();
  data.profile.name = "测试用户";
  const home = render(data, "");
  assert.equal(home.title, "测试用户 | 个人简历");
  assert.match(home.html, /个人简历 · 考研复试与求职/);
  assert.match(home.html, /id="contact"/);
  assert.doesNotMatch(home.html, /id="about"|示例网站/);
  data.hideResumeBanner = true;
  assert.doesNotMatch(render(data, "").html, /考研复试与求职/);
});
test("contact details share the profile and omit empty phone numbers", () => {
  const data = empty();
  data.profile = { name: "测试用户", email: "test@example.org" };
  const contact = () =>
    render(data, "").html.split('id="contact"')[1].split("</section>")[0];
  assert.match(contact(), /测试用户/);
  assert.match(contact(), /mailto:test@example.org/);
  assert.doesNotMatch(contact(), /手机号|tel:/);
  data.profile.phone = "+86 138-0000-0000";
  assert.match(contact(), /href="tel:\+8613800000000"/);
  data.profile.name = "新姓名";
  assert.match(contact(), /新姓名/);
});
test("published snapshot and navigation", () => {
  validate(d);
  assert.deepEqual(published(d), d);
  const paths = routes(d);
  assert.equal(new Set(paths).size, paths.length);
  for (const path of paths) {
    const html = render(d, path).html;
    assert.ok(html.includes("data-pagefind-body"));
    for (const [, url] of html.matchAll(
      /href="\/((?:blog|projects)\/[^"#?]*)"/g,
    ))
      assert.ok(paths.includes(url.replace(/\/$/, "")), url);
  }
  for (const u of references(d)) assert.ok(fs.existsSync("public" + u));
});
test("unpublished media stay local", () => {
  const a = empty(),
    blog = a.sections.find((s) => s.key === "blog");
  blog.items.push({
    title: "hidden",
    draft: true,
    cover: "/uploads/secret.webp",
  });
  assert.equal(references(published(a)).size, 0);
  blog.items[0].draft = false;
  blog.hidden = true;
  assert.equal(references(published(a)).size, 0);
  blog.hidden = false;
  assert.throws(() => validate(a));
  blog.items[0].slug = "demo";
  blog.items.push({ ...blog.items[0] });
  assert.throws(() => validate(a));
});
test("Markdown, videos and math", () => {
  assert.match(md("$$x^2$$"), /katex/);
  assert.match(md("::video[https://youtu.be/12345678901]"), /youtube-nocookie/);
  assert.match(
    videoUrl("https://www.bilibili.com/video/BV1test/"),
    /player.bilibili/,
  );
  assert.equal(videoUrl("javascript:alert(1)"), "");
  assert.doesNotMatch(md("<script>bad()</script>"), /script/);
  assert.match(md("```js\nconst a=2\n```"), /hljs/);
});
