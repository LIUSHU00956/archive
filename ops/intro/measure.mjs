import { spawn } from "node:child_process";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9399;
const url = process.argv[2];
const chrome = spawn(CHROME, ["--headless=new","--no-sandbox","--hide-scrollbars",`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdp-m-${Date.now()}`,"--allow-file-access-from-files","about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let v;
for (let i=0;i<60;i++){ try{const r=await fetch(`http://127.0.0.1:${PORT}/json/version`); if(r.ok){v=await r.json();break;}}catch{} await sleep(250); }
const ws = new WebSocket(v.webSocketDebuggerUrl);
let id=0; const pending=new Map();
ws.addEventListener("message",ev=>{const m=JSON.parse(ev.data); if(m.id&&pending.has(m.id)){const{resolve,reject}=pending.get(m.id);pending.delete(m.id);m.error?reject(new Error(JSON.stringify(m.error))):resolve(m.result);}});
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const mid=++id;pending.set(mid,{resolve,reject});ws.send(JSON.stringify({id:mid,method,params,sessionId}));});
await new Promise(r=>ws.addEventListener("open",r,{once:true}));
const {targetId}=await send("Target.createTarget",{url:"about:blank"});
const {sessionId}=await send("Target.attachToTarget",{targetId,flatten:true});
await send("Page.enable",{},sessionId); await send("Runtime.enable",{},sessionId);
await send("Emulation.setDeviceMetricsOverride",{width:1080,height:1440,deviceScaleFactor:1,mobile:false},sessionId);
await send("Page.navigate",{url},sessionId); await sleep(1500);
const r = await send("Runtime.evaluate",{expression:`JSON.stringify({
  scrollH: document.documentElement.scrollHeight,
  blocks: [...document.querySelectorAll(".page > *, .phone, .browser, .quote, .callouts")].map(e=>({c:e.className||e.tagName, top:Math.round(e.getBoundingClientRect().top), bottom:Math.round(e.getBoundingClientRect().bottom)}))
})`},sessionId);
console.log(JSON.parse(r.result.value));
ws.close(); chrome.kill(); process.exit(0);
