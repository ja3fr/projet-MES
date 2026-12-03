/* Journal des arrêts — logique de la page (toutes les lignes).
   Les données viennent du petit serveur local (app.py) et de sa base SQLite. */
(function(){
const LINES=NOMS;
const LSKEY="arrets-kosme-sidel-v1";
const $=id=>document.getElementById(id);
const pad=n=>String(n).padStart(2,"0");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm=s=>String(s||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase();
const dayStr=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const nowLocal=()=>{const d=new Date();return dayStr(d)+"T"+pad(d.getHours())+":"+pad(d.getMinutes())};
const toDate=s=>{const [a,b]=s.split("T");const [y,m,d]=a.split("-").map(Number);const [h,mi]=(b||"00:00").split(":").map(Number);return new Date(y,m-1,d,h,mi)};
const addDay=day=>{const d=toDate(day+"T00:00");d.setDate(d.getDate()+1);return dayStr(d)};
const diff=(a,b)=>Math.max(0,Math.round((toDate(b)-toDate(a))/60000));
const minutes=it=>it.fin?diff(it.debut,it.fin):Math.max(0,Math.round((new Date()-toDate(it.debut))/60000));
const fmtMin=m=>{if(m==null)return"–";if(m<60)return m+" min";const h=Math.floor(m/60);return h+" h "+pad(m%60)};
const hhmm=s=>s?s.slice(11,16):"";
const frDate=d=>d?toDate(d.slice(0,10)+"T00:00").toLocaleDateString("fr-FR"):"";
const newId=()=>"a"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const shiftOf=s=>{const h=+s.slice(11,13);return h>=7&&h<14?"Matin":h>=14&&h<22?"Après-midi":"Nuit"};
/* Poste noté sur la fiche ; pour les arrêts plus anciens, il est déduit de l'heure de début */
const posteOf=i=>i.poste||shiftOf(i.debut);
/* Jour de la fiche : un arrêt à 2 h du poste de nuit appartient à la fiche de la veille */
const ficheDay=i=>{const d=i.debut.slice(0,10);return posteOf(i)==="Nuit"&&i.debut.slice(11,16)<"12:00"?addDays(d,-1):d};
/* Type d'arrêt affiché, et cause : micro ou macro selon la durée, sauf réduction de cadence choisie à la main */
const typeDe=i=>TYPES_ARRET.includes(i.typeArret)?i.typeArret:NON_CLASSE;
const causeSelon=m=>m>SEUIL_MACRO?MACRO:MICRO;
const causeDe=i=>i.nature==="cadence"?CADENCE:causeSelon(minutes(i));
/* Ce qu'affiche la fiche ; m = durée en minutes, null tant qu'elle n'est pas connue */
const causeAffichee=(cadence,m)=>cadence?CADENCE:m==null?"Selon la durée":causeSelon(m);
const lc=l=>LIGNE[l]||{col:"var(--muted)",soft:"var(--sunk)",sub:""};
const tagL=l=>`<span class="tag lt" style="--lc:${lc(l).col};--ls:${lc(l).soft}">${esc(l)}</span>`;

/* ---------- Stockage : base SQLite via le serveur local ---------- */
let items=new Map(), readOnly=false, loaded=false, busy=0;
async function api(method,url,body){
  const r=await fetch(url,{method,headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined});
  if(!r.ok)throw new Error("HTTP "+r.status);
  return r.json();
}
async function charger(){
  try{
    const r=await api("GET","/api/arrets");
    if(busy)return;
    const m=new Map();for(const it of r.arrets)m.set(it.id,it);
    items=m;loaded=true;
    /* Un serveur lancé avant la mise à jour oublierait le type et la cause */
    showNote(r.arrets.length&&!("typeArret" in r.arrets[0])?"Fermez la fenêtre noire « Journal des arrêts » puis relancez « Lancer le journal » : sinon le type et la cause des arrêts ne seront pas enregistrés.":"");
    refreshLists();render();
  }catch(e){showNote("Le journal ne répond pas. Vérifiez que la fenêtre noire « Journal des arrêts » est toujours ouverte, sinon relancez « Lancer le journal ».")}
}
/* Enregistre un arrêt ou une liste d'arrêts. En cas d'échec, on recharge la base pour ne pas
   afficher des arrêts qui n'y sont pas. */
async function save(it){
  const lot=Array.isArray(it)?it:[it];if(!lot.length)return true;
  for(const x of lot)items.set(x.id,x);render();busy++;
  let ok=true;
  try{await api("POST","/api/arrets",Array.isArray(it)?lot:it)}catch(e){ok=false;toast("Enregistrement impossible : le journal est-il toujours lancé ?")}
  busy--;if(!ok)charger();
  return ok;
}
async function removeItem(id){
  items.delete(id);render();busy++;
  try{await api("DELETE","/api/arrets/"+encodeURIComponent(id))}catch(e){toast("Suppression impossible, réessayez.");busy--;charger();return}
  busy--;
}
function showNote(t){const n=$("storeNote");n.textContent=t;n.hidden=!t}

/* ---------- État ---------- */
let jour=dayStr(new Date()), filtre="all", toastT=null;
function setJour(d){jour=d;$("jour").value=d;$("s-date").value=d}
setJour(jour);
/* Listes de suggestions : machines et problèmes déjà notés */
function refreshLists(){
  const uniq=a=>[...new Set(a.map(x=>String(x||"").trim()).filter(Boolean))].sort((x,y)=>x.localeCompare(y,"fr"));
  const opts=a=>a.map(m=>`<option value="${esc(m)}">`).join("");
  $("machines").innerHTML=opts(uniq(all().filter(i=>!fLigne||i.ligne===fLigne).map(i=>i.machine)));
  $("descsDl").innerHTML=opts(uniq(all().map(i=>i.desc)));
}
const lineButtons=(attr,allLabel)=>`<button type="button" data-${attr}="all" aria-pressed="true">${allLabel}</button>`+LINES.map(l=>`<button type="button" data-${attr}="${esc(l)}" aria-pressed="false">${esc(l)}</button>`).join("");
$("filters").innerHTML=lineButtons("f","Toutes");
function toast(t){const el=$("toast");el.textContent=t;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>el.hidden=true,2600)}
const all=()=>[...items.values()];
const ofDay=()=>all().filter(it=>it.debut&&ficheDay(it)===jour).sort((a,b)=>a.debut<b.debut?1:-1);
const openStop=l=>all().filter(it=>it.ligne===l&&!it.fin&&it.nature!=="cadence").sort((a,b)=>a.debut<b.debut?1:-1)[0];
const label=it=>it.code?it.code+" · "+(it.desc||""):(it.desc||it.machine||"Sans code");

/* ---------- Rendu ---------- */
let onglet="saisie";
/* Quitter une ligne de la fiche l'enregistre dès l'appui sur la souris : redessiner tout de suite
   remplacerait le bouton visé et son clic serait perdu. On attend donc que le bouton soit relâché. */
let appui=false, renduAttendu=false;
document.addEventListener("mousedown",e=>{appui=!!e.target.closest("button")},true);
document.addEventListener("mouseup",()=>setTimeout(()=>{appui=false;if(renduAttendu){renduAttendu=false;render()}},0),true);
function render(){
  if(appui){renduAttendu=true;return}
  renderLines();renderSheet();renderList();if(onglet==="analyse")renderAnalyse();
}
function renderLines(){
  const day=ofDay(), stoppees=LINES.filter(l=>openStop(l));
  /* Résumé dans le bandeau */
  const fl=$("fleet"), enMarche=LINES.length-stoppees.length;
  fl.className="fleet"+(stoppees.length?" alert":"");
  fl.innerHTML=!loaded?"":"<i></i>"+(stoppees.length?stoppees.length+" à l'arrêt · "+enMarche+" en marche":"Toutes les lignes en marche");
  $("lines").innerHTML=LINES.map(l=>{
    const op=openStop(l), its=day.filter(i=>i.ligne===l), tot=its.reduce((s,i)=>s+minutes(i),0);
    return `<article class="lcard${op?" is-stop":""}" style="--lc:${lc(l).col}">
      <div class="lhead"><div><div class="lname">${esc(l)}</div><div class="lsub">${esc(lc(l).sub)}</div></div>
        <span class="state ${op?"stop":"run"}">${op?"À l'arrêt":"En marche"}</span></div>
      ${op?`<div class="lopen">Arrêtée depuis <b class="mono">${hhmm(op.debut)}</b> · ${fmtMin(minutes(op))}${op.code||op.machine?" · "+esc(op.code||op.machine):""}</div>`:""}
      <div class="lstats"><div><b>${its.length}</b><span>arrêts</span></div><div><b>${fmtMin(tot)}</b><span>temps d'arrêt</span></div></div>
      ${op?`<button class="btn runbtn" type="button" data-act="restart" data-id="${op.id}">Ligne repartie</button>`
          :`<button class="btn stopbtn" type="button" data-act="start" data-l="${esc(l)}">Signaler un arrêt</button>`}
    </article>`}).join("");
}
function renderList(){
  const day=ofDay().filter(i=>filtre==="all"||i.ligne===filtre);
  const isToday=jour===dayStr(new Date());
  $("listTitle").textContent=isToday?"Arrêts de la journée":"Arrêts du "+toDate(jour+"T00:00").toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long"});
  if(!loaded){$("list").innerHTML=`<div class="empty">Chargement du journal…</div>`;return}
  if(!day.length){$("list").innerHTML=`<div class="empty">Aucun arrêt noté${filtre!=="all"?" sur "+esc(filtre):""} pour cette journée.<br>Utilisez « Signaler un arrêt » sur la ligne concernée, ou remplissez la fiche ci-dessus.</div>`;return}
  $("list").innerHTML=day.map(i=>`<div class="item" data-id="${i.id}">
    <span class="when">${hhmm(i.debut)} → ${i.fin?hhmm(i.fin):"…"}<small>${posteOf(i)}</small></span>
    <span class="what">
      <span>${tagL(i.ligne)}${!i.fin?'<span class="tag live">En cours</span>':""}<span class="tag type">${esc(typeDe(i))}</span><span class="tag cause">${esc(causeDe(i))}</span>${i.approx?'<span class="tag approx">Heure ≈ fiche</span>':""}</span>
      <span class="m">${i.code?`<code>${esc(i.code)}</code>`:""}${esc(i.desc||i.machine||"Sans code")}${i.desc&&i.machine?` <span class="muted">· ${esc(i.machine)}</span>`:""}</span>
      ${i.mode?`<span class="c"><b class="rc">Mode de défaut :</b> ${esc(i.mode)}</span>`:""}
      ${i.symptome?`<span class="c">${esc(i.symptome)}</span>`:""}
    </span>
    <span class="howlong">${fmtMin(minutes(i))}</span>
    <div class="item-actions"><button type="button" class="btn small ghost" data-a="edit">Modifier l'arrêt</button></div>
  </div>`).join("");
}

/* Le dernier arrêt noté avec ce code (import des fiches papier) */
const lastWithCode=k=>k?all().filter(i=>i.code&&codeKey(i.code)===k).sort((a,b)=>a.debut<b.debut?1:-1)[0]:null;
/* Le dernier arrêt noté avec ce problème : il donne le type, le code et la famille 5M */
const lastWithDesc=(d,sauf)=>{const n=norm(d).trim();return n?all().filter(i=>i.id!==sauf&&norm(i.desc).trim()===n).sort((a,b)=>a.debut<b.debut?1:-1)[0]:null};

/* ---------- Fiche de saisie : Machine, Date, Ligne, Poste, puis une ligne par arrêt ---------- */
const FICHE_KEY=LSKEY+"-fiche";
let fLigne="", fMachine="", fPoste=shiftOf(nowLocal()), garderFiche=false;
try{const f=JSON.parse(localStorage.getItem(FICHE_KEY)||"{}");if(NOMS.includes(f.ligne))fLigne=f.ligne;fMachine=f.machine||""}catch(e){}
$("s-ligne").innerHTML=`<option value="">Choisir la ligne…</option>`+NOMS.map(l=>`<option>${esc(l)}</option>`).join("");
function syncFiche(){
  $("s-ligne").value=fLigne;$("s-machine").value=fMachine;$("s-poste").value=fPoste;
  try{localStorage.setItem(FICHE_KEY,JSON.stringify({ligne:fLigne,machine:fMachine}))}catch(e){}
}
const memeMachine=i=>norm(i.machine).trim()===norm(fMachine).trim();
/* Machine vide = tous les arrêts de la ligne ; un arrêt encore sans machine reste visible pour la recevoir */
const visibleFiche=i=>!fMachine||!i.machine||memeMachine(i);
const ficheStops=()=>all().filter(i=>i.ligne===fLigne&&ficheDay(i)===jour&&posteOf(i)===fPoste);
const delBtn=`<button type="button" class="btn ghost small" data-del tabindex="-1" aria-label="Supprimer cet arrêt">×</button>`;
const champHeure=(f,v,nom)=>`<div class="hcell"><input type="text" data-f="${f}" value="${v}" maxlength="5" placeholder="HH:MM" autocomplete="off" aria-label="${nom}"><button type="button" data-now tabindex="-1" title="Mettre l'heure actuelle" aria-label="${nom} : mettre l'heure actuelle"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><path d="M8 4.6V8l2.3 1.5"/></svg></button></div>`;
function sheetRow(i){
  const type=i&&TYPES_ARRET.includes(i.typeArret)?i.typeArret:"", cad=!!i&&i.nature==="cadence";
  return `<tr${i?` data-id="${esc(i.id)}"`:' class="blank"'}>
    <td>${champHeure("debut",i?hhmm(i.debut):"","Début de l'arrêt")}</td>
    <td>${champHeure("fin",i&&i.fin?hhmm(i.fin):"","Fin d'arrêt")}</td>
    <td class="n" data-dur>${i?(i.fin?fmtMin(minutes(i)):"En cours"):"–"}</td>
    <td><select data-f="typeArret" required aria-label="Type d'arrêt"><option value="">Choisir…</option>${TYPES_ARRET.map(t=>`<option${t===type?" selected":""}>${esc(t)}</option>`).join("")}</select></td>
    <td class="cause"><span data-cause>${esc(causeAffichee(cad,i&&i.fin?minutes(i):null))}</span>
      <label><input type="checkbox" data-f="nature"${cad?" checked":""}>Cadence réduite</label></td>
    <td><input type="text" data-f="desc" list="descsDl" value="${esc(i?i.desc:"")}" placeholder="${i?esc(i.code||"À préciser"):"Ex. panne robot, nettoyage"}" autocomplete="off" aria-label="Défaillance ou fonctionnement"></td>
    <td><input type="text" data-f="mode" value="${esc(i?i.mode:"")}" autocomplete="off" aria-label="Mode de défaut s'il y a une intervention technique"></td>
    <td>${i?delBtn:""}</td>
  </tr>`;
}
function renderSheetMeta(){
  if(!fLigne){$("sheetMeta").textContent="";return}
  const f=ficheStops(), vus=f.filter(visibleFiche), autres=f.length-vus.length, tot=vus.reduce((s,i)=>s+minutes(i),0);
  $("sheetMeta").textContent=`${vus.length} arrêt${vus.length>1?"s":""} · ${fmtMin(tot)}`+(autres?` · ${autres} autre${autres>1?"s":""} sur cette ligne (autres machines : videz « Machine » pour tout voir)`:"");
}
/* On ne redessine pas le tableau pendant qu'on y écrit, ni tant qu'une erreur attend d'être corrigée :
   on perdrait la case en cours ou l'heure à corriger. Changer de fiche, lui, redessine toujours. */
const sheetEditing=()=>$("sheetBody").contains(document.activeElement)||!!$("sheetBody").querySelector("input.bad,tr.bad,tr.attente");
let ficheAffichee="";
function renderSheet(force){
  renderSheetMeta();
  const body=$("sheetBody"), fiche=[jour,fLigne,fPoste,fMachine].join("|");
  if(garderFiche||(!force&&fiche===ficheAffichee&&sheetEditing()))return;
  ficheAffichee=fiche;$("sheetErr").textContent="";
  if(!fLigne){body.innerHTML=`<tr><td colspan="6" class="empty">Choisissez la ligne pour remplir la fiche.</td></tr>`;return}
  const blanche=body.querySelector("tr.blank"), brouillon=blanche&&readRow(blanche);
  body.innerHTML=ficheStops().filter(visibleFiche).sort((a,b)=>a.debut<b.debut?-1:1).map(i=>sheetRow(i)).join("")+sheetRow(null);
  if(brouillon){const tr=body.querySelector("tr.blank");for(const f in brouillon){const el=tr.querySelector(`[data-f=${f}]`);if(el.type==="checkbox")el.checked=!!brouillon[f];else el.value=brouillon[f]}updateRowDur(tr)}
}
/* Les cases telles qu'elles sont écrites */
function readRow(tr){const r={};tr.querySelectorAll("[data-f]").forEach(el=>r[el.dataset.f]=el.type==="checkbox"?(el.checked?"cadence":""):el.value.trim());return r}
/* Les mêmes, avec les heures au format HH:MM ("" si vide ou impossible) */
function readTimes(tr){const r=readRow(tr);r.debut=normTime(r.debut);r.fin=normTime(r.fin);return r}
const heureFausse=el=>!!el.value.trim()&&!normTime(el.value);
/* Les heures tapées, en dates complètes. Poste de nuit : avant midi, c'est déjà le lendemain ;
   une fin plus tôt que le début tombe le jour suivant. */
function rowTimes(r){
  const d=fPoste==="Nuit"&&r.debut<"12:00"?addDays(jour,1):jour;
  return {debut:d+"T"+r.debut,fin:r.fin?(r.fin<r.debut?addDays(d,1):d)+"T"+r.fin:null};
}
function updateRowDur(tr){
  const r=readTimes(tr), c=tr.querySelector("[data-dur]"), t=r.debut&&r.fin?rowTimes(r):null, m=t?diff(t.debut,t.fin):null;
  c.classList.toggle("long",m>720);
  c.textContent=!r.debut?"–":m==null?"En cours":fmtMin(m);
  tr.querySelector("[data-cause]").textContent=causeAffichee(!!r.nature,m);
}
/* Enregistre la ligne du tableau si elle a changé. Renvoie false s'il manque l'heure de début. */
function commitRow(tr){
  const brut=readRow(tr), r=readTimes(tr), prev=tr.dataset.id&&items.get(tr.dataset.id), vide=!brut.debut&&!brut.fin&&!r.desc&&!r.mode;
  const heures=[...tr.querySelectorAll("[data-f=debut],[data-f=fin]")];
  tr.classList.remove("bad","attente");$("sheetErr").textContent="";$("s-machine").classList.remove("bad");
  heures.forEach(el=>el.classList.toggle("bad",heureFausse(el)));
  if(heures.some(heureFausse)){
    $("sheetErr").textContent="Heure impossible : écrivez par exemple 8, 830, 14h ou 14:30. Cette ligne n'est pas enregistrée.";
    return false;
  }
  heures.forEach(el=>el.value=r[el.dataset.f]);
  if(!r.debut){
    if(!prev&&vide)return true;
    tr.classList.add("bad");$("sheetErr").textContent="Indiquez l'heure de début de l'arrêt : cette ligne n'est pas enregistrée.";
    return false;
  }
  /* Le diagramme des machines a besoin de la machine : la ligne attend qu'elle soit indiquée */
  if(!prev&&!fMachine){
    tr.classList.add("attente");$("s-machine").classList.add("bad");
    $("sheetErr").textContent="Indiquez la machine en haut de la fiche : cette ligne sera alors enregistrée.";
    return false;
  }
  const t=rowTimes(r), machine=prev?(prev.machine||fMachine):fMachine;
  if(prev&&prev.debut===t.debut&&(prev.fin||null)===t.fin&&prev.desc===r.desc&&(prev.mode||"")===r.mode&&(prev.typeArret||"")===r.typeArret&&(prev.nature||"")===r.nature&&prev.machine===machine)return true;
  const change=!prev||norm(prev.desc).trim()!==norm(r.desc).trim(), modele=change?lastWithDesc(r.desc,prev&&prev.id):null;
  const it={...(prev||{id:tr.dataset.id||newId(),section:"",typeS:"",typeG:"",categorie:"",reception:null,symptome:"",cause:"",action:"",technicien:""}),
    ligne:fLigne,poste:fPoste,machine,...t,desc:r.desc,mode:r.mode,typeArret:r.typeArret,nature:r.nature,
    /* Nouveau problème : le code de l'ancien ne s'y applique plus */
    ...(change?{code:modele?modele.code:""}:{}),maj:new Date().toISOString()};
  if(prev&&prev.approx&&(t.debut!==prev.debut||t.fin!==prev.fin))delete it.approx;
  if(!tr.dataset.id){
    tr.dataset.id=it.id;tr.classList.remove("blank");tr.lastElementChild.innerHTML=delBtn;
    tr.querySelector("[data-f=desc]").placeholder="À préciser";
    tr.parentNode.insertAdjacentHTML("beforeend",sheetRow(null));
  }
  garderFiche=true;
  save(it).then(ok=>{if(ok){refreshLists();toast(prev?"Arrêt mis à jour":"Arrêt enregistré")}});
  garderFiche=false;
  return true;
}
const sb=$("sheetBody");
const estHeure=el=>el.dataset.f==="debut"||el.dataset.f==="fin";
sb.addEventListener("input",e=>{
  if(estHeure(e.target))e.target.classList.remove("bad");
  if(estHeure(e.target)||e.target.type==="checkbox")updateRowDur(e.target.closest("tr"));
});
/* Un problème déjà noté reprend son type d'arrêt */
sb.addEventListener("change",e=>{
  /* « 830 » s'affiche « 08:30 » dès qu'on quitte la case ; une heure impossible reste visible pour être corrigée */
  if(estHeure(e.target)){const n=normTime(e.target.value);if(n)e.target.value=n;e.target.classList.toggle("bad",heureFausse(e.target));return}
  /* Le type d'arrêt et la réduction de cadence d'un arrêt déjà noté s'enregistrent dès le choix */
  if(e.target.tagName==="SELECT"||e.target.type==="checkbox"){if(e.target.closest("tr").dataset.id)commitRow(e.target.closest("tr"));return}
  if(e.target.dataset.f!=="desc")return;
  const tr=e.target.closest("tr"), p=lastWithDesc(e.target.value,tr.dataset.id);
  if(p&&TYPES_ARRET.includes(p.typeArret))tr.querySelector("[data-f=typeArret]").value=p.typeArret;
});
sb.addEventListener("focusout",e=>{
  const tr=e.target.closest("tr");if(!tr||(e.relatedTarget&&tr.contains(e.relatedTarget)))return;
  commitRow(tr);
  if(!e.relatedTarget||!sb.contains(e.relatedTarget))setTimeout(()=>renderSheet(),0);
});
sb.addEventListener("keydown",e=>{
  const tr=e.target.closest("tr");if(!tr)return;
  /* Entrée, ou Tab en fin de dernière ligne : on enregistre et on passe à la ligne suivante */
  const finBlanche=e.key==="Tab"&&!e.shiftKey&&e.target.dataset.f==="mode"&&tr.classList.contains("blank")&&readTimes(tr).debut;
  if((e.key==="Enter"&&e.target.tagName==="INPUT")||finBlanche){
    e.preventDefault();
    if(commitRow(tr)&&tr.nextElementSibling)tr.nextElementSibling.querySelector("[data-f=debut]").focus();
  }
});
sb.addEventListener("click",async e=>{
  const n=e.target.closest("[data-now]");
  if(n){const el=n.previousElementSibling;el.value=hhmm(nowLocal());el.classList.remove("bad");updateRowDur(n.closest("tr"));el.focus();return}
  const b=e.target.closest("[data-del]");if(!b)return;
  const id=b.closest("tr").dataset.id;
  if(!confirm("Supprimer cet arrêt du journal ?"))return;
  b.closest("tr").remove();await removeItem(id);refreshLists();toast("Arrêt supprimé");
});
$("s-machine").addEventListener("change",()=>{
  fMachine=$("s-machine").value.trim();$("s-machine").classList.remove("bad");syncFiche();
  /* Un arrêt signalé sans machine la reçoit ; une ligne qui attendait la machine s'enregistre */
  if(fMachine)ficheStops().filter(i=>!i.fin&&!i.machine).forEach(i=>save({...i,machine:fMachine,maj:new Date().toISOString()}));
  renderSheet(true);
  const vide=sb.querySelector("tr.blank");
  if(fMachine&&vide&&readTimes(vide).debut){commitRow(vide);renderSheet(true)}
});
$("s-ligne").addEventListener("change",()=>{fLigne=$("s-ligne").value;syncFiche();refreshLists();renderSheet(true)});
$("s-poste").addEventListener("change",()=>{fPoste=$("s-poste").value;renderSheet(true)});
$("s-date").addEventListener("change",()=>{if($("s-date").value){setJour($("s-date").value);render()}else $("s-date").value=jour});
$("s-today").addEventListener("click",()=>{setJour(dayStr(new Date()));render()});
/* Ouvre la fiche où se trouve cet arrêt et place le curseur sur la case demandée */
function showInSheet(it,champ){
  fLigne=it.ligne;fPoste=posteOf(it);setJour(ficheDay(it));
  if(fMachine&&it.machine&&!memeMachine(it))fMachine="";
  syncFiche();refreshLists();render();renderSheet(true);
  const c=sb.querySelector(`tr[data-id="${CSS.escape(it.id)}"] [data-f=${champ}]`);
  if(c){c.closest("tr").scrollIntoView({behavior:"smooth",block:"center"});c.focus({preventScroll:true})}
}

/* ---------- Actions rapides ---------- */
$("lines").addEventListener("click",async e=>{
  const b=e.target.closest("button");if(!b)return;
  if(readOnly){toast("Lecture seule");return}
  if(b.dataset.act==="start"){
    const n=nowLocal(), l=b.dataset.l;
    const it={id:newId(),ligne:l,poste:shiftOf(n),code:"",desc:"",mode:"",typeArret:"",nature:"",categorie:"",section:"",typeG:"",typeS:"",machine:l===fLigne?fMachine:"",
      debut:n,reception:null,fin:null,symptome:"",cause:"",action:"",technicien:"",maj:new Date().toISOString()};
    await save(it);showInSheet(it,"typeArret");
    /* Sans machine, on la demande tout de suite */
    if(!it.machine){$("s-machine").focus();toast("Arrêt "+l+" démarré à "+hhmm(n)+" : indiquez la machine")}
    else toast("Arrêt "+l+" démarré à "+hhmm(n)+" : indiquez le type d'arrêt");
  }else if(b.dataset.act==="restart"){
    const it=items.get(b.dataset.id);if(!it)return;
    const up={...it,fin:nowLocal(),maj:new Date().toISOString()};
    await save(up);showInSheet(up,up.typeArret?"mode":"typeArret");toast(it.ligne+" repartie · "+fmtMin(minutes(up))+" d'arrêt");
  }
});
$("list").addEventListener("click",e=>{
  const b=e.target.closest("button[data-a=edit]");if(!b)return;
  const it=items.get(b.closest(".item").dataset.id);if(it)showInSheet(it,"debut");
});
$("filters").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;filtre=b.dataset.f;document.querySelectorAll("#filters button").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));renderList()});
$("jour").addEventListener("change",()=>{if($("jour").value){setJour($("jour").value);render()}});

