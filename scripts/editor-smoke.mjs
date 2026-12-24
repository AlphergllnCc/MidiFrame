#!/usr/bin/env node
// Real editor regression on the built Studio, uses only the bundled demo.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {fileURLToPath} from "node:url";
import {spawn} from "node:child_process";
import {chromium} from "playwright-core";
import {unzipSync,strFromU8} from "fflate";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const chromeBase=path.join(root,"node_modules",".remotion","chrome-headless-shell");
function find(dir,depth=4){
  if(depth<0||!fs.existsSync(dir))return null;
  for(const file of fs.readdirSync(dir,{withFileTypes:true})){
    const p=path.join(dir,file.name);
    if(file.isFile()&&/^chrome-headless-shell(?:\.exe)?$/.test(file.name))return p;
    if(file.isDirectory()){const found=find(p,depth-1);if(found)return found;}
  }
  return null;
}
const chrome=process.env.CHROME_PATH||find(chromeBase)||find(path.join(os.homedir(),".cache","remotion"));
assert.ok(chrome,"Chrome Headless Shell required");
const report={ok:false,checks:[],errors:[]};
let server,browser;
const checked=(label)=>{report.checks.push(label);console.log("PASS "+label)};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
  server=spawn(process.execPath,[path.join(root,"dist","ui","server.js"),"--port","0"],{
    cwd:root,env:{...process.env,MIDI_STUDIO_NO_OPEN:"1"},stdio:["ignore","pipe","pipe"],windowsHide:true
  });
  let log="",base;
  server.stdout.on("data",d=>log+=String(d));
  server.stderr.on("data",d=>log+=String(d));
  for(let i=0;i<100&&!base;i++){base=/Spec Studio: (http:\/\/127\.0\.0\.1:\d+\/)/.exec(log)?.[1];if(!base)await sleep(200);}
  assert.ok(base,"Studio did not start: "+log.slice(-400));
  browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-gpu"]});
  const ctx=await browser.newContext({viewport:{width:1920,height:1080},acceptDownloads:true});
  const page=await ctx.newPage();
  page.on("pageerror",e=>report.errors.push(e.message));
  await page.goto(base);await page.waitForSelector("#playerFrame");
  await page.waitForTimeout(1500);
  const title=page.locator("#projectTitle"),original=await title.inputValue();
  await title.fill("Studio editor smoke");
  await page.locator("#editorUndo").click();assert.equal(await title.inputValue(),original);
  await page.locator("#editorRedo").click();assert.equal(await title.inputValue(),"Studio editor smoke");
  checked("undo and redo project edits");
  await page.locator('[data-tab="narration"]').click();
  await page.locator("#narrationAdd").click();
  const cue=page.locator("textarea[data-cue-text]").last();
  await cue.fill("Smoke cue");
  const preset=page.locator(".preset-card:not(.active)").first();
  await preset.click();
  await page.waitForTimeout(900);
  assert.equal(await cue.inputValue(),"Smoke cue");
  checked("preset preserves authored narration");
  await page.locator("#seekSnap").selectOption("bar");
  const slider=page.locator("#seekSlider");
  await slider.evaluate(el=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set;set.call(el,Math.round(Number(el.max)*.4));el.dispatchEvent(new Event("input",{bubbles:true}));});
  await page.locator("#markOut").click();
  await page.locator("#loopToggle").click();
  assert.equal(await page.locator("#loopToggle").getAttribute("aria-pressed"),"true");
  checked("bar snap and loop controls");
  await page.locator("#loopToggle").click();
  await page.locator("#seekSnap").selectOption("off");
  await slider.fill("0");await page.locator("#markIn").click();
  await slider.fill("18");await page.locator("#markOut").click();
  await page.locator("#loopToggle").click();
  await page.locator("#playToggle").click();
  const visited=[];
  for(let i=0;i<10;i++){
    await page.waitForTimeout(125);
    visited.push(Number(await slider.inputValue()));
  }
  assert.ok(visited.some(x=>x>2)&&visited.every(x=>x<=19), "Loop frames: "+visited);
  assert.ok(visited.some((x,i)=>i>0&&x<visited[i-1]),"Loop did not wrap: "+visited);
  await page.locator("#playToggle").click();
  checked("actual player wraps playback in loop after preset remount");
  await page.locator("details.visual-assets > summary").click();
  await page.locator("#visual-cover").setInputFiles(path.join(root,"examples","demo","cover-bg.svg"));
  await page.waitForTimeout(500);
  await page.screenshot({path:path.join(root,"out","editor-smoke.png")});
  checked("cover asset embeds through editor");
  await page.locator("#projectFiles > summary").click();
  await page.locator("#saveVersion").click();
  await page.waitForSelector("[data-version]");
  checked("local version saves");
  const download=page.waitForEvent("download");
  await page.locator("#saveProject").click();
  const file=await download;const zipPath=await file.path();
  const bytes=unzipSync(fs.readFileSync(zipPath));
  const manifest=JSON.parse(strFromU8(bytes["manifest.json"]));
  assert.ok(manifest.refs.midi&&bytes[manifest.refs.midi]?.length);
  const spec=JSON.parse(strFromU8(bytes["spec.json"]));
  assert.equal(spec.project.title,"Studio editor smoke");
  assert.ok(spec.narration.cues.some(c=>c.text==="Smoke cue"));
  assert.ok(Object.keys(manifest.bundled).some(k=>k.endsWith(".svg")),"No bundled SVG asset");
  assert.ok(bytes[spec.blocks.cover.props.background.image],"Cover image not bundled");
  checked("portable ZIP contains original demo MIDI, cue and uploaded cover");
  await cue.fill("Changed after export");
  await page.locator("#importProject").setInputFiles({name:"smoke.zip",mimeType:"application/zip",buffer:fs.readFileSync(zipPath)});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll("textarea[data-cue-text]")).some(e=>e.value==="Smoke cue"),{},{timeout:15000});
  checked("ZIP restores edited cue");
  await page.waitForTimeout(900);
  await page.reload();await page.waitForSelector("#resumeDraft");
  await page.locator("#resumeDraft").click();
  await page.waitForFunction(()=>document.querySelector("#projectTitle")?.value==="Studio editor smoke",{},{timeout:15000});
  checked("IndexedDB draft restored after reload");
  // Optional private test input: an existing, authorized recording on this computer.
  // Never ship or report its content; no audio is generated for this test.
  if(process.env.MIDI_EDITOR_SMOKE_AUDIO){
    await page.locator("#audioInput").setInputFiles(process.env.MIDI_EDITOR_SMOKE_AUDIO);
    await page.waitForFunction(()=>{const a=document.querySelector("#syncAudio");return a&&a.readyState>=2&&a.duration>5},{},{timeout:60000});
    await page.waitForFunction(()=>!!document.querySelector('#syncWave path[d^="M"]'),{},{timeout:60000});
    checked("actual audio file decoded and waveform rendered");
    if(await page.locator("#loopToggle").getAttribute("aria-pressed")==="true")await page.locator("#loopToggle").click();
    await page.locator("#seekSnap").selectOption("off");
    await page.locator("#audioOffsetMs").fill("500");
    await slider.fill("90");
    await page.waitForFunction(()=>Math.abs(document.querySelector("#syncAudio").currentTime-2.5)<.075,{},{timeout:10000});
    checked("actual paused audio seek respects +500 ms offset");
    await page.locator("#audioAnchors > summary").click();
    await slider.fill("30");
    await page.locator("#addAnchor").click();
    assert.equal(Number(await page.locator('[data-anchor="0"] input').first().inputValue()),.5);
    await slider.fill("90");
    await page.locator("#addAnchor").click();
    await page.locator('[data-anchor="1"] input').nth(1).fill("4.5");
    await slider.fill("60");
    await page.waitForFunction(()=>{const a=document.querySelector("#syncAudio");return Math.abs(a.currentTime-2.5)<.075&&Math.abs(a.playbackRate-2)<.01},{},{timeout:10000});
    checked("piecewise audio anchors map actual media currentTime and playbackRate");
    await page.locator("#markIn").click();
    await slider.fill("75");await page.locator("#markOut").click();
    await page.locator("#loopToggle").click();
    await page.locator("#playToggle").click();
    const times=[];
    for(let i=0;i<12;i++){
      await page.waitForTimeout(100);
      times.push(await page.locator("#syncAudio").evaluate(a=>({time:a.currentTime,paused:a.paused})));
    }
    assert.ok(times.some(x=>!x.paused)&&times.some((x,i)=>i>0&&x.time+0.15<times[i-1].time),"Audio loop did not wrap");
    assert.ok(times.every(x=>x.time>=2.35&&x.time<=3.8),"Audio seek escaped range");
    await page.locator("#playToggle").click();
    checked("actual audio playback wraps with the player loop");
  }
  assert.equal(report.errors.length,0,report.errors.join("; "));
  report.ok=true;
}catch(e){report.errors.push(e.stack||String(e));console.error(e);process.exitCode=1;}
finally{
  if(browser)await browser.close();
  if(server&&server.exitCode===null)server.kill();
  fs.mkdirSync(path.join(root,"out"),{recursive:true});
  fs.writeFileSync(path.join(root,"out","editor-smoke.json"),JSON.stringify(report,null,2));
}
