import { monthKey, todayStr } from "./analytics.js";

export const S = {
  key: null, uid: null, user: "",
  entries: [],            // transaksi saja (t: "i" | "e")
  goals: [],              // target menabung (t: "g")
  plan: null, planId: null, // pengaturan perencana (t: "p")
  month: monthKey(todayStr()),
  route: "ringkasan",
  fails: 0, lockedUntil: 0, idle: null, hiddenAt: 0,
  bd: "src",
  filter: { type: "all", q: "", src: "all" },
};

export const DEFAULT_PLAN = { t: "p", ia: 0, ip: "month", iw: 6, ea: 0, ep: "month", ew: 7, sv: 0 };

// Penghubung antar modul (hindari import melingkar)
export const hooks = { render() {}, go() {} };
