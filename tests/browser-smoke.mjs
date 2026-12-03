// Run on a local copy: npm install --no-save playwright; npx playwright install chromium
// node tests/browser-smoke.mjs (requires Python for local HTTP serving).
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
const server=spawn("python",["-m","http.server","8765","--bind","127.0.0.1"],{stdio:"ignore"});
const origin="http://127.0.0.1:8765";
let browser;
try {
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch();
 const context=await browser.newContext({viewport:{width:390,height:844}});
 // Public/offline test only: never connect test clients to production Firebase.
 await context.route("https://www.gstatic.com/firebasejs/**",route=>route.abort());
 const page=await context.newPage();
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto(origin+"/index.html");
 await page.locator("nav a[data-view-link=recorridos]").click();
 await page.locator("#tour-grid .tour-card").first().waitFor({state:"visible"});
 assert.equal(await page.locator("#tour-grid .tour-card").count(),3);
 await page.locator("#tour-grid + .list-pager button").last().click();assert.equal(await page.locator("#tour-grid .tour-card").count(),3);
 await page.locator("#tour-grid").evaluate(el=>{const q=el.previousElementSibling.querySelector("input");q.value="Carbonero";q.dispatchEvent(new Event("input"));});assert.equal(await page.locator("#tour-grid .tour-card").count(),1);
 await page.locator("#tour-grid [data-reserve-tour]").first().click();
 await page.locator("#booking-name").waitFor({state:"visible"});
 await page.locator("#booking-modal-close").click();
 await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{timeout:30000});
 await context.setOffline(true);
 await page.goto(origin+"/juegos.html");
 await page.locator('[data-open-view="memory-view"]').first().click();
 await page.locator("#memory-start-btn").click();
 assert.equal(await page.locator("#memory-board .game-card").count(),24);
 const imgs=await page.locator("#memory-board img").evaluateAll(imgs=>imgs.every(i=>i.complete&&i.naturalWidth>0));
 assert.equal(imgs,true);
 assert.deepEqual(errors,[]);
 console.log("Public navigation and offline memory smoke tests passed");
} finally {await browser?.close();server.kill();}