/* ---------- Onglets ---------- */
const TABS=["saisie","analyse"];
function setTab(t){
  onglet=t;
  for(const x of TABS){$("tab-"+x).hidden=x!==t;$("t-"+x).setAttribute("aria-selected",String(x===t))}
  try{localStorage.setItem(LSKEY+"-onglet",t)}catch(e){}
  if(t==="analyse"){niveauNeuf=0;renderAnalyse();niveauNeuf=-1}
}
for(const x of TABS)$("t-"+x).addEventListener("click",()=>setTab(x));

/* ---------- Analyse : du plus large au plus précis. Ligne, machine, type d'arrêt, cause, puis description.
   Chaque clic ouvre le diagramme suivant, limité à ce qu'on vient de choisir. ---------- */
let periode="tout", choix=[null,null,null,null];
function addDays(day,n){const d=toDate(day+"T00:00");d.setDate(d.getDate()+n);return dayStr(d)}
function periodStops(){
  if(periode==="tout")return all();
  const a=periode==="jour"?jour:addDays(jour,-(+periode-1));
  return all().filter(i=>{const d=ficheDay(i);return d>=a&&d<=jour});
}
const machineDe=i=>norm(i.machine).trim();
const NIVEAUX=[
  {de:i=>i.ligne, base:()=>NOMS, titre:()=>"Temps d'arrêt par ligne", aide:"Cliquez sur une ligne pour voir ses machines."},
  {de:machineDe, base:()=>[], nom:i=>String(i.machine||"").trim()||"Machine non précisée", titre:n=>"Machines de "+n[0], aide:"Cliquez sur une machine pour voir ses types d'arrêt."},
  {de:typeDe, base:()=>TYPES_ARRET, titre:n=>"Types d'arrêt · "+n[1], aide:"Cliquez sur un type pour voir ses causes."},
  {de:causeDe, base:()=>CAUSES, titre:n=>"Causes · "+n[2], aide:"Cliquez sur une cause pour voir ce qui s'est passé."},
  {de:i=>norm(i.desc||i.code).trim(), base:()=>[], nom:i=>String(i.desc||i.code||"").trim()||"Sans description", titre:n=>"Descriptions · "+n[3], aide:""}];
