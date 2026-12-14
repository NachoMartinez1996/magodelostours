/* Actualizaciones PWA con consentimiento. No borra cachés ni datos locales. */
(() => {
  'use strict';
  const selfScript=document.currentScript;
  const swPath=selfScript?.dataset?.sw||'./sw.js';
  const delegatedId=selfScript?.dataset?.updateButton||'';
  if (!('serviceWorker' in navigator)||location.protocol==='file:')return;
  function start(){
    if(document.getElementById('pwa-update-banner'))return;
    const css=document.createElement('style');
    css.textContent='#pwa-update-banner[hidden],#pwa-update-reopen[hidden]{display:none!important}#pwa-update-banner{box-sizing:border-box;position:fixed;z-index:2147483600;bottom:16px;right:16px;left:auto;max-width:min(410px,calc(100vw - 32px));padding:14px 16px;border:1px solid #727d98;border-radius:14px;background:#172238;color:#fff;box-shadow:0 8px 35px #0008;font:14px/1.5 system-ui,sans-serif}#pwa-update-banner strong{display:block;font-size:16px;margin-bottom:4px}#pwa-update-banner p{margin:0 0 12px}#pwa-update-banner .pwa-update-actions{display:flex;gap:8px;flex-wrap:wrap}#pwa-update-banner button{padding:9px 14px;border-radius:8px;border:1px solid #cdd5e2;cursor:pointer;font:inherit;font-weight:650}#pwa-update-now{background:#fff;color:#172238}#pwa-update-later{background:transparent;color:#fff}#pwa-update-reopen{position:fixed;z-index:2147483599;right:12px;bottom:12px;padding:8px 12px;border-radius:20px;border:1px solid #aab3c5;background:#172238;color:#fff;font:13px system-ui;cursor:pointer}#pwa-update-check{font:inherit;font-size:13px;border:none;background:none;color:inherit;text-decoration:underline;cursor:pointer;padding:4px}#pwa-update-feedback{font:12px system-ui;opacity:.8;margin-left:6px}';
    document.head.appendChild(css);
    const banner=document.createElement('aside');banner.id='pwa-update-banner';banner.hidden=true;banner.setAttribute('role','status');banner.setAttribute('aria-live','polite');
    banner.innerHTML='<strong>Hay una actualización disponible</strong><p>Podés instalarla ahora o seguir usando esta versión.</p><div class="pwa-update-actions"><button id="pwa-update-now" type="button">Actualizar</button><button id="pwa-update-later" type="button">Más tarde</button></div>';
    const details=document.createElement('details');
    details.style.cssText='margin:0 0 12px;max-height:35vh;overflow:auto';
    const summary=document.createElement('summary');summary.textContent='¿Qué trae esta actualización?';summary.style.cssText='cursor:pointer;font-weight:600';
    const note=document.createElement('p');note.style.cssText='margin:8px 0 0;overflow-wrap:anywhere';note.textContent='Abriendo novedades…';
    details.append(summary,note);banner.insertBefore(details,banner.querySelector('.pwa-update-actions'));
    let notesWorker=null,notesRequest=0;
    function loadReleaseNotes(worker){
      const request=++notesRequest;note.textContent='Consultando novedades…';
      if(!worker){note.textContent='No hay información de una versión pendiente.';return;}
      const channel=new MessageChannel();
      const finish=text=>{channel.port1.close();if(request===notesRequest&&reg?.waiting===worker)note.textContent=text;};
      const timer=setTimeout(()=>finish('No hay novedades detalladas disponibles para esta versión.'),2500);
      channel.port1.onmessage=event=>{clearTimeout(timer);const data=event.data;finish(PWALatest.format(data));};
      try{worker.postMessage({type:'PWA_GET_RELEASE_NOTES'},[channel.port2]);}catch{clearTimeout(timer);finish('No se pudieron consultar las novedades.');}
    }
    details.addEventListener('toggle',()=>{if(details.open)loadReleaseNotes(reg?.waiting);});
    document.body.appendChild(banner);
    const reopen=document.createElement('button');reopen.id='pwa-update-reopen';reopen.type='button';reopen.hidden=true;reopen.textContent='↻ Actualización pendiente';document.body.appendChild(reopen);
    const line=document.createElement('span');line.id='pwa-update-tools';
    const checkButton=document.createElement('button');checkButton.id='pwa-update-check';checkButton.type='button';checkButton.textContent='Buscar actualización';line.appendChild(checkButton);
    const feedback=document.createElement('small');feedback.id='pwa-update-feedback';feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');line.appendChild(feedback);
    const originalControl=delegatedId&&document.getElementById(delegatedId);
    const footer=document.querySelector('footer');
    if(!originalControl){if(footer)footer.appendChild(line);else document.body.appendChild(line);
    if(!footer){line.style.cssText='display:block;text-align:center;padding:8px;font:13px system-ui'}}
    let reg=null,lastCheck=0,postponed=null,applying=false;
    function refresh(){
      const ready=Boolean(reg?.waiting&&navigator.serviceWorker.controller);
      if(!ready){banner.hidden=true;reopen.hidden=true;return;}
      if(notesWorker!==reg.waiting){notesWorker=reg.waiting;notesRequest++;details.open=false;note.textContent='Consultá las novedades de esta versión.';}
      const deferred=postponed===reg.waiting;
      banner.hidden=deferred;reopen.hidden=!deferred;
      document.getElementById('pwa-update-now').disabled=!navigator.onLine||applying;
      document.getElementById('pwa-update-later').disabled=applying;
    }
    function observe(w){if(!w)return;w.addEventListener('statechange',()=>{if(w.state==='installed'||w.state==='redundant')refresh();});}
    async function check(force=false){
      if(!navigator.onLine){if(force)feedback.textContent='Sin conexión: se comprueba al volver a estar en línea.';return;}
      const now=Date.now();if(!force&&now-lastCheck<30000)return;lastCheck=now;
      if(!reg)return;
      try{await PWALatest.check(reg);observe(reg.installing);refresh();if(force)feedback.textContent=reg.waiting?'Nueva versión disponible.':'Comprobación realizada.';}
      catch{if(force)feedback.textContent='No se pudo comprobar. Reintentá con conexión.';}
    }
    let preparing=false;
    async function apply(){
      if(!navigator.onLine||!reg?.waiting||applying||preparing)return;
      preparing=true;const offered=reg.waiting;
      try{const newest=await PWALatest.check(reg);if(newest!==offered){refresh();feedback.textContent='La versión pendiente cambió. Revisá sus novedades.';return}
      if(delegatedId){
        // Delegar la actualización en la protección original de esta app
        // (carrito, sincronización, formularios y transacciones).
        const original=document.getElementById(delegatedId);
        if(original){original.click();return;}
        feedback.textContent='Abrí el control de actualización de la aplicación.';
        return;
      }
      if(!await window.PWADialogs.confirm('Se descargó una nueva versión. La aplicación se recargará al instalarla. Guardá primero cualquier formulario sin terminar.',{title:'Actualizar aplicación',accept:'Actualizar',cancel:'Más tarde'}))return;
      const newestAfterConsent=await PWALatest.check(reg);if(newestAfterConsent!==offered){refresh();feedback.textContent='La versión pendiente cambió. Revisá sus novedades.';return}
      applying=true;refresh();offered.postMessage({type:'SKIP_WAITING'});
      setTimeout(()=>{if(applying){applying=false;refresh();feedback.textContent='No se confirmó la instalación. Reintentá.'}},20000);
      }catch{feedback.textContent='No se pudo comprobar la última publicación. Reintentá.';refresh()}finally{preparing=false}
    }
    document.getElementById('pwa-update-now').addEventListener('click',apply);
    document.getElementById('pwa-update-later').addEventListener('click',()=>{postponed=reg?.waiting;refresh();});
    reopen.addEventListener('click',()=>{postponed=null;refresh();});
    checkButton.addEventListener('click',()=>check(true));
    navigator.serviceWorker.addEventListener('controllerchange',()=>{if(applying)location.reload();else refresh();});
    navigator.serviceWorker.register(swPath,{updateViaCache:'none'}).then(r=>{
      reg=r;reg.addEventListener('updatefound',()=>observe(reg.installing));observe(reg.installing);refresh();check();
    }).catch(()=>{feedback.textContent='No se pudo preparar el sistema de actualizaciones.';});
    window.addEventListener('online',()=>{refresh();check();});
    window.addEventListener('offline',refresh);
    window.addEventListener('focus',()=>check());
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
