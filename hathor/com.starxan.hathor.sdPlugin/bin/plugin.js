const WebSocket = require("ws");
const { randomUUID } = require("crypto");
const path = require("path");
const { execFile } = require("child_process");
const arg = n => process.argv[process.argv.indexOf("-" + n) + 1];
const ws = new WebSocket("ws://127.0.0.1:" + arg("port"));
const send = o => ws.send(JSON.stringify(o));
const keys = new Map();
const total = s => Math.max(0, Math.floor(Number(s.seconds === undefined || s.seconds === "" ? 7200 : s.seconds)) || 0) * 1000;
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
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
const left = k => k.end ? Math.max(0, k.end - Date.now()) : k.left;
const stage = k => { const l = left(k), t = total(k.settings); return !t ? 0 : l <= 0 ? 3 : l <= t * 0.1 ? 2 : l <= t / 2 ? 1 : 0; };
const reset = k => { k.end = null; k.left = total(k.settings); k.stage = 0; };
const text = (s, y, size, fg, x = 72) => `<text x="${x}" y="${y}" font-family="Arial" font-size="${size}" font-weight="bold" fill="${fg}" text-anchor="middle">${esc(s)}</text>`;
const short = s => s.length > 12 ? s.slice(0, 11) + "…" : s;

// per-alert ticks; keys saved by earlier versions only have a single "blink" flag
const wants = (s, name) => s.blk ? s.blk[name] === true : s.blink === true;
function blinking(k) {
  if (!k.end) return false;
  const l = left(k), t = total(k.settings), window = t > 1800000 ? 300000 : 60000;
  return (wants(k.settings, "done") && l <= window) || (!!k.settings.blk?.half && l <= t / 2 && l > t / 2 - 30000);
}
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
  const k = keys.get(context), s = k.settings;
  let bg = "#000", body;
  if (k.type === "battery") {
    const [label, colour, fg] = [["Garage", "#f2c200", "#000"], ["Collected", "#1565c0", "#fff"], ["Inserted", "#17853f", "#fff"], ["respawn", "#6b6f76", "#fff"]][s.state || 0];
    bg = colour;
    body = text(short(String(s.number || "#")), 80, String(s.number || "#").length > 3 ? 34 : 60, fg) + (s.state === 3 ? text("Awaiting", 108, 22, fg) + text(label, 132, 22, fg) : text(label, 124, 24, fg));
  } else if (k.type === "aligned") {
    const step = s.step || 0, done = step === 3;
    if (done) bg = "#17853f";
    body = text(nameOf(k, "Aligned"), 42, 24, "#fff")
      + [1, 2, 3].map((n, i) => text(n, 108, 44, done ? "#fff" : n <= step ? "#35e06a" : "#8b97a5", 30 + i * 42)).join("")
      + text("/", 105, 30, done ? "#fff" : "#667", 51) + text("/", 105, 30, done ? "#fff" : "#667", 93);
  } else {
    const l = left(k), st = stage(k), secs = Math.ceil(l / 1000), two = n => String(n).padStart(2, "0");
    const h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60;
    const time = (h ? h + ":" + two(m) : m) + ":" + two(secs % 60);
    bg = ["#000", "#f2c200", "#c81e1e", "#c81e1e"][st];
    const fg = st === 1 ? "#000" : "#fff";
    body = text(nameOf(k, "Timer"), 34, 22, fg) + text(time, 86, h ? 32 : 44, fg)
      + text(st === 3 ? "Closed" : k.end ? "Open" : "Ready", 124, 20, fg);
  }
  const image = "data:image/svg+xml;charset=utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" fill="${bg}"/>${body}${k.type === "timer" && blinking(k) && Date.now() % 1000 >= 500 ? `<rect width="144" height="144" fill="#000" opacity="0.65"/>` : ""}</svg>`);
  if (image !== k.image) { k.image = image; send({ event: "setImage", context, payload: { image } }); }
}
setInterval(() => {
  for (const [context, k] of keys) {
    if (!k.end) continue;
    const st = stage(k);
    if (st > k.stage) {
      k.stage = st;
      const name = ["", "half", "low", "done"][st];
      if (String(k.settings.sound) !== "false" && (k.settings.snd || {})[name] !== false) play(name, k.settings[name]);
    }
    if (st === 3) { k.end = null; k.left = 0; }
    draw(context);
  }
}, 100);
// change a battery or aligned key and save it
function update(context, k, change) {
  Object.assign(k.settings, change);
  send({ event: "setSettings", context, payload: k.settings });
  draw(context);
}
function hold(context, k) {
  k.hold = null;
  if (k.type === "battery") update(context, k, { state: 0 });
  else if (k.type === "aligned") update(context, k, { step: 0 });
  else { reset(k); draw(context); }
}
function press(context, k) {
  const s = k.settings;
  if (k.type === "battery") return update(context, k, { state: ((s.state || 0) + 1) % 4 });
  if (k.type === "aligned") return update(context, k, { step: ((s.step || 0) + 1) % 4 });
  if (k.end) return;
  else { if (k.left <= 0) reset(k); if (k.left > 0) k.end = Date.now() + k.left; }
  draw(context);
}
ws.on("open", () => send({ event: arg("registerEvent"), uuid: arg("pluginUUID") }));
ws.on("message", raw => {
  const { event, context, action, payload } = JSON.parse(raw);
  let k = keys.get(context);
  if (event === "willAppear") {
    const type = action.split(".").pop(), settings = payload.settings || {};
    if (type === "timer") {
      // the countdown follows the id in the button's settings when the button is moved
      const found = [...keys].find(([c, o]) => c !== context && settings.id && o.settings.id === settings.id);
      if (found && !found[1].visible) { keys.delete(found[0]); k = found[1]; keys.set(context, k); }
      if (!settings.id || (found && found[1].visible)) {
        settings.id = randomUUID(); k = null;
        send({ event: "setSettings", context, payload: settings });
      }
    }
    if (!k) { k = { type, settings }; reset(k); keys.set(context, k); }
    k.visible = true; k.image = null; draw(context);
  } else if (!k) return;
  else if (event === "willDisappear") { clearTimeout(k.hold); k.hold = null; k.visible = false; }
  else if (event === "titleParametersDidChange") titled(context, k, payload);
  else if (event === "didReceiveSettings") {
    const before = total(k.settings), id = k.settings.id;
    k.settings = payload.settings || {};
    if (id && !k.settings.id) { k.settings.id = id; send({ event: "setSettings", context, payload: k.settings }); }
    if (total(k.settings) !== before) reset(k);
    draw(context);
  } else if (event === "sendToPlugin") play("done", payload.test);
  else if (event === "keyDown") k.hold = setTimeout(() => hold(context, k), 600);
  else if (event === "keyUp" && k.hold) { clearTimeout(k.hold); k.hold = null; press(context, k); }
});
ws.on("close", () => process.exit(0));
