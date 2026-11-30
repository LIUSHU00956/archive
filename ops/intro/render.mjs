// 把本地 HTML 渲染成 PNG：node render.mjs <html> <out.png> [w] [h] [dsf]
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9388;
const [url, out, W = "1080", H = "1440", DSF = "2"] = process.argv.slice(2);
const width = Number(W), height = Number(H), dsf = Number(DSF);

const chrome = spawn(CHROME, [
  "--headless=new", "--no-sandbox", "--hide-scrollbars", "--force-color-profile=srgb",
  `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdp-render-${Date.now()}`,
  "--allow-file-access-from-files", "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let v;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { v = await r.json(); break; } } catch {}
  await sleep(250);
}
if (!v) throw new Error("chrome 没起来");

const ws = new WebSocket(v.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
  }
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const mid = ++id; pending.set(mid, { resolve, reject });
  ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
});
await new Promise((r) => ws.addEventListener("open", r, { once: true }));

const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
await send("Page.enable", {}, sessionId);
await send("Runtime.enable", {}, sessionId);
await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dsf, mobile: false }, sessionId);
await send("Page.navigate", { url }, sessionId);
await sleep(1200);
// 等字体与所有图片解码完成
await send("Runtime.evaluate", {
  expression: `(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(i => i.decode().catch(() => 0)));
    return document.images.length;
  })()`,
  awaitPromise: true,
}, sessionId);
await sleep(400);
const shot = await send("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false }, sessionId);
writeFileSync(out, Buffer.from(shot.data, "base64"));
console.log("rendered", out, `${width}x${height}@${dsf}`);
ws.close();
chrome.kill();
process.exit(0);
