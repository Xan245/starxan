const WebSocket = require("ws");
const path = require("path");
const { execFile } = require("child_process");
const arg = n => process.argv[process.argv.indexOf("-" + n) + 1];
const ws = new WebSocket("ws://127.0.0.1:" + arg("port"));
const send = o => ws.send(JSON.stringify(o));
const MIN = 60000, CAVE = 120 * MIN, HOLD = 600;
const PHRASES = { hour: "One hour left. Check for rock respawns.", twenty: "Twenty minutes. Wrap up mining.", five: "Five minutes. Clear the cave now.", one: "Cave closure imminent" };
const keys = new Map();
let store = null, lastCave = null;

const fresh = () => ({ paf: [0, 1, 2].map(() => ({ v: 0 })), bat: [0, 1, 2].map(() => ({ v: 0 })), olp: { v: 0 } });
const save = () => send({ event: "setGlobalSettings", context: arg("pluginUUID"), payload: store });
let queue = Promise.resolve();
const run = (cmd, args, env) => new Promise(res => execFile(cmd, args, { windowsHide: true, timeout: 20000, env: { ...process.env, ...env } }, e => { if (e) console.error(e.message); res(); }));
function play(name, phrase) {
  const words = String(phrase || "").trim();
  const file = path.join(__dirname, "..", "sounds", name + ".wav");
  queue = queue.then(() => {
    if (process.platform === "darwin") return words ? run("say", ["--", words]) : run("afplay", [file]);
    if (process.platform === "win32") return run("powershell", ["-NoProfile", "-Command", words
      ? "Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).Speak($env:SD_PHRASE)"
      : `(New-Object Media.SoundPlayer '${file.replace(/'/g, "''")}').PlaySync()`], { SD_PHRASE: words });
  });
}
const clockTime = at => at ? new Date(at).toTimeString().slice(0, 5) : "";
const count = ms => { const s = Math.ceil(ms / 1000), two = n => String(n).padStart(2, "0"), h = Math.floor(s / 3600); return (h ? h + ":" + two(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ":" + two(s % 60); };
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const text = (s, y, size, fg) => `<text x="72" y="${y}" font-family="Arial" font-size="${size}" font-weight="bold" fill="${fg}" text-anchor="middle">${esc(s)}</text>`;
const inserted = () => store.bat.filter(b => b.v === 3).length;

const NUM = ["I", "II", "III"];
// how long a compact key shows "Aligned" before it becomes the battery key
const justAligned = (p, b, now) => p.v === 4 && b.v < 2 && now - p.at < 5000;
const PAF = [["Unscouted", "#333"], ["Not aligned", "#a32020"], ["In progress", "#c26a00"], ["In progress", "#c26a00"], ["Aligned", "#17853f"]];
const BAT = [["Unscouted", "#333"], ["Garage", "#f2c200"], ["Collected", "#1565c0"], ["Inserted", "#17853f"], ["Awaiting respawn", "#6b6f76"]];

function view(k, now) {
  const i = k.n, p = store.paf[i], b = store.bat[i];
  if (k.type === "paf" || (k.type === "cpaf" && (p.v < 4 || justAligned(p, b, now)))) {
    const blades = p.v === 2 || p.v === 3 ? p.v - 1 + "/3" : "";
    return { name: "PAF-" + NUM[i], lines: [PAF[p.v][0]], extra: blades, bg: PAF[p.v][1], at: Math.max(p.at || 0, k.type === "cpaf" ? b.at || 0 : 0) };
  }
  if (k.type === "bat" || k.type === "cpaf") {
    const state = k.type === "cpaf" && !b.v ? 1 : b.v; // an aligned compact key starts at Garage
    return { name: "Battery " + NUM[i], lines: BAT[state][0].split(" "), bg: BAT[state][1], fg: state === 1 ? "#000" : "#fff", at: Math.max(b.at || 0, k.type === "cpaf" ? p.at || 0 : 0) };
  }
  if (k.type === "olp") {
    const o = store.olp, n = inserted(), at = Math.max(o.at || 0, ...store.bat.map(x => x.at || 0));
    if (n === 3) return { name: "OLP", lines: o.card ? ["Card", "printed"] : ["Primed"], bg: o.card ? "#17853f" : "#6a1fb0", at };
    if (n || o.v === 2) return { name: "OLP", lines: ["Ready", n + "/3"], bg: "#1565c0", at };
    return { name: "OLP", lines: ["Unscouted"], bg: "#333" };
  }
  return { name: "Reset run", lines: ["Hold"], bg: "#222" };
}

function draw(context) {
  const k = keys.get(context), now = Date.now();
  if (!store) return;
  let bg, body, blink = false;
  if (k.type === "fire") {
    const f = store.fire, left = f ? Math.max(0, f + CAVE - now) : CAVE, blk = { five: true, ...store.blk };
    const name = k.showTitle ? "" : k.title || "Cave";
    bg = !f ? "#222" : left > 60 * MIN ? "#17853f" : left > 20 * MIN ? "#f2c200" : "#c81e1e";
    const fg = bg === "#f2c200" ? "#000" : "#fff";
    body = text(name, 30, 22, fg) + text(count(left), 80, left >= 3600000 ? 34 : 42, fg)
      + text(!f ? "Press on open" : left ? "Open" : "CLOSED", 110, f ? 22 : 18, fg) + text(f ? "Opened " + clockTime(f) : "", 134, 17, fg);
    const since = t => t * MIN - left; // ms since a warning point
    blink = !!f && left > 0 && ((left <= 5 * MIN && blk.five) || (blk.hour && since(60) >= 0 && since(60) < 30000) || (blk.twenty && since(20) >= 0 && since(20) < 30000));
  } else {
    const v = view(k, now), fg = v.fg || "#fff";
    const name = k.showTitle ? "" : k.title || v.name;
    const two = v.lines.length > 1;
    bg = v.bg;
    body = text(name.length > 12 ? name.slice(0, 11) + "…" : name, 28, 20, fg)
      + v.lines.map((l, j) => text(l, (two ? 60 : 72) + j * 26, l.length > 9 ? 21 : 25, fg)).join("")
      + text(v.extra || "", 106, 30, fg) + text(clockTime(v.at), 136, 20, fg);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" fill="${bg}"/>${body}${blink && now % 1000 >= 500 ? '<rect width="144" height="144" fill="#000" opacity="0.65"/>' : ""}</svg>`;
  const image = "data:image/svg+xml;charset=utf8," + encodeURIComponent(svg);
  if (image !== k.image) { k.image = image; send({ event: "setImage", context, payload: { image } }); }
}
const drawAll = () => { for (const c of keys.keys()) draw(c); };

function alert(id, name) {
  if ((store.snd || {})[id] === false) return;
  play(name, (store.say || {})[id] ?? PHRASES[id]);
}
function tick() {
  if (!store) return;
  const now = Date.now();
  if (store.fire) {
    const left = store.fire + CAVE - now;
    // only alert when a point is crossed while running, never as a catch-up
    if (lastCave && lastCave.fire === store.fire && now - lastCave.now < 5000) {
      const crossed = m => lastCave.left > m * MIN && left <= m * MIN;
      if (crossed(1)) alert("one", "done");
      else if (crossed(5)) alert("five", "done");
      else if (crossed(20)) alert("twenty", "low");
      else if (crossed(60)) alert("hour", "half");
    }
    lastCave = { fire: store.fire, left, now };
  }
  drawAll();
}
setInterval(tick, 100);

const setPaf = (i, v, now) => {
  store.paf[i] = { v, at: v ? now : 0 };
  if (v === 4 && store.bat[i].v === 4) store.bat[i] = { v: 0 }; // aligning again starts a new battery
};
const setBat = (i, v, now) => { store.bat[i] = { v, at: v ? now : 0 }; if (inserted() < 3) store.olp.card = false; };
function act(k, held, now) {
  const i = k.n, p = store.paf[i], b = store.bat[i], o = store.olp;
  if (k.type === "paf" || (k.type === "cpaf" && p.v < 4)) {
    if (!held) { if (p.v < 4) setPaf(i, p.v + 1, now); }
    else setPaf(i, p.v === 0 || p.v === 4 ? 4 - p.v : p.v - 1, now);
  } else if (k.type === "cpaf") {
    if (!held) { if (b.v !== 3 && !justAligned(p, b, now)) setBat(i, b.v === 4 ? 1 : b.v < 2 ? 2 : 3, now); }
    else if (b.v === 2 || b.v === 3) setBat(i, b.v - 1, now);
    else setPaf(i, 0, now);
  } else if (k.type === "bat") {
    if (held) { if (b.v) setBat(i, b.v - 1, now); }
    else if (b.v !== 3) setBat(i, b.v === 4 ? 1 : b.v + 1, now);
  } else if (k.type === "olp") {
    const primed = inserted() === 3;
    if (!held) {
      if (primed) { if (!o.card) { o.card = true; o.at = now; } }
      else if (o.v !== 2) { o.v = 2; o.at = now; }
    } else if (o.card) { o.card = false; o.at = now; }
    else { o.v = 0; o.at = 0; }
  } else if (k.type === "fire") {
    if (held) delete store.fire;
    else if (!store.fire) {
      store.fire = now;
      store.bat = store.bat.map(() => ({ v: 4, at: now }));
      store.olp = { v: 0 };
    }
  } else if (k.type === "reset" && held) Object.assign(store, fresh()); // the cave timer is left alone
}

// phrases and ticks are copied to shared storage so alerts work from any page
function remember(k) {
  if (!store) return;
  const s = k.settings;
  if (k.type === "fire" && (s.snd || s.say || s.blk)) Object.assign(store, { snd: s.snd, say: s.say, blk: s.blk });
  else return;
  save();
}
ws.on("open", () => {
  send({ event: arg("registerEvent"), uuid: arg("pluginUUID") });
  send({ event: "getGlobalSettings", context: arg("pluginUUID") });
});
ws.on("message", raw => {
  const { event, context, action, payload } = JSON.parse(raw);
  if (event === "didReceiveGlobalSettings") {
    store = { ...fresh(), ...payload.settings };
    for (const k of keys.values()) remember(k);
    return drawAll();
  }
  if (event === "willAppear") {
    const [, type, n] = action.split(".").pop().match(/^([a-z]+)(\d?)$/);
    keys.set(context, { type, n: n ? n - 1 : 0, settings: payload.settings || {} });
    remember(keys.get(context));
    return draw(context);
  }
  const k = keys.get(context);
  if (!k) return;
  if (event === "titleParametersDidChange") {
    k.title = (payload.title || "").trim();
    k.showTitle = !!k.title && !!payload.titleParameters?.showTitle;
    draw(context);
  } else if (event === "didReceiveSettings") { k.settings = payload.settings || {}; remember(k); draw(context); }
  else if (event === "sendToPlugin") play("done", payload.test);
  else if (event === "willDisappear") { clearTimeout(k.hold); keys.delete(context); }
  else if (event === "keyDown" && store) {
    k.downAt = Date.now();
    k.hold = setTimeout(() => { k.hold = null; act(k, true, k.downAt); save(); drawAll(); }, HOLD);
  } else if (event === "keyUp" && k.hold) {
    clearTimeout(k.hold); k.hold = null;
    act(k, false, Date.now()); save(); drawAll();
  }
});
ws.on("close", () => process.exit(0));
