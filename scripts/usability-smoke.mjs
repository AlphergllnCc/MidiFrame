#!/usr/bin/env node
// First-time flow using only the built-in demo and an isolated browser session.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright-core";
const dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const find=(d)=>{if(!fs.existsSync(d))return;for(const x of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,x.name);if(x.isDirectory()){const r=find(p);if(r)return r;}else if(/^chrome-headless-shell(?:\.exe)?$/.test(x.name))return p;}};
const chrome=process.env.CHROME_PATH||find(path.join(dir,"node_modules",".remotion","chrome-headless-shell"));
assert.ok(chrome,"set CHROME_PATH or install the Remotion Chrome Headless Shell");
const server=spawn(process.execPath,[path.join(dir,"dist","ui","server.js"),"--port","0","--no-open"],{cwd:dir,windowsHide:true,stdio:["ignore","pipe","pipe"]});
let browser,logs="",base;
const result={ok:false,checks:[]};
const pass=(s)=>{result.checks.push(s);console.log("PASS "+s);};
try {
  server.stdout.on("data",d=>logs+=d);server.stderr.on("data",d=>logs+=d);
  for(let i=0;i<120&&!base;i++){base=/Spec Studio: (http:\/\/127\.0\.0\.1:\d+\/)/.exec(logs)?.[1];await new Promise(r=>setTimeout(r,100))}
  assert.ok(base,logs);
  browser=await chromium.launch({executablePath:chrome,headless:true,args:["--disable-gpu"]});
  const context=await browser.newContext({viewport:{width:1366,height:768},permissions:["clipboard-read","clipboard-write"],acceptDownloads:true});
  const p=await context.newPage();
  await p.goto(base); await p.waitForSelector("#playerFrame");
  await p.locator("#midiInput").setInputFiles(path.join(dir,"examples/demo/demo-music.mid"));await p.waitForSelector(".inline-status.ok");
  const title=p.locator("#projectTitle"); await title.fill("New user audit");
  await p.locator("#helpOpen").click();await p.locator("#agentBrief").fill("深夜蓝橙；要更宽左栏");
  const pos=await p.locator("#copyTask").boundingBox();assert.ok(pos.y+pos.height<768);
  await p.locator("#copyTask").click();const prompt=await p.evaluate(()=>navigator.clipboard.readText());
  assert.ok(prompt.includes("New user audit")&&prompt.includes("demo-music.mid")&&prompt.includes("更宽左栏"));
  assert.equal(await p.locator("#agentAdvanced").getAttribute("open"),null);pass("prominent, current-project handoff; advanced protocol collapsed");
  const downloadPromise=p.waitForEvent("download");await p.locator("#downloadTaskSpec").click();const downloaded=await downloadPromise;
  const exported=JSON.parse(fs.readFileSync(await downloaded.path(),"utf8"));exported.project.title="Agent revised";Object.assign(exported.theme.colors,{bg:"#112233",surface:"#2D4863",ink:"#FFFFFF",rollBg:"#101B2F",rollLane:"#243855",rollText:"#E9F4FF",accent:"#FF6030"});
  exported.theme.textures.stage="linear-gradient(135deg,#10202C,#061429)";exported.layout.columns.left=730;exported.layout.columns.right=1030;exported.layout.page.width=1030;
  await p.locator("#helpClose").click();
  const drop=async (name,obj)=>p.locator("#dropzone").evaluate((zone,{name,obj})=>{const dt=new DataTransfer();dt.items.add(new File([JSON.stringify(obj)],name,{type:"application/json"}));zone.dispatchEvent(new DragEvent("drop",{bubbles:true,dataTransfer:dt}));},{name,obj});
  await drop("agent-revised-spec.json",exported);await p.waitForSelector("#designReview");
  assert.equal(await title.inputValue(),"New user audit");assert.equal(await p.locator(".design-comparison > div").count(),2);
  await p.locator("#cancelDesign").click();assert.equal(await title.inputValue(),"New user audit");
  await drop("agent-revised-spec.json",exported);await p.waitForSelector("#designReview");await p.screenshot({path:path.join(dir,"out","usability-compare.png")});
  await p.locator("#applyDesign").click();assert.equal(await title.inputValue(),"Agent revised");
  assert.equal(await p.locator(".track-row").count(),5);
  await p.locator("#editorUndo").click();assert.equal(await title.inputValue(),"New user audit");await p.locator("#editorRedo").click();assert.equal(await title.inputValue(),"Agent revised");
  pass("Spec drop: real before/after, cancel, commit and undo/redo; no lost MIDI");
  const broken={...exported,layout:{...exported.layout,width:"bad"}};await drop("invalid-spec.json",broken);await p.waitForSelector(".inline-status.error");
  assert.equal(await title.inputValue(),"Agent revised");pass("invalid design leaves current project intact");
  await drop("meta.json",{title:"Demo meta"});await p.waitForSelector(".inline-status.ok");assert.ok((await p.locator(".file-chips").innerText()).includes("meta.json"));
  pass("metadata stays separate from design");
  await p.locator("#midiInput").setInputFiles({name:"bad.mid",mimeType:"audio/midi",buffer:Buffer.from([0])});await p.waitForSelector(".inline-status.error");
  assert.ok((await p.locator(".inline-status.error").innerText()).includes("原工程已保留"));
  assert.equal(await p.locator(".track-row").count(),5);pass("bad MIDI: translated recovery and preserved tracks");
  await p.locator("#midiInput").setInputFiles(path.join(dir,"examples/demo/demo-music.mid"));await p.waitForSelector(".inline-status.ok");
  await p.locator("#seekSlider").fill("120");await p.locator("#markIn").click();
  await p.locator("#seekSlider").fill("150");await p.locator("#markOut").click();
  const hint=await p.locator("#rangeHint").innerText();assert.ok(hint.includes("1.00s")&&hint.includes("静音"));
  const res=p.waitForResponse(r=>r.url().endsWith("/api/render")&&r.request().method()==="POST",{timeout:120000});
  await p.locator("#renderRange").click();const response=await res;const body=response.request().postDataJSON();assert.deepEqual(body.frameRange,[120,149]);
  const actual=await response.json();assert.equal(actual.ok,true,actual.message);
  assert.equal(actual.metrics.frames,30);assert.equal(actual.metrics.width,1920);assert.equal(actual.metrics.height,1080);assert.equal(actual.metrics.hasAudio,false);
  assert.equal(actual.metrics.durationSec,1);pass("actual selected preview 30 frames / 1s / 1080p / silent");
  if(process.env.MIDI_EDITOR_SMOKE_AUDIO){
    await p.locator("#audioInput").setInputFiles(process.env.MIDI_EDITOR_SMOKE_AUDIO);
    await p.waitForFunction(()=>document.querySelector("#syncAudio")?.readyState>=2,{},{timeout:60000});
    await p.locator("#audioOffsetMs").fill("500");
    assert.ok((await p.locator("#rangeHint").innerText()).includes("有声"));
    // Audio attachment resets playback position but not loop for the same MIDI.
    const original=p.waitForResponse(r=>r.url().endsWith("/api/render")&&r.request().method()==="POST",{timeout:120000});
    await p.locator("#renderRange").click();const rr=await original;const ret=await rr.json();
    assert.equal(ret.ok,true,ret.message);assert.equal(ret.metrics.frames,30);assert.equal(ret.metrics.hasAudio,true);
    assert.equal(ret.metrics.audioMuxed,true);assert.ok(ret.logs.some(l=>l.includes("global start 4s")&&l.includes("offset 0.5s")));
    pass("actual 1s selected preview includes existing QA recording with global offset");
  }
  result.ok=true;
}catch(e){result.error=String(e.stack||e);console.error(e);process.exitCode=1;}
finally{await browser?.close();if(server.exitCode===null)server.kill();fs.mkdirSync(path.join(dir,"out"),{recursive:true});fs.writeFileSync(path.join(dir,"out/usability-smoke.json"),JSON.stringify(result,null,2));}
