import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef } from "react";
import {
  labels,
  keys,
  fields,
  empty,
  published,
  validate,
} from "../src/model.mjs";
async function api(path, data) {
  const res = await fetch(
    "/api/" + path,
    !data
      ? {}
      : data instanceof FormData
        ? { method: "POST", body: data }
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          },
  );
  const obj = await res.json();
  if (!res.ok) throw Error(obj.error);
  return obj;
}
let model,
  revision,
  queue = Promise.resolve(),
  timer,
  notify;
function save(backup = false) {
  clearTimeout(timer);
  const data = structuredClone(model);
  queue = queue
    .catch(() => {})
    .then(async () => {
      revision = (await api("save", { data, revision, backup })).revision;
      notify("已保存到本机");
    });
  queue.catch((e) => notify(e.message));
  return queue;
}
function Markdown({ text, change }) {
  const [html, set] = useState(""),
    ref = useRef();
  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () => api("md", { text }).then((r) => live && set(r.html)),
      160,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [text]);
  function insert(v) {
    const t = ref.current;
    change(text.slice(0, t.selectionStart) + v + text.slice(t.selectionEnd));
    requestAnimationFrame(() => {
      t.focus();
    });
  }
  function upload(f) {
    if (f) send(f, (url) => insert("\n" + markup(url) + "\n"));
  }
  return (
    <>
      <Upload onFile={upload} />
      <button
        onClick={() => {
          const v = prompt("B 站、YouTube 或视频直链");
          if (v) insert("\n::video[" + v + "]\n");
        }}
      >
        插入视频
      </button>
      <div className="split">
        <textarea
          ref={ref}
          value={text}
          placeholder="Markdown · 可粘贴截图或拖入图片"
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault();
              upload(e.clipboardData.files[0]);
            }
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            if (e.dataTransfer.files.length) {
              e.preventDefault();
              upload(e.dataTransfer.files[0]);
            }
          }}
          onChange={(e) => change(e.target.value)}
        />
        <div className="preview" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </>
  );
}
const markup = (u) =>
  u.endsWith(".pdf")
    ? "[附件](" + u + ")"
    : /\.(mp4|webm)$/.test(u)
      ? "::video[" + u + "]"
      : "![图片](" + u + ")";
