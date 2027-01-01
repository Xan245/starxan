const WebSocket = require("ws");
const { randomUUID } = require("crypto");
const path = require("path");
const { execFile } = require("child_process");
const arg = n => process.argv[process.argv.indexOf("-" + n) + 1];
const ws = new WebSocket("ws://127.0.0.1:" + arg("port"));
const send = o => ws.send(JSON.stringify(o));
const MIN = 60000, CYCLE = 185 * MIN, HOLD = 600;
const TIMERS = { blue: ["Blue key", 15, "#1565c0", "#fff"], board: ["Compboard", 30, "#f2c200", "#000"], red: ["Red key", 30, "#c81e1e", "#fff"], purple: ["Purple key", 30, "#6a1fb0", "#fff"] };
const keys = new Map();           // visible and previously seen keys
let store = null, last = null, undo = null;

let queue = Promise.resolve();
const run1 = (cmd, args, env) => new Promise(res => execFile(cmd, args, { windowsHide: true, timeout: 20000, env: { ...process.env, ...env } }, e => { if (e) console.error(e.message); res(); }));
// speaks the phrase if there is one, otherwise plays the beeps; one at a time
function play(name, phrase) {
  const words = String(phrase || "").trim();
  const file = path.join(__dirname, "..", "sounds", name + ".wav");
  queue = queue.then(() => {
    if (process.platform === "darwin") return words ? run1("say", ["--", words]) : run1("afplay", [file]);
    if (process.platform === "win32") return run1("powershell", ["-NoProfile", "-Command", words
      ? "Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).Speak($env:SD_PHRASE)"
      : `(New-Object Media.SoundPlayer '${file.replace(/'/g, "''")}').PlaySync()`], { SD_PHRASE: words });
  });
}
const save = () => send({ event: "setGlobalSettings", context: arg("pluginUUID"), payload: store });

// t = 0 is the moment all five lights turn green (hangar opens)
const STEPS = [0, 12, 24, 36, 48, 60, 65, 89, 113, 137, 161].map(m => m * MIN);
// the live cycle can run slightly longer than 185 minutes, so positions are scaled
const real = () => store.len || CYCLE;
const position = now => store.sync ? ((((now - store.sync) % real()) + real()) % real()) * CYCLE / real() : store.frozen ?? 65 * MIN;
const stageOf = t => STEPS.filter(b => b <= t).length - 1;
function setStage(i, now) {
  const t = STEPS[(i + STEPS.length) % STEPS.length];
  if (store.sync) store.sync = now - t * real() / CYCLE; else store.frozen = t;
}
function hangar(now) {
  if (!store || !store.sync) return null;
  const t = position(now);
  let lights, phase, left;
  if (t < 60 * MIN) {
    const on = 5 - Math.floor(t / (12 * MIN));
    lights = [0, 1, 2, 3, 4].map(i => i < on ? "green" : "off"); phase = "OPEN"; left = 60 * MIN - t;
  } else if (t < 65 * MIN) {
    lights = Array(5).fill("off"); phase = "RESET"; left = CYCLE - t;
  } else {
    const green = Math.floor((t - 65 * MIN) / (24 * MIN));
    lights = [0, 1, 2, 3, 4].map(i => i < green ? "green" : "red"); phase = "CLOSED"; left = CYCLE - t;
  }
  return { lights, phase, left, running: !!store.sync, open: phase === "OPEN" };
}
const clock = ms => {
  const s = Math.ceil(ms / 1000), two = n => String(n).padStart(2, "0"), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return (h ? h + ":" + two(m) : m) + ":" + two(s % 60);
};
const esc = s => s.replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const text = (s, y, size, fg) => `<text x="72" y="${y}" font-family="Arial" font-size="${size}" font-weight="bold" fill="${fg}" text-anchor="middle">${esc(s)}</text>`;

