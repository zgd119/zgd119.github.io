const root = document.documentElement,
  dialog = document.querySelector("dialog");
const menu = document.querySelector("#menu"),
  navigation = document.querySelector("#navigation");
if (menu) {
  menu.onclick = () =>
    menu.setAttribute(
      "aria-expanded",
      String(navigation.classList.toggle("open")),
    );
  navigation.onclick = () => {
    navigation.classList.remove("open");
    menu.setAttribute("aria-expanded", "false");
  };
}
root.classList.toggle("dark", localStorage.theme === "dark");
document.querySelector("#theme").onclick = () =>
  (localStorage.theme = root.classList.toggle("dark") ? "dark" : "light");
document.querySelector("#find").onclick = () => {
  dialog.querySelector("img")?.remove();
  document.querySelector("#search").hidden = false;
  dialog.showModal();
  if (!window.PagefindUI)
    document.querySelector("#search").textContent =
      "全文搜索在构建后的站点可用";
  else if (!window.indexUI)
    window.indexUI = new PagefindUI({
      element: "#search",
      showSubResults: true,
    });
};
document.querySelectorAll("img:not(a img)").forEach(
  (i) =>
    (i.onclick = () => {
      dialog.querySelector("img")?.remove();
      document.querySelector("#search").hidden = true;
      dialog.append(i.cloneNode());
      dialog.showModal();
    }),
);
document.querySelectorAll(".copy").forEach(
  (b) =>
    (b.onclick = async () => {
      await navigator.clipboard.writeText(b.nextElementSibling.textContent);
      b.textContent = "已复制";
    }),
);
document.querySelectorAll(".filters button").forEach(
  (b, j) =>
    (b.onclick = () => {
      document
        .querySelectorAll(".filters button")
        .forEach((x) => x.classList.toggle("active", x === b));
      document
        .querySelectorAll(".card")
        .forEach(
          (c) =>
            (c.hidden =
              j !== 0 && !c.dataset.tags.split("|").includes(b.textContent)),
        );
    }),
);
document.querySelector(".filters button")?.click();