async function send(file, done) {
  try {
    const data = new FormData();
    data.append("file", file);
    done((await api("upload", data)).url);
  } catch (e) {
    alert(e.message);
  }
}
function Upload({ onFile }) {
  return (
    <label className="upload">
      ＋ 上传文件
      <input
        type="file"
        hidden
        accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,application/pdf"
        onChange={(e) => {
          const f = e.target.files[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
    </label>
  );
}
function Form({ item, type, update, fieldKeys = keys(type) }) {
  return (
    <>
      {fieldKeys.map((key) => {
        const value = item[key] ?? "",
          change = (v) => {
            item[key] = v;
            update();
          };
        const bool = ["draft", "featured"].includes(key);
        return (
          <div className="field" key={key}>
            <b>{fields[key]}</b>
            {key === "phone" && (
              <small>　选填，发布后号码会公开显示在网站和仓库中。</small>
            )}
            {bool ? (
              <input
                aria-label={fields[key]}
                type="checkbox"
                checked={!!value}
                onChange={(e) => change(e.target.checked)}
              />
            ) : ["body", "examples", "start", "changes"].includes(key) ? (
              <Markdown text={value} change={change} />
            ) : (
              <>
                {["avatar", "cover", "video", "pdf", "logo"].includes(key) && (
                  <Upload onFile={(f) => send(f, change)} />
                )}
                <input
                  aria-label={fields[key]}
                  type={
                    key === "color"
                      ? "color"
                      : key === "level"
                        ? "number"
                        : key === "phone"
                          ? "tel"
                          : key === "email"
                            ? "email"
                            : "text"
                  }
                  value={value || (key === "color" ? "#195c9d" : "")}
                  onChange={(e) => change(e.target.value)}
                />
              </>
            )}
          </div>
        );
      })}
      {type === "projects" && (
        <>
          <h3>配套文档</h3>
          <List list={(item.docs ??= [])} type="docs" update={update} />
        </>
      )}
    </>
  );
}
function move(a, i, j) {
  if (j >= 0 && j < a.length) a.splice(j, 0, ...a.splice(i, 1));
}
function List({ list, type, update }) {
  const [selected, pick] = useState(0);
  function reorder(i, j) {
    move(list, i, j);
    pick(Math.max(0, Math.min(j, list.length - 1)));
    update();
  }
  if (keys(type).length === 1)
    return <Form item={(list[0] ??= {})} type={type} update={update} />;
  return (
    <>
      <button
        onClick={() => {
          list.unshift({
            title: "新条目",
            ...(type === "docs" ? {} : { draft: true }),
          });
          pick(0);
          update();
        }}
      >
        ＋ 新增{type === "docs" ? "章节" : labels[type]}
      </button>
      {list.map((x, i) => (
        <div
          key={i}
          className={selected === i ? "row selected" : "row"}
          draggable
          onDragStart={(e) => e.dataTransfer.setData("text/plain", "" + i)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            reorder(Number(e.dataTransfer.getData("text/plain")), i);
          }}
        >
          <button className="grow" onClick={() => pick(i)}>
            ⠿　{x.title || "未命名"} {x.draft ? "· 草稿" : ""}
          </button>
          <button onClick={() => reorder(i, i - 1)}>↑</button>
          <button onClick={() => reorder(i, i + 1)}>↓</button>
          <button
            onClick={() => {
              if (confirm("删除 " + x.title + "？")) {
                list.splice(i, 1);
                pick(0);
                update();
              }
            }}
          >
            删除
          </button>
        </div>
      ))}
      {list[selected] && (
        <div className="form">
          <Form
            key={selected}
            item={list[selected]}
            type={type}
            update={update}
          />
        </div>
      )}
    </>
  );
}
function Media() {
  const [files, set] = useState([]),
    [q, query] = useState("");
  function refresh() {
    api("media").then(set);
  }
  useEffect(refresh, []);
  return (
    <>
      <Upload onFile={(f) => send(f, refresh)} /> 共{" "}
      {(files.reduce((a, x) => a + x.bytes, 0) / 1048576).toFixed(2)} MB
      <input
        placeholder="查找文件或引用标题"
        onChange={(e) => query(e.target.value)}
      />
      {files
        .filter((f) => JSON.stringify(f).includes(q))
        .map(({ url, used, bytes }) => (
          <div key={url} className="form">
            {url.endsWith("pdf") ? (
              <a href={url}>PDF</a>
            ) : /mp4|webm/.test(url) ? (
              <video src={url} controls />
            ) : (
              <img width="130" src={url} />
            )}
            <p>
              {url} · {Math.ceil(bytes / 1024)} KB
            </p>
            引用于 {used.join(" / ") || "无"}
            <button onClick={() => navigator.clipboard.writeText(url)}>
              复制路径
            </button>
            <button onClick={() => navigator.clipboard.writeText(markup(url))}>
              复制 Markdown
            </button>
            <button
              disabled={!!used.length}
              onClick={() =>
                confirm("移除该资源？") &&
                api("remove", { url })
                  .then(refresh)
                  .catch((e) => alert(e.message))
              }
            >
              删除
            </button>
          </div>
        ))}
    </>
  );
}
const menu = {
  home: "仪表盘",
  profile: "个人信息",
  ...labels,
  media: "媒体库",
  settings: "网站设置",
  logs: "发布记录",
};
function App() {
  const [tab, go] = useState("home"),
    [info, setInfo] = useState({}),
    [status, setStatus] = useState({}),
    [msg, setMsg] = useState("已读取"),
    [, refresh] = useState(0);
  notify = setMsg;
  const d = model,
    section = d.sections.find((s) => s.key === tab);
  function update() {
    refresh((n) => n + 1);
    setMsg("保存中…");
    clearTimeout(timer);
    timer = setTimeout(() => save(), 400);
  }
  useEffect(() => {
    const t = setInterval(
      () =>
        api("status")
          .then(setStatus)
          .catch(() => setMsg("本地服务已断开")),
      2000,
    );
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    api("info").then(setInfo);
  }, [tab, status.busy]);
  async function release() {
    try {
      await save();
      const clean = published(model);
      validate(clean);
      if (
        !confirm(
          "即将公开个人资料、以下内容及引用文件，并提交网站源码。请检查隐私和示例标识。\\n".replace(
            "\\n",
            "\n",
          ) +
            clean.sections
              .flatMap((s) =>
                s.items.map((i) => labels[s.key] + " · " + (i.title || "正文")),
              )
              .join("\n") +
            "\n" +
            (info.changes || ""),
        )
      )
        return;
      setStatus(await api("publish", { revision }));
    } catch (e) {
      alert(e.message);
    }
  }
  return (
    <>
      <aside>
        <h2>主页编辑室</h2>
        {Object.entries(menu).map(([k, l]) => (
          <button
            key={k}
            className={tab === k ? "current" : ""}
            onClick={() => go(k)}
          >
            {l}
          </button>
        ))}
      </aside>
      <main>
        <header>
          <strong>{menu[tab]}</strong>
          <span>{msg}</span>
          <button onClick={() => save()}>立即保存</button>
          <button
            onClick={() => {
              const w = window.open();
              save()
                .then(() => (w.location = "/preview/"))
                .catch(() => w.close());
            }}
          >
            预览 ↗
          </button>
          <button className="primary" disabled={status.busy} onClick={release}>
            一键发布
          </button>
        </header>
        <div className="status">{status.message}</div>
        {tab === "home" && (
          <>
            <h1>{d.profile.name || "我的主页"}</h1>
            <p>
              {d.sample
                ? "示例模式 · 可在网站设置中清空示例后重新填写。"
                : "在左侧选择要编辑的栏目。"}
            </p>
            <div className="tiles">
              {d.sections.map((s) => (
                <button key={s.key} onClick={() => go(s.key)}>
                  {labels[s.key]}
                  <h2>{s.items.length}</h2>
                  {s.hidden
                    ? "已隐藏"
                    : s.items.filter((i) => i.draft).length + " 草稿"}
                </button>
              ))}
            </div>
            <h3>GitHub 同步</h3>
            {info.remote}
            <p>最近构建大小 {((info.usage || 0) / 1e6).toFixed(2)} / 1000 MB</p>
            <pre>{info.log}</pre>
          </>
        )}
        {tab === "profile" && (
          <Form item={d.profile} type="profile" update={update} />
        )}
        {tab === "contact" && (
          <>
            <p>以下信息与「个人信息」同步。姓名也会显示在首页和导航栏。</p>
            <Form
              item={d.profile}
              type="profile"
              update={update}
              fieldKeys={[
                "name",
                "phone",
                "email",
                "github",
                "scholar",
                "social",
              ]}
            />
            <h3>联系说明</h3>
          </>
        )}
        {section && (
          <List key={tab} type={tab} list={section.items} update={update} />
        )}
        {tab === "media" && <Media />}
        {tab === "logs" && (
          <pre>
            {[info.remote, info.history, info.changes, info.log].join("\n\n")}
          </pre>
        )}
        {tab === "settings" && (
          <>
            <h3>首页顺序与可见性</h3>
            {d.sections.map((s, i) => (
              <div className="row" key={s.key}>
                <input
                  type="checkbox"
                  checked={!s.hidden}
                  onChange={() => {
                    s.hidden = !s.hidden;
                    update();
                  }}
                />
                <span className="grow">{labels[s.key]}</span>
                {[-1, 1].map((j) => (
                  <button
                    key={j}
                    onClick={() => {
                      move(d.sections, i, i + j);
                      update();
                    }}
                  >
                    {j < 0 ? "↑" : "↓"}
                  </button>
                ))}
              </div>
            ))}
            <p>
              <input
                type="checkbox"
                checked={!!d.sample}
                onChange={() => {
                  d.sample = !d.sample;
                  update();
                }}
              />
              显示示例横幅
            </p>
            {d.sample && (
              <button
                onClick={async () => {
                  if (
                    confirm(
                      "清空全部个人资料和栏目（包括已修改内容）？将先备份，媒体保留。",
                    )
                  ) {
                    await save();
                    model = empty();
                    await save(true);
                    go("home");
                  }
                }}
              >
                清空示例并开始填写
              </button>
            )}
          </>
        )}
      </main>
    </>
  );
}
api("data").then((r) => {
  model = r.data;
  revision = r.revision;
  createRoot(document.querySelector("#root")).render(<App />);
});