const VAULT = 21 * MIN;
function vault(run, now) {
  const pos = (now - run.vault) % VAULT, open = pos < MIN;
  return { open, left: open ? MIN - pos : VAULT - pos, state: open ? "open" : pos >= VAULT - MIN ? "warn" : "closed" };
}
const vaultLast = new Map();
// timers belong to an id kept in the button's settings, so they move with the button
const timed = k => !!TIMERS[k.type] || k.type === "vault";
function adopt(context) {
  const k = keys.get(context);
  if (!store || !timed(k) || !store.timers[context]) return;
  store.timers[k.settings.id] = store.timers[context]; // saved by an earlier version, under the position
  delete store.timers[context];
  save();
}
function identify(context) {
  const k = keys.get(context);
  if (!timed(k)) return;
  // a copy made beside the original gets its own timer
  const copy = [...keys].some(([c, o]) => c !== context && o.settings.id === k.settings.id);
  if (!k.settings.id || copy) {
    k.settings.id = randomUUID();
    send({ event: "setSettings", context, payload: k.settings });
  }
  adopt(context);
}
// per-alert ticks; keys saved by earlier versions only have a single "blink" flag
const wants = (s, name) => s.blk ? s.blk[name] === true : s.blink === true;
const nameOf = (k, fallback) => {
  if (k.showTitle) return "";
  const t = String(k.title || k.settings.title || fallback).replace(/\s+/g, " ");
  return t.length > 12 ? t.slice(0, 11) + "…" : t;
};
function titled(context, k, payload) {
  k.title = (payload.title || "").trim();
  k.showTitle = !!k.title && !!payload.titleParameters?.showTitle;
  // once the Title box is used it replaces the name saved by earlier versions
  if (k.title && k.settings.title !== undefined) { delete k.settings.title; send({ event: "setSettings", context, payload: k.settings }); }
  draw(context);
}
function draw(context) {
  const k = keys.get(context), now = Date.now(), h = hangar(now);
  let bg = "#000", body = "", blink = false;
  if (k.type === "vault") {
    const run = store && store.timers[k.settings.id], v = run && vault(run, now);
        bg = !v ? "#000" : v.open ? "#17853f" : "#c81e1e";
    body = text(nameOf(k, "Vault"), 34, 22, "#fff") + text(v ? clock(v.left) : "21:00", 86, 44, "#fff")
      + text(!v ? "Press on open" : v.open ? "OPEN" : "opens in", run && run.muted ? 110 : 124, v ? 20 : 17, "#fff")
      + text(run && run.muted ? "MUTED" : "", 138, 22, "#ffd54a");
    blink = !!v && (v.open ? wants(k.settings, "close") : v.state === "warn" && wants(k.settings, "open"));
  } else  if (k.type === "status") {
    const two = n => String(n).padStart(2, "0"), at = store && store.how ? new Date(store.at) : null;
    const note = syncState === "Failed" ? "Sync failed" : syncState || (at ? store.how + " " + two(at.getHours()) + ":" + two(at.getMinutes()) : "");
    const muted = !!(store && store.muted);
    if (h) {
      blink = h.left <= 5 * MIN && wants(k.settings, h.open ? "close" : "open");
      bg = h.open ? "#17853f" : "#8e1b1b";
      body = text(h.open ? "OPEN" : "CLOSED", 30, 26, "#fff") + text(clock(h.left), 72, h.left >= 3600000 ? 34 : 42, "#fff")
        + text(note, 102, 18, "#fff") + text(muted ? "MUTED" : "", 132, 22, "#ffd54a");
    } else body = text("Hold to sync", 50, 19, "#fff") + text("or tap a light", 80, 18, "#fff") + text(note, 108, 17, "#cde") + text(muted ? "MUTED" : "", 134, 20, "#ffd54a");
  } else if (k.type === "compact") {
    // black background so the red and green lights stay readable
    blink = !!h && h.left <= 5 * MIN && wants(k.settings, h.open ? "close" : "open");
    const dots = [0, 1, 2, 3, 4].map(i => `<circle cx="${18 + i * 27}" cy="62" r="12" fill="${{ green: "#22d35c", red: "#e02424", off: "#333" }[h ? h.lights[i] : "off"]}"/>`).join("");
    body = text(h ? (h.open ? "OPEN" : "CLOSED") : "Hangar", 32, 24, h ? (h.open ? "#35e06a" : "#ff6b6b") : "#fff") + dots
      + text(h ? clock(h.left) : syncState || "Hold to sync", 110, h ? 32 : 18, "#fff")
      + text(store && store.muted ? "MUTED" : "", 136, 18, "#ffd54a");
  } else if (k.type.startsWith("light")) {
    const n = Number(k.type.slice(5)), c = h ? h.lights[n - 1] : "off";
    body = `<circle cx="72" cy="62" r="46" fill="${{ green: "#22d35c", red: "#e02424", off: "#222" }[c]}" stroke="#555" stroke-width="4"/>` + text(String(n), 134, 22, "#aaa");
  } else {
    const [name, mins, colour, fg] = TIMERS[k.type], run = store && store.timers[k.settings.id];
    const left = !run ? mins * MIN : Math.max(0, run.end - now);
    bg = colour;
    blink = !!run && left > 0 && left <= MIN && wants(k.settings, "done");
    body = text(nameOf(k, name), 34, 22, fg) + text(clock(left), 86, 44, fg) + text(!run ? "Ready" : left ? "Running" : "DONE", 124, 22, fg);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" fill="${bg}"/>${body}${blink && now % 1000 >= 500 ? `<rect width="144" height="144" fill="#000" opacity="0.65"/>` : ""}</svg>`;
  const image = "data:image/svg+xml;charset=utf8," + encodeURIComponent(svg);
  if (image !== k.image) { k.image = image; send({ event: "setImage", context, payload: { image } }); }
}
const drawAll = () => { for (const c of keys.keys()) draw(c); };

function tick() {
  if (!store) return;
  const now = Date.now(), h = hangar(now);
  // no catch-up alerts after sleep, restart, Start or a manual step
  const say = store.say || {};
  if (h && !store.muted && last && now - last.now < 5000 && last.sync === store.sync) {
    const alert = (name, id) => { if ((store.snd || {})[id] !== false) play(name, say[id]); };
    if (h.open !== last.h.open) alert("done", h.open ? "open" : "close");
    else if (h.lights.join() !== last.h.lights.join()) alert("half", "light");
    else if (h.phase !== "RESET" && last.h.left > 5 * MIN && h.left <= 5 * MIN) alert("low", h.open ? "warnClose" : "warnOpen");
  }
  last = h ? { now, h, sync: store.sync } : null;
  let changed = false;
  for (const run of Object.values(store.timers)) {
    if (!run.beeped && now >= run.end) {
      run.beeped = changed = true;
      if (now - run.end < 5000 && (run.snd || {}).done !== false) play("done", run.say);
    }
  }
  for (const [context, run] of Object.entries(store.timers)) {
    if (!run.vault) continue;
    if ([...keys.values()].some(k => k.settings.id === context)) run.seen = now;
    // a button not seen for 6 hours may have been deleted, so it goes quiet
    const quiet = run.muted || now - (run.seen || run.vault) > 360 * MIN;
    const v = vault(run, now), was = vaultLast.get(context), words = run.say || {};
    if (!quiet && was && was.sync === run.vault && now - was.now < 5000 && was.state !== v.state) {
      const id = v.state === "closed" ? "close" : v.state;
      if ((run.snd || {})[id] !== false) play({ open: "done", warn: "low", close: "half" }[id], words[id]);
    }
    vaultLast.set(context, { state: v.state, now, sync: run.vault });
  }
  if (changed) save();
  drawAll();
}
setInterval(tick, 100);

// minutes into the cycle at the moment light n changes
const turnedGreen = n => (65 + 24 * n) % 185 * MIN;
const goneOut = n => (6 - n) * 12 * MIN;
function setFromLight(n, t, when) {
  Object.assign(store, { sync: when - t * real() / CYCLE, how: "Started", at: when });
  syncState = "";
}
function hold(context) {
  const k = keys.get(context);
  k.hold = null;
  if (k.type === "status" || k.type === "compact") return void siteSync();
  if (k.type.startsWith("light")) setFromLight(Number(k.type.slice(5)), goneOut(Number(k.type.slice(5))), k.downAt);
  else if (TIMERS[k.type] || k.type === "vault") delete store.timers[k.settings.id];
  else return;
  save(); drawAll();
}

let syncState = "";
function parseSite(src) {
  const get = name => { const m = src.match(new RegExp("\\b" + name + "\\s*=\\s*(\\d+)")); return m ? Number(m[1]) : NaN; };
  const at = src.match(/\bINITIAL_OPEN_TIME\s*=\s*new Date\(\s*['"`]([^'"`]+)['"`]\s*\)/);
  const len = (get("DESIGN_ONLINE_MIN") + get("DESIGN_OFFLINE_MIN")) * MIN + (get("CYCLE_DRIFT_MS") || 0);
  const t0 = at ? Date.parse(at[1]) : NaN;
  if (!Number.isFinite(t0) || !(Math.abs(len - CYCLE) < CYCLE * 0.05)) throw new Error("site format not recognised");
  return { t0, len };
}
async function siteSync() {
  if (syncState === "Syncing") return;
  syncState = "Syncing"; drawAll();
  try {
    const res = await fetch("https://exec.xyxyll.com/app.js", { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const { t0, len } = parseSite(await res.text());
    Object.assign(store, { sync: t0, len, how: "Synced", at: Date.now() });
    syncState = ""; save();
  } catch (e) { console.error(e.message); syncState = "Failed"; }
  drawAll();
}

// copy phrases into the shared store so alerts work when the key is on another page
function remember(context) {
  const k = keys.get(context);
  if (!store || !k) return;
  const { say, snd } = k.settings;
  if (say === undefined && snd === undefined) return;
  const target = k.type === "status" || k.type === "compact" ? store : store.timers[k.settings.id];
  if (!target) return;
  target.say = say; target.snd = snd;
  save();
}

ws.on("open", () => {
  send({ event: arg("registerEvent"), uuid: arg("pluginUUID") });
  send({ event: "getGlobalSettings", context: arg("pluginUUID") });
});
ws.on("message", raw => {
  const { event, context, action, payload } = JSON.parse(raw);
  if (event === "didReceiveGlobalSettings") {
    store = { sync: null, timers: {}, ...payload.settings };
    // timers paused by an earlier version go back to Ready
    for (const [c, r] of Object.entries(store.timers)) if (r.paused) delete store.timers[c];
    for (const c of keys.keys()) { adopt(c); remember(c); }
    return drawAll();
  }
  if (event === "willAppear") {
    keys.set(context, { type: action.split(".").pop(), settings: payload.settings || {} });
    identify(context);
    remember(context);
    return draw(context);
  }
  const k = keys.get(context);
  if (!k) return;
  if (event === "titleParametersDidChange") titled(context, k, payload);
  else if (event === "didReceiveSettings") {
    const id = k.settings.id;
    k.settings = payload.settings || {};
    if (id && !k.settings.id) { k.settings.id = id; send({ event: "setSettings", context, payload: k.settings }); }
    remember(context); draw(context);
  }
  else if (event === "sendToPlugin") play("done", payload.test);
  else if (event === "willDisappear") { clearTimeout(k.hold); keys.delete(context); if (store) save(); }
  else if (event === "keyDown" && store) { k.downAt = Date.now(); k.hold = setTimeout(() => hold(context), HOLD); }
  else if (event === "keyUp" && k.hold) {
    clearTimeout(k.hold); k.hold = null;
    const run = store.timers[k.settings.id];
    const now = Date.now();
    if (k.type === "status" || k.type === "compact") { store.muted = !store.muted; }
    else if (k.type.startsWith("light")) setFromLight(Number(k.type.slice(5)), turnedGreen(Number(k.type.slice(5))), k.downAt);
    else if (k.type === "vault") {
      if (run) { run.muted = !run.muted; save(); drawAll(); return; }
      store.timers[k.settings.id] = { vault: k.downAt, say: k.settings.say, snd: k.settings.snd };
    } else if (TIMERS[k.type]) {
      const say = k.settings.say;
      if (run && now < run.end) {
        // a compboard found already counting: each press drops to the next whole minute, never below 1:00
        const next = Math.floor((run.end - now - 1) / MIN) * MIN;
        if (k.type !== "board" || next < MIN) return;
        run.end = now + next; save(); drawAll(); return;
      }
      store.timers[k.settings.id] = { end: now + TIMERS[k.type][1] * MIN, beeped: false, say, snd: k.settings.snd };
    } else return;
    save(); drawAll();
  }
});
ws.on("close", () => process.exit(0));
