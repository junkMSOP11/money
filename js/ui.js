import { ICONS } from "./icons.js";
const NS = "http://www.w3.org/2000/svg";

export const $ = (id) => document.getElementById(id);

export function icon(name) {
  const s = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", class: "ic", "aria-hidden": "true" })) s.setAttribute(k, v);
  s.innerHTML = ICONS[name] || ""; // string statis dari icons.js
  return s;
}
export function hydrateIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((n) => { if (!n.firstChild) n.append(icon(n.dataset.icon)); });
}

// Pembuat elemen yang aman: semua teks lewat textContent / createTextNode.
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) {
    if (c === null || c === undefined || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return e;
}

export const toast = (msg) => {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2400);
};

export const clean = (s, max) => String(s).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

export function emptyState(title, text, action) {
  return h("div", { class: "empty" }, h("div", { class: "empty-ic" }, icon("sparkle")), h("b", { text: title }), h("p", { class: "muted", text: text }), action || null);
}

export function openDialog(d) { if (!d.open) d.showModal(); }
export function initDialogs() {
  document.querySelectorAll("dialog").forEach((d) => {
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
    d.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => d.close()));
  });
}

export function setText(id, v) { $(id).textContent = v; }
export const signed = (n, f) => (n > 0 ? "+" : n < 0 ? "−" : "") + f(Math.abs(n));