/* Les barres d'un niveau, de la plus longue à la plus courte */
function grouper(stops,niv){
  const g=new Map(niv.base().map(k=>[k,{key:k,nom:k,t:0,n:0}]));
  for(const i of stops){
    const k=niv.de(i);
    if(!g.has(k))g.set(k,{key:k,nom:niv.nom?niv.nom(i):k,t:0,n:0});
    const r=g.get(k);r.t+=minutes(i);r.n++;
    /* Le mode de défaut explique la description : on garde chaque mode différent */
    if(i.mode&&i.mode.trim())(r.modes=r.modes||new Set()).add(i.mode.trim());
  }
  return [...g.values()].sort((a,b)=>b.t-a.t||b.n-a.n);
}
function barre(r,n,tot,max,sel,col){
  const pct=tot?Math.round(r.t/tot*100):0, larg=max?r.t/max*100:0, nb=r.n+" arrêt"+(r.n>1?"s":"");
  const modes=n===NIVEAUX.length-1&&r.modes?[...r.modes].join(" · "):"";
  const cliquable=n<NIVEAUX.length-1&&r.n>0, tip=`${r.nom}\n${fmtMin(r.t)} · ${pct} % du temps · ${nb}${modes?"\nMode de défaut : "+modes:""}`;
  const cls="bar"+(sel===r.key?" on":"")+(sel&&sel!==r.key?" off":"")+(r.n?"":" zero");
  const hauteur=r.t?`max(2px,calc(var(--h)*${larg/100}))`:"0";
  const dedans=`<span class="bar-piste">
      <span class="bar-val"><b>${fmtMin(r.t)}</b><small>${pct} %</small></span>
      <i style="height:${hauteur};background:${col(r.key)}"></i>
    </span>
    <span class="bar-nom">${esc(r.nom)}</span>
    <span class="bar-nb">${nb}</span>${modes?`
    <span class="bar-mode">${esc(modes)}</span>`:""}`;
  return cliquable
    ?`<button type="button" class="${cls}" data-niv="${n}" data-key="${esc(r.key)}" aria-pressed="${sel===r.key}" data-tip="${esc(tip)}">${dedans}</button>`
    :`<div class="${cls}" data-tip="${esc(tip)}">${dedans}</div>`;
}
let niveauNeuf=-1;
function renderAnalyse(){
  const stops=periodStops(), act=document.activeElement, focus=act&&act.dataset&&act.dataset.niv?[act.dataset.niv,act.dataset.key]:null;
  const totalPeriode=stops.reduce((s,i)=>s+minutes(i),0);
  const quand=periode==="tout"?"Toute la période":periode==="jour"?toDate(jour+"T00:00").toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long"}):"Du "+frDate(addDays(jour,-(+periode-1)))+" au "+frDate(jour);
  $("periodText").innerHTML=`<span class="quand">${quand}</span><span class="stat"><b>${stops.length}</b> arrêt${stops.length>1?"s":""}</span><span class="stat"><b>${fmtMin(totalPeriode)}</b> d'arrêt</span>`;
  $("jourBox").hidden=periode==="tout";
  if(!loaded){$("drill").innerHTML=`<div class="panel empty">Chargement du journal…</div>`;$("fil").innerHTML="";return}
  if(!stops.length){choix=choix.map(()=>null);$("drill").innerHTML=`<div class="panel empty">Aucun arrêt sur cette période.</div>`;$("fil").innerHTML="";return}
  const noms=[], panels=[];
  let sous=stops;
  for(let n=0;n<NIVEAUX.length;n++){
    const rows=grouper(sous,NIVEAUX[n]), tot=rows.reduce((s,r)=>s+r.t,0), max=Math.max(...rows.map(r=>r.t));
    /* Un choix qui n'existe plus sur la période (ou après modification) est oublié, avec ceux qui en dépendent */
    let sel=n<choix.length?choix[n]:null;
    const trouve=sel?rows.find(r=>r.key===sel&&r.n):null;
    if(sel&&!trouve){for(let k=n;k<choix.length;k++)choix[k]=null;sel=null}
    const col=n===0?k=>lc(k).col:()=>lc(choix[0]).col;
    panels.push(`<section class="panel${n===niveauNeuf?" neuf":""}" data-panel="${n}" aria-label="${esc(NIVEAUX[n].titre(noms))}">
      <div class="etape">
        <span class="num" aria-hidden="true">${n+1}</span>
        <div class="etape-txt"><h2>${esc(NIVEAUX[n].titre(noms))}</h2>${!sel&&NIVEAUX[n].aide?`<div class="hint">${esc(NIVEAUX[n].aide)}</div>`:""}</div>
        <div class="total"><b>${fmtMin(tot)}</b><small>au total</small></div>
      </div>
      <div class="bars">${rows.map(r=>barre(r,n,tot,max,sel,col)).join("")}</div>
    </section>`);
    if(!sel)break;
    noms.push(trouve.nom);
    sous=sous.filter(i=>NIVEAUX[n].de(i)===sel);
  }
  $("drill").innerHTML=panels.join("");
  tip.hidden=true;
  $("fil").innerHTML=noms.length?`<button type="button" data-fil="0">Toutes les lignes</button>`+noms.map((x,k)=>`<span aria-hidden="true">›</span>`+(k<noms.length-1?`<button type="button" data-fil="${k+1}">${esc(x)}</button>`:`<b>${esc(x)}</b>`)).join(""):"";
  if(focus){const el=[...$("drill").querySelectorAll("button[data-niv]")].find(b=>b.dataset.niv===focus[0]&&b.dataset.key===focus[1]);if(el)el.focus({preventScroll:true})}
}
$("drill").addEventListener("click",e=>{
  const b=e.target.closest("button[data-niv]");if(!b)return;
  const n=+b.dataset.niv, deja=choix[n]===b.dataset.key;
  for(let k=n;k<choix.length;k++)choix[k]=null;
  if(!deja)choix[n]=b.dataset.key;
  niveauNeuf=deja?-1:n+1;renderAnalyse();niveauNeuf=-1;
  /* Le nouveau diagramme est amené à l'écran s'il n'y est pas */
  const p=!deja&&$("drill").querySelector(`[data-panel="${n+1}"]`);
  if(p)p.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth",block:"nearest"});
});
$("fil").addEventListener("click",e=>{
  const b=e.target.closest("button[data-fil]");if(!b)return;
  for(let k=+b.dataset.fil;k<choix.length;k++)choix[k]=null;
  renderAnalyse();
});
$("perFilters").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;periode=b.dataset.p;document.querySelectorAll("#perFilters button").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));renderAnalyse()});

