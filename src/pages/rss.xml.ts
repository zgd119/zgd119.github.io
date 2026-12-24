import data from "../../content/site.json";
import { esc } from "../site.mjs";
export function GET({ site }: { site: URL }) {
  const posts = data.sections.find((s) => s.key === "blog")!.items as any[];
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${esc(data.profile.name)}</title><link>${site}</link><description>个人博客</description>${posts.map((i) => `<item><title>${esc(i.title)}</title><link>${site}blog/${i.slug}/</link><description>${esc(i.summary)}</description></item>`).join("")}</channel></rss>`,
    { headers: { "Content-Type": "application/xml" } },
  );
}
