import assert from "node:assert/strict";
import {chromium} from "playwright";
import {spawn} from "node:child_process";
import {ADMIN_EMAILS} from "../firebase-config.js";
const server=spawn("python3",["-m","http.server","8766","--bind","127.0.0.1"],{stdio:"ignore"}),base="http://127.0.0.1:8766";
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch();
 for(const width of [1366,390,320]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",...(width<=680?{isMobile:true,hasTouch:true,deviceScaleFactor:1}:{})});
  const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await context.route("https://www.gstatic.com/firebasejs/**",r=>r.abort());
  const fits=async()=>{const d=await page.evaluate(()=>{const w=document.documentElement.clientWidth,s=document.documentElement.scrollWidth;return {w,s,view:document.querySelector(".page-view.is-active")?.id,overflow:s>w+1?[...document.querySelectorAll("body *")].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>w+1&&getComputedStyle(e).visibility!=="hidden"}).slice(0,15).map(e=>({tag:e.tagName,id:e.id,cls:String(e.className),right:Math.round(e.getBoundingClientRect().right)})):[]}});assert.ok(d.s<=d.w+1,"Desbordamiento "+width+" "+JSON.stringify(d));};
  await page.goto(base+"/index.html#recorridos");await page.locator("#tour-grid + .list-pager").waitFor({state:"visible"});await fits();
  assert.equal(await page.locator("#tour-grid article").count(),width<=680?3:6);
  await page.locator("#tour-grid + .list-pager button").last().click();
  const q=page.locator(".list-tools").filter({has:page.locator("input[placeholder='Nombre, barrio o tema']")}).locator("input");
  await q.fill("Carbonero");assert.equal(await page.locator("#tour-grid article").count(),1);
  await page.locator("#tour-grid [data-reserve-tour]").click();await page.locator("#booking-name").waitFor({state:"visible"});await fits();
  await page.locator("#booking-message").fill("Pregunta de prueba");
  await page.locator("#booking-name").fill("No almacenar");
  await page.locator("#booking-modal-close").click();
  await page.locator("#tour-grid [data-reserve-tour]").click();
  assert.equal(await page.locator("#booking-message").inputValue(),"Pregunta de prueba");
  assert.ok(await page.evaluate(()=>!JSON.stringify(sessionStorage).includes("No almacenar")));
  await page.locator("#booking-modal-close").click();
  for(const name of ["inicio","agenda","comunidad","perfil","contacto"]){await page.locator("nav [data-view-link="+name+"]").click();await fits();}
  await page.locator('nav [data-view-link=perfil]').click();
  await page.locator('#auth-guest-panel').waitFor({state:'visible'});
  await page.locator('[data-auth-tab=register]').click();
  await page.locator('#auth-name').waitFor({state:'visible'});await fits();
  await page.locator('[data-auth-tab=login]').click();await fits();

  await context.unroute("https://www.gstatic.com/firebasejs/**");
  await context.route("https://www.gstatic.com/firebasejs/**",async route=>{
   const url=route.request().url();let body="";
   if(url.endsWith("firebase-app.js"))body="export const initializeApp=x=>x;";
   else if(url.endsWith("firebase-auth.js"))body="let cb; const auth={currentUser:null};export const getAuth=()=>auth;export const onAuthStateChanged=(a,f)=>{cb=f;queueMicrotask(()=>{auth.currentUser="+JSON.stringify({uid:"fake",email:ADMIN_EMAILS[0],emailVerified:true})+";f(auth.currentUser)});};export const signOut=()=>{auth.currentUser=null;cb(null)};";
   else if(url.endsWith("firebase-firestore.js"))body=`export const getFirestore=()=>({});export const collection=(db,key)=>key;export const doc=(db,key,id)=>key+"/"+id;export const query=(c)=>c;export const orderBy=()=>0;export const getDoc=async()=>({exists:()=>false});export const getDocsFromServer=async key=>({metadata:{fromCache:false},docs:Array.from({length:100},(_,i)=>({id:"registrations"+i,data:()=>({name:"Visitante "+(i+1),tour:"Oroño",people:2,status:"pending",createdAt:{toDate:()=>new Date("2026-12-13T00:00:00Z")},privateToken:"no-exportar"})}))});export const onSnapshot=(key,cb)=>{const rows=key==="registrations"?Array.from({length:100},(_,i)=>({name:"Visitante "+(i+1),tour:i%2?"Alberdi":"Oroño",date:"2027-01-01",people:1,status:i%3?"pending":"cancelled",paymentMethod:i%2?"cash":"transfer"})):key==="agenda"?[{tour:"Alberdi",date:"2099-01-01",published:true,capacity:10}]:[];queueMicrotask(()=>cb(key.startsWith("siteConfig/")?{exists:()=>false}:{docs:rows.map((r,i)=>({id:key+i,data:()=>r})),empty:!rows.length,size:rows.length}));return ()=>{};};`;
   await route.fulfill({body,contentType:"application/javascript",headers:{"access-control-allow-origin":"*"}});
  });
  await page.goto(base+"/admin.html");await page.locator("#admin-panel").waitFor({state:"visible"});await page.locator("#admin-registrations-list .admin-record").first().waitFor();await fits();
  assert.equal(await page.locator("#admin-registrations-list .admin-record").count(),width<=680?4:8);
  await page.locator("#admin-registrations-list + .list-pager button").last().click();assert.match(await page.locator("#admin-registrations-list + .list-pager").innerText(),/Página 2/);
  const tools=page.locator("#admin-registrations-list").locator("xpath=preceding-sibling::div[contains(@class,'list-tools')][1]");
  await tools.locator("input").fill("Visitante 2");await tools.locator("input").fill("Visitante 100");
  assert.equal(await page.locator("#admin-registrations-list .admin-record").count(),1);
  await page.locator("#admin-registrations-list summary").click();await fits();
  await page.locator('details').filter({has:page.locator('#admin-export-reservations')}).locator('summary').click();
  await page.locator('#admin-export-reservations').click();await page.locator('#pwa-dialog-cancel').click();
  const download=page.waitForEvent('download');await page.locator('#admin-export-reservations').click();await page.locator('#pwa-dialog-accept').click();
  const file=await download,stream=await file.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));const backup=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  assert.equal(backup.format,"mago-tours-reservations-backup");assert.equal(backup.reservations.length,100);assert.equal(backup.reservations[0].createdAt,"2026-12-13T00:00:00.000Z");assert.ok(!("privateToken" in backup.reservations[0]));await fits();

  await tools.locator("input").fill("");await tools.locator(".list-filter-fold summary").click();await tools.locator("label").filter({hasText:"Pago"}).locator("select").selectOption("efectivo");assert.match(await tools.locator(".list-count").innerText(),/50/);
  await fits();
  const review=page.locator('#admin-review-backup');
  const upload=async payload=>review.setInputFiles({name:'demo.json', mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
  await upload({...backup,version:99});
  await page.locator('#admin-export-feedback').filter({hasText:'inválida'}).waitFor();
  await upload(backup);
  await page.locator('#admin-export-feedback').filter({hasText:'Coinciden 100'}).waitFor();
  await fits();
  for(const v of ["catalogo","tarifas","agenda","pagos","comunidad","usuarios"]){if(width<=680)await page.locator("#admin-mobile-view").selectOption(v);else await page.locator("[data-admin-view="+v+"]").click();await fits();}
  await page.locator("#admin-logout").click();assert.equal(await page.locator("#admin-registrations-list .admin-record").count(),0);assert.deepEqual(errors,[]);await context.close();
 }
 console.log("Navegación y 100 reservas ficticias: escritorio y móviles OK");
}finally{await browser?.close();server.kill();}