/* ---------- Bulles d'information sur les diagrammes ---------- */
const tip=$("tip");
function showTip(el,x,y){tip.textContent=el.getAttribute("data-tip");tip.hidden=false;
  const r=tip.getBoundingClientRect();let L=x+14,T=y+14;if(L+r.width>innerWidth-8)L=x-r.width-14;if(T+r.height>innerHeight-8)T=y-r.height-14;tip.style.left=L+"px";tip.style.top=T+"px"}
document.addEventListener("mousemove",e=>{const el=e.target.closest&&e.target.closest("[data-tip]");if(el)showTip(el,e.clientX,e.clientY);else tip.hidden=true});
document.addEventListener("click",e=>{const el=e.target.closest&&e.target.closest("[data-tip]");if(el&&el.isConnected)showTip(el,e.clientX,e.clientY)});

/* ---------- Rapport et export ---------- */
function report(){
  const day=ofDay().slice().reverse();
  const parts=["Arrêts des lignes – "+toDate(jour+"T00:00").toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"}),""];
  for(const l of LINES){
    const its=day.filter(i=>i.ligne===l);if(!its.length)continue;
    const tot=its.reduce((s,i)=>s+minutes(i),0);
    parts.push(`${l.toUpperCase()} : ${its.length} arrêt(s), ${fmtMin(tot)} au total`);
    for(const i of its)parts.push(`• ${hhmm(i.debut)}–${i.fin?hhmm(i.fin):"en cours"} (${fmtMin(minutes(i))}) ${i.machine||"Machine non précisée"} · ${typeDe(i)} · ${causeDe(i)}${i.desc?" – "+i.desc:""}${i.mode?"\n  Mode de défaut : "+i.mode:""}`);
    parts.push("");
  }
  if(parts.length===2)parts.push("Aucun arrêt noté.");
  return parts.join("\n").trim();
}
function csv(rows){
  const cols=["Date","Poste","Ligne","Machine","Début de l'arrêt","Fin d'arrêt","Durée (min)","Type d'arrêt","Cause de l'arrêt","Défaillance / fonctionnement","Mode de défaut","Code arrêt","Ce qui s'est passé"];
  const q=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
  const data=rows.map(i=>[i.debut.slice(0,10),posteOf(i),i.ligne,i.machine,hhmm(i.debut),i.fin?hhmm(i.fin):"en cours",minutes(i),typeDe(i),causeDe(i),i.desc,i.mode,i.code,i.symptome]);
  return "﻿"+[cols,...data].map(r=>r.map(q).join(";")).join("\r\n");
}
async function copy(text,ok){
  try{await navigator.clipboard.writeText(text);toast(ok)}
  catch(e){const t=document.createElement("textarea");t.value=text;t.style.position="fixed";t.style.opacity="0";document.body.appendChild(t);t.select();
    let done=false;try{done=document.execCommand("copy")}catch(_){}t.remove();toast(done?ok:"Copie refusée par le navigateur")}
}
$("copyReport").addEventListener("click",()=>copy(report(),"Rapport copié : collez-le dans un message ou un mail"));
$("exportCsv").addEventListener("click",()=>{
  const rows=ofDay().filter(i=>filtre==="all"||i.ligne===filtre).reverse();
  if(!rows.length){toast("Aucun arrêt à exporter pour cette sélection");return}
  const blob=new Blob([csv(rows)],{type:"text/csv;charset=utf-8"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);
  a.download="arrets_"+(filtre==="all"?"lignes":norm(filtre).replace(/\W/g,""))+"_"+jour+".csv";
  document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
  toast("Fichier CSV enregistré dans vos Téléchargements");
});

/* ---------- Import d'une fiche papier (lignes préparées par Claude depuis une photo) ---------- */
let impRows=[];
function impPromptText(){
  const parCode=new Map();for(const i of all())if(i.code)parCode.set(codeKey(i.code),i);
  const liste=[...parCode.values()].slice(0,400).map(i=>`${codeKey(i.code)} = ${i.desc||i.machine||""} (${i.ligne})`).join("\n");
  return `Voici la photo d'une fiche de suivi des arrêts de l'usine SBC.
${liste?"Codes d'arrêt déjà utilisés dans le journal :\n"+liste:"Les codes d'arrêt sont écrits sur la fiche."}
Lis chaque arrêt de la fiche (colonnes « Code Arrêt », « Début Arrêt », « Démarrage » et « Durée Total d'arrêt ») et réponds UNIQUEMENT par des lignes au format :
Ligne;Date;Début;Durée;Code;Remarque

Règles :
- Ligne : le nom écrit sur la fiche (${NOMS.join(", ")}).
- Date : AAAA-MM-JJ. Si la date n'est pas écrite, mets ${jour}.
- Début : l'heure exacte si « Début Arrêt » est remplie (HH:MM). Sinon, l'heure du début de la tranche horaire où l'arrêt est écrit (ex. 08:00). Si plusieurs arrêts sont dans la même tranche, le deuxième commence à la fin du premier.
- Durée : en minutes, nombre entier.
- Code : tel qu'il est écrit sur la fiche (vide s'il n'y en a pas). Si l'écriture est douteuse, mets le code le plus probable et écris « à vérifier : … » dans Remarque.
- Remarque : ce qui est écrit à côté du code ou la description de l'arrêt (ex. entrée préforme), sinon laisse vide.
Une ligne par arrêt, sans titre, sans texte avant ni après.`;
}
function normLine(v){const n=norm(v).replace(/[^a-z0-9]/g,"");
  if(n.startsWith("kos"))return"Kosme";if(n.startsWith("sid"))return"Sidel";if(n.startsWith("elo"))return"Elopak";
  if(n.startsWith("com"))return"Combi";if(n.startsWith("a3")||n.startsWith("tetra"))return"A3 Speed";return""}
/* Comprend 8, 14h, 830, 1430, 8:30, 8h30, 8.30, 8 30 ; renvoie HH:MM, ou "" si ce n'est pas une heure */
function normTime(v){
  const t=String(v).trim(), m=t.match(/^(\d{1,2})\s*[:hH.,\s]\s*(\d{0,2})$/)||t.match(/^(\d{1,2})()$/)||t.match(/^(\d{1,2})(\d{2})$/);
  if(!m)return"";
  const h=+m[1],mi=m[2]?+m[2]:0;if(h>23||mi>59)return"";
  return pad(h)+":"+pad(mi);
}
function parseImport(text){
  const out=[];
  for(const raw of text.split(/\r?\n/)){
    const line=raw.trim();if(!line||line.startsWith("```")||/^ligne\s*[;\t]/i.test(line))continue;
    const f=line.split(/[;\t]/).map(x=>x.trim());
    const r={raw:line,ok:false,msg:""};
    r.ligne=normLine(f[0]||"");r.date=(f[1]||"").match(/^\d{4}-\d{2}-\d{2}$/)?f[1]:"";r.heure=normTime(f[2]||"");
    r.duree=parseInt(String(f[3]||"").replace(/[^\d]/g,""),10);r.code=(f[4]||"").toUpperCase().replace(/\s/g,"");r.rem=f.slice(5).join(" ").trim();
    /* Un code déjà utilisé reprend le problème, la machine et le type d'arrêt du dernier arrêt noté avec lui */
    const p=lastWithCode(r.code);
    if(!r.ligne&&p)r.ligne=p.ligne;
    r.desc=p?p.desc||"":r.rem;r.machine=p?p.machine||"":"";r.typeArret=p&&TYPES_ARRET.includes(p.typeArret)?p.typeArret:"";
    if(!r.ligne)r.msg="Ligne inconnue ("+NOMS.join(", ")+")";
    else if(!r.date)r.msg="Date illisible (AAAA-MM-JJ)";
    else if(!r.heure)r.msg="Heure illisible";
    else if(!(r.duree>0&&r.duree<1440))r.msg="Durée illisible";
    else if(!r.code&&!r.rem)r.msg="Ni code ni remarque";
    else{
      r.debut=r.date+"T"+r.heure;const end=new Date(toDate(r.debut).getTime()+r.duree*60000);
      r.fin=dayStr(end)+"T"+pad(end.getHours())+":"+pad(end.getMinutes());
      const same=i=>i.ligne===r.ligne&&i.debut===r.debut&&codeKey(i.code)===r.code&&(r.code||i.desc===r.desc);
      const dejaJournal=all().some(same);
      r.dup=dejaJournal||out.some(o=>o.ok&&same(o));
      r.ok=!r.dup;r.msg=dejaJournal?"Déjà dans le journal":r.dup?"En double dans la liste":"Prêt";
    }
    out.push(r);
  }
  return out;
}
function renderImport(){
  if(!impRows.length){$("impPreview").innerHTML='<div class="empty">Aucune ligne reconnue. Collez les lignes de Claude au format indiqué.</div>';$("impGo").hidden=true;return}
  const n=impRows.filter(r=>r.ok).length;
  $("impPreview").innerHTML=`<div class="tbl"><table><thead><tr><th>Ligne</th><th>Date</th><th>Début</th><th>Durée</th><th>Code</th><th>Remarque</th><th>État</th></tr></thead><tbody>${impRows.map(r=>`<tr>
    <td>${esc(r.ligne||"?")}</td><td>${esc(r.date||"?")}</td><td class="n">${esc(r.heure||"?")}</td><td class="n">${r.duree>0?fmtMin(r.duree):"?"}</td>
    <td>${esc(r.code)}${r.code&&r.desc?" · "+esc(r.desc):""}</td><td>${esc(r.rem)}</td>
    <td class="${r.ok?"imp-ok":r.dup?"imp-dup":"imp-ko"}">${esc(r.msg)}</td></tr>`).join("")}</tbody></table></div>
    <p class="hint">${n} arrêt${n>1?"s":""} prêt${n>1?"s":""} à importer. Les lignes en rouge ne seront pas importées : corrigez-les dans la zone de texte puis appuyez à nouveau sur « Vérifier ».</p>`;
  $("impGo").hidden=!n;$("impGo").textContent="Importer "+n+" arrêt"+(n>1?"s":"");
}
$("impOpen").addEventListener("click",()=>{$("impPanel").hidden=false;$("impPanel").scrollIntoView({behavior:"smooth",block:"start"})});
$("impClose").addEventListener("click",()=>{$("impPanel").hidden=true});
$("impPrompt").addEventListener("click",()=>copy(impPromptText(),"Consigne copiée : collez-la dans Claude avec la photo de la fiche"));
$("impCheck").addEventListener("click",()=>{impRows=parseImport($("impText").value);renderImport()});
$("impGo").addEventListener("click",async()=>{
  const ok=impRows.filter(r=>r.ok);if(!ok.length)return;
  $("impGo").disabled=true;
  const done=await save(ok.map(r=>({id:newId(),ligne:r.ligne,code:r.code,desc:r.desc,section:"",typeG:"",typeS:"",categorie:"",typeArret:r.typeArret,nature:"",machine:r.machine,
      debut:r.debut,reception:null,fin:r.fin,mode:"",symptome:r.rem?"Fiche : "+r.rem:"",cause:"",action:"",technicien:"",approx:true,maj:new Date().toISOString()})));
  $("impGo").disabled=false;
  if(!done)return;
  setJour(ok[0].date);
  $("impText").value="";impRows=[];$("impPreview").innerHTML="";$("impGo").hidden=true;$("impPanel").hidden=true;
  render();toast(ok.length+" arrêt"+(ok.length>1?"s":"")+" importé"+(ok.length>1?"s":"")+". Complétez les types d'arrêt.");
});

/* ---------- Démarrage ---------- */
syncFiche();renderSheet(true);
/* Onglet d'ouverture : adresse …/#analyse, sinon le dernier onglet utilisé */
try{const h=location.hash.slice(1),t=TABS.includes(h)?h:localStorage.getItem(LSKEY+"-onglet");if(TABS.includes(t)&&t!=="saisie")setTab(t)}catch(e){}
charger();
setInterval(()=>{if(!document.hidden&&!sheetEditing())charger()},60000);
setInterval(()=>{renderLines();renderSheetMeta();if(ofDay().some(i=>!i.fin))renderList()},30000);
})();
