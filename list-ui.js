
export const norm=x=>String(x??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
export function matches(q,text){return norm(q).split(/\s+/).every(term=>norm(text).includes(term));}
export function pageOf(items,page=1,size=6){const pages=Math.max(1,Math.ceil(items.length/size)),current=Math.min(pages,Math.max(1,Math.floor(page)||1));return {items:items.slice((current-1)*size,current*size),page:current,pages,total:items.length,start:items.length?(current-1)*size+1:0,end:Math.min(items.length,current*size)};}
export const reservationStatus=d=>d.status==="cancelled"?"Cancelada":d.deposit==="received"?"Seña recibida":d.status==="confirmed"?"Confirmada sin seña registrada":d.status==="completed"?"Realizada":!d.status||d.status==="pending"?"Pendiente":String(d.status);
export function safeStars(v){const n=Number(v??5);return Number.isFinite(n)?Math.max(0,Math.min(5,Math.round(n))):0;}
const collator=new Intl.Collator("es-AR",{numeric:true,sensitivity:"base"});
const instances=new Map();
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
export function filterRows(rows,q,filters,order){const result=rows.filter(x=>matches(q,x.text)&&(filters||[]).every(([k,v])=>!v||x.filters[k]===v));if(order)result.sort((a,b)=>collator.compare(a.sort,b.sort)*(order==="desc"?-1:1));return result;}
export function mountList(hostOrId,config={}){
 const host=typeof hostOrId==="string"?document.getElementById(hostOrId):hostOrId;if(!host)return;
 const children=[...host.children],nodes=children.filter(n=>n.matches(config.selector||"article"));
 let s=instances.get(host);
 if(!s){
  const tools=el("div","list-tools"),controls=el("div","list-controls"),count=el("p","list-count"),pager=el("div","list-pager"),prev=el("button","site-button site-button--small site-button--light","← Anterior"),next=el("button","site-button site-button--small site-button--light","Siguiente →"),position=el("span","list-position");
  prev.type=next.type="button";count.setAttribute("role","status");pager.append(prev,position,next);tools.append(controls,count);host.before(tools);host.after(pager);
  s={host,tools,controls,count,pager,prev,next,position,rows:[],page:1,inputs:[],config,empty:[]};instances.set(host,s);
  const change=()=>{s.page=1;render(s);};
  const addInput=(title,node)=>{const label=el("label","list-filter",title);label.append(node);controls.append(label);return node;};
  if(config.search!==false){const input=el("input");input.type="search";input.placeholder=config.placeholder||"Escribí para buscar";s.query=addInput("Buscar",input);s.query.parentElement.className="list-search";input.addEventListener("input",change);}
  for(const [k,title] of Object.entries(config.filters||{})){const select=addInput(title,el("select"));s.inputs.push([k,select]);select.addEventListener("change",change);}
  if(config.sort){s.order=addInput("Orden",el("select"));for(const [v,t] of [["","Original"],["asc","Ascendente ↑"],["desc","Descendente ↓"]])s.order.add(new Option(t,v));s.order.addEventListener("change",change);}
  if(controls.children.length){const reset=el("button","site-button site-button--small site-button--light list-reset","Limpiar filtros");reset.type="button";reset.onclick=()=>{if(s.query)s.query.value="";s.inputs.forEach(([,x])=>x.value="");if(s.order)s.order.value="";change();};controls.append(reset);}
  if(s.inputs.length||s.order){const fold=el("details","list-filter-fold"),summary=el("summary","","Filtros y ordenamiento");fold.append(summary);const extra=el("div","list-controls");for(const child of [...controls.children])if(child!==s.query?.parentElement)extra.append(child);fold.append(extra);tools.insertBefore(fold,count);s.filterFold=fold;}
  controls.hidden=!controls.children.length;
  const move=d=>{s.page+=d;render(s);s.host.scrollIntoView({block:"nearest",behavior:"auto"});const button=d<0?prev:next;if(button.disabled)(d<0?next:prev).focus({preventScroll:true});};prev.onclick=()=>move(-1);next.onclick=()=>move(1);
 }
 s.config=config;
 s.empty=nodes.length?[]:children;
 const opened=new Set(s.rows.filter(x=>x.node.open).map(x=>x.node.dataset.recordKey).filter(Boolean));
 s.rows=nodes.map(node=>{if(node.matches(".admin-record")){node.setAttribute("name","records-"+host.id);if(opened.has(node.dataset.recordKey))node.open=true;}return {node,text:[node.textContent,...Object.values(node.dataset)].join(" "),sort:node.dataset.sort||node.querySelector("h3,strong")?.textContent||node.textContent,filters:{...node.dataset}};});
 for(const [k,select] of s.inputs){const old=select.value,values=[...new Set(s.rows.map(x=>x.filters[k]).filter(Boolean))].sort(collator.compare);select.replaceChildren(new Option("Todos",""),...values.map(v=>new Option(v,v)));if(values.includes(old))select.value=old;}
 render(s);
}
function render(s){
 const q=s.query?.value||"",filters=s.inputs.map(([k,input])=>[k,input.value]),rows=filterRows(s.rows,q,filters,s.order?.value||""),p=pageOf(rows,s.page,matchMedia("(max-width:680px)").matches?(s.config.mobileSize||3):(s.config.size||6));s.page=p.page;
 const nodes=p.items.map(x=>x.node);s.host.replaceChildren(...(nodes.length?nodes:s.empty.length&&!s.rows.length?s.empty:[el("p","list-empty",s.config.empty||"No hay registros que coincidan.")]));
 s.count.textContent=p.total?p.start+"–"+p.end+" de "+p.total+(p.total!==s.rows.length?" coincidencias ("+s.rows.length+" en total)":""):"0 coincidencias";
 if(s.filterFold)s.filterFold.querySelector("summary").textContent="Filtros y ordenamiento"+(filters.some(([,v])=>v)||s.order?.value?" · activos":"");
 s.position.textContent="Página "+p.page+" de "+p.pages;s.prev.disabled=p.page===1;s.next.disabled=p.page===p.pages;s.pager.hidden=p.pages<=1;s.tools.hidden=!s.rows.length;
}
export function clearList(id){const host=document.getElementById(id),s=instances.get(host);if(!s)return;s.rows=[];s.empty=[];s.page=1;if(s.query)s.query.value="";s.inputs.forEach(([,x])=>{x.replaceChildren(new Option("Todos",""));});if(s.order)s.order.value="";host.replaceChildren();s.tools.hidden=s.pager.hidden=true;}
export function foldCard(card,key,filters={},sort=""){const first=card.querySelector("strong");if(!first)return card;const detail=el("details","admin-record"),summary=el("summary","admin-record-summary"),title=el("span","admin-record-title",first.textContent),status=card.querySelector("em");summary.append(title);const date=/^\d{4}-\d{2}-\d{2}$/.test(sort)?sort.split("-").reverse().join("/"):"";if(status||date)summary.append(el("small","admin-record-status",[status?.textContent,date].filter(Boolean).join(" · ")));detail.dataset.recordKey=String(key??"");detail.dataset.sort=sort||first.textContent;for(const [k,v] of Object.entries(filters))detail.dataset[k]=String(v??"");first.remove();detail.append(summary,card);return detail;}
if(typeof window!=="undefined")matchMedia("(max-width:680px)").addEventListener("change",()=>{for(const s of instances.values())if(s.rows.length)render(s);});
