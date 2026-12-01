// Python (Pyodide) berjalan lokal di browser; file-nya di-host sendiri di /vendor (tanpa CDN).
let booting = null;
function boot() {
  if (!booting) {
    booting = (async () => {
      const { loadPyodide } = await import("../vendor/pyodide/pyodide.mjs");
      const py = await loadPyodide({ indexURL: new URL("../vendor/pyodide/", import.meta.url).href });
      py.runPython(await (await fetch(new URL("../py/analisa.py", import.meta.url), { cache: "no-store" })).text());
      return py;
    })();
    booting.catch(() => { booting = null; });
  }
  return booting;
}
export async function runPython(entries, month, today) {
  const py = await boot();
  const fn = py.globals.get("analyze");
  try { return JSON.parse(fn(JSON.stringify(entries.filter((e) => e.t === "i" || e.t === "e").map(({ t, a, c, d }) => ({ t, a, c, d }))), month, today)); }
  finally { fn.destroy(); }
}
