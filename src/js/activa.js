// ===== VASTE ACTIVA =====

// ===== TOPBAR NAVIGATIE =====
var _navGroepMap = {
  verkoop:'facturen', inkoop:'facturen',
  bank:'financieel', grootboek:'financieel', regels:'financieel',
  memoriaal:'financieel', vasteactiva:'financieel',
  mutaties:'rapportages', openposten:'rapportages',
  balans:'rapportages', pl:'rapportages', btwaangifte:'rapportages',
};

var _tabGroepen = {
  dashboard: null,
  facturen: ['verkoop','inkoop'],
  financieel: ['bank','grootboek','regels','memoriaal','vasteactiva'],
  rapportages: ['mutaties','openposten','balans','pl','btwaangifte','jaaropgave','kassaoverzicht'],
};

function navTo(pagina){
  // Sluit alle dropdowns
  sluitAllDrops();
  // Activeer pagina
  showPage(pagina);
  // Update tab highlighting
  updateNavState(pagina);
}

function updateNavState(pagina){
  // Reset alle tabs
  document.querySelectorAll('.nav-tab').forEach(t=>t.classList.remove('active','has-active'));
  // Reset dropdown items
  document.querySelectorAll('.nav-dropdown-item').forEach(t=>t.classList.remove('active'));

  if(pagina==='dashboard'){
    document.getElementById('nav-tab-dashboard')?.classList.add('active');
    return;
  }
  const groep = _navGroepMap[pagina];
  if(groep){
    document.getElementById('nav-tab-'+groep)?.classList.add('has-active');
    document.getElementById('nav-item-'+pagina)?.classList.add('active');
  }
}

function toggleDrop(naam){
  const menu = document.getElementById('nav-drop-'+naam);
  const tab  = document.getElementById('nav-tab-'+naam);
  if(!menu||!tab) return;
  const wasOpen = menu.classList.contains('open');
  sluitAllDrops();
  if(!wasOpen){
    menu.classList.add('open');
    tab.classList.add('open');
  }
}

function sluitAllDrops(){
  ['facturen','financieel','rapportages'].forEach(n=>{
    document.getElementById('nav-drop-'+n)?.classList.remove('open');
    document.getElementById('nav-tab-'+n)?.classList.remove('open');
  });
}

// Sluit dropdowns bij klik buiten — wacht op DOM

// PWA install prompt opslaan voor later
let _pwaInstallPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  _pwaInstallPrompt = e;
  // Toon "Installeer app" knop als die beschikbaar is
  const btn = document.getElementById('pwa-install-btn');
  if(btn) btn.style.display = 'block';
});

window.addEventListener('appinstalled', () => {
  _pwaInstallPrompt = null;
  const btn = document.getElementById('pwa-install-btn');
  if(btn) btn.style.display = 'none';
  toast('App geïnstalleerd op je telefoon! 📱','success');
});

function installPWA(){
  if(_pwaInstallPrompt){
    _pwaInstallPrompt.prompt();
    _pwaInstallPrompt.userChoice.then(()=>{ _pwaInstallPrompt=null; });
  }
}

document.addEventListener('DOMContentLoaded', function(){
  window.addEventListener('click', function(e){
    if(!e.target.closest('.nav-dropdown')&&!e.target.closest('.nav-tab')){
      sluitAllDrops();
    }
  }, true);
});

// Legacy wrappers zodat bestaande showPage calls blijven werken
function toggleNavGroep(n){ toggleDrop(n); }
function openNavGroep(n){ updateNavState(n); }


let _dqFactuur=null; let _dqGb=null;

function openDeprVraagModal(factuur, gb){
  _dqFactuur=factuur; _dqGb=gb;
  // Info blok
  document.getElementById('depr-vraag-info').innerHTML=`
    <div style="margin-bottom:4px;"><strong>${factuur.klant}</strong> &nbsp;·&nbsp; ${factuur.nummer}</div>
    <div style="color:var(--text-dim);">Rekening: <strong style="color:var(--text);">${gb.nummer} — ${gb.naam}</strong></div>
    <div style="color:var(--text-dim);">Aanschafwaarde excl. BTW: <strong style="color:var(--accent);font-family:var(--mono);">${fmt(factuur.totaalExcl)}</strong></div>`;
  // Vul rekeningen
  const gbOpts=DB.grootboek.map(g=>`<option value="${g.id}">${g.nummer} — ${g.naam}</option>`).join('');
  ['dq-gb-kosten','dq-gb-accum'].forEach(id=>{ const el=document.getElementById(id); if(el) el.innerHTML='<option value="">— Kies —</option>'+gbOpts; });
  const kostenRek=DB.grootboek.find(g=>g.id==='gb14'||g.naam.toLowerCase().includes('afschr')&&g.type==='kosten');
  const accumRek=DB.grootboek.find(g=>g.id==='gb15'||g.naam.toLowerCase().includes('accum'));
  if(kostenRek) document.getElementById('dq-gb-kosten').value=kostenRek.id;
  if(accumRek) document.getElementById('dq-gb-accum').value=accumRek.id;
  // Reset form
  document.getElementById('depr-vraag-form').style.display='none';
  document.getElementById('dq-btn-ja').style.display='block';
  document.getElementById('dq-btn-opslaan').style.display='none';
  document.getElementById('dq-duur').value='60';
  document.getElementById('dq-rest').value='0';
  openModal('modal-depr-vraag');
  dqHerbereken();
}

function dqToonForm(){
  document.getElementById('depr-vraag-form').style.display='block';
  document.getElementById('dq-btn-ja').style.display='none';
  document.getElementById('dq-btn-opslaan').style.display='block';
  dqHerbereken();
}

function dqHerbereken(){
  const aanschaf=_dqFactuur?parseFloat(_dqFactuur.totaalExcl):0;
  const rest=parseFloat(document.getElementById('dq-rest')?.value)||0;
  const duur=parseInt(document.getElementById('dq-duur')?.value)||0;
  const methode=document.getElementById('dq-methode')?.value||'lineair';
  const el=document.getElementById('dq-preview');
  if(!el||!duur) return;
  const afschrijfbaar=Math.max(0,aanschaf-rest);
  const maandBedrag=methode==='lineair'?afschrijfbaar/duur:0;
  const jaarPerc=methode==='degressief'&&rest>0?(1-Math.pow(rest/aanschaf,1/(duur/12)))*100:0;
  el.innerHTML=methode==='lineair'
    ? `Maandelijkse afschrijving: <strong style="color:var(--accent);font-family:var(--mono);">${fmt(maandBedrag)}</strong> &nbsp;·&nbsp; Looptijd: <strong>${duur} maanden</strong> &nbsp;·&nbsp; Restwaarde: <strong>${fmt(rest)}</strong>`
    : `Jaarlijks: <strong style="color:var(--accent);">${jaarPerc.toFixed(2)}%</strong> &nbsp;·&nbsp; Eerste maand: <strong style="font-family:var(--mono);">${fmt(aanschaf*jaarPerc/100/12)}</strong> &nbsp;·&nbsp; Restwaarde: <strong>${fmt(rest)}</strong>`;
}

function dqOpslaan(){
  if(!_dqFactuur||!_dqGb) return;
  const duur=parseInt(document.getElementById('dq-duur').value)||0;
  const rest=parseFloat(document.getElementById('dq-rest').value)||0;
  const methode=document.getElementById('dq-methode').value;
  const gbKostenId=document.getElementById('dq-gb-kosten').value;
  const gbAccumId=document.getElementById('dq-gb-accum').value;
  if(!duur){toast('Vul een looptijd in.','error');return;}
  if(!gbKostenId||!gbAccumId){toast('Kies afschrijvingskosten en accumuleerde afschrijvingen rekening.','error');return;}
  if(!DB.vasteActiva) DB.vasteActiva=[];
  DB.vasteActiva.push({
    id:uid(),
    naam:_dqFactuur.klant+' — '+(_dqFactuur.regels[0]?.omschrijving||_dqGb.naam),
    aanschafdatum:_dqFactuur.datum,
    aanschafwaarde:parseFloat(_dqFactuur.totaalExcl),
    restwaarde:rest,
    duurMaanden:duur,
    methode,
    gbActivaId:_dqGb.id,
    gbKostenId,
    gbAccumId,
    verwerkteMaanden:[],
    factuurId:_dqFactuur.id,
    factuurNummer:_dqFactuur.nummer
  });
  if(!save()) return;
  closeModal('modal-depr-vraag');
  toast(`Afschrijvingsschema aangemaakt voor ${_dqFactuur.regels[0]?.omschrijving||_dqGb.naam}.`,'success');
}

// ===== VASTE ACTIVA MODAL (bewerken) =====
function openVAModal(editId){
  if(!DB.vasteActiva||!editId) return;
  const a=DB.vasteActiva.find(a=>a.id===editId); if(!a) return;
  // Reuse depr vraag modal fields for editing
  // Open a simple edit via prompt for now — full modal in va-modal
  const gbOpts=DB.grootboek.map(g=>`<option value="${g.id}">${g.nummer} — ${g.naam}</option>`).join('');
  ['dq-gb-kosten','dq-gb-accum'].forEach(id=>{ const el=document.getElementById(id); if(el) el.innerHTML='<option value="">— Kies —</option>'+gbOpts; });
  document.getElementById('depr-vraag-info').innerHTML=`
    <div style="margin-bottom:6px;"><strong>${a.naam}</strong></div>
    <div style="color:var(--text-dim);">Aanschafwaarde: <strong style="color:var(--text);font-family:var(--mono);">${fmt(a.aanschafwaarde)}</strong> &nbsp;·&nbsp; Aanschaf: ${a.aanschafdatum}</div>`;
  document.getElementById('dq-duur').value=a.duurMaanden;
  document.getElementById('dq-rest').value=a.restwaarde;
  document.getElementById('dq-methode').value=a.methode;
  if(a.gbKostenId) document.getElementById('dq-gb-kosten').value=a.gbKostenId;
  if(a.gbAccumId) document.getElementById('dq-gb-accum').value=a.gbAccumId;
  document.getElementById('depr-vraag-form').style.display='block';
  document.getElementById('dq-btn-ja').style.display='none';
  document.getElementById('dq-btn-opslaan').style.display='none';
  // Override save button
  const footer=document.querySelector('#modal-depr-vraag .modal-footer');
  footer.innerHTML=`
    <button class="btn btn-secondary" onclick="closeModal('modal-depr-vraag')">Annuleren</button>
    <button class="btn btn-primary" onclick="dqUpdate('${editId}')">Opslaan</button>`;
  _dqFactuur={totaalExcl:a.aanschafwaarde,datum:a.aanschafdatum,regels:[{omschrijving:a.naam}],id:a.factuurId||'',nummer:a.factuurNummer||''};
  _dqGb=DB.grootboek.find(g=>g.id===a.gbActivaId)||{id:'',nummer:'',naam:''};
  openModal('modal-depr-vraag');
  dqHerbereken();
}

function dqUpdate(editId){
  const a=DB.vasteActiva.find(a=>a.id===editId); if(!a) return;
  a.duurMaanden=parseInt(document.getElementById('dq-duur').value)||a.duurMaanden;
  a.restwaarde=parseFloat(document.getElementById('dq-rest').value)||0;
  a.methode=document.getElementById('dq-methode').value;
  a.gbKostenId=document.getElementById('dq-gb-kosten').value||a.gbKostenId;
  a.gbAccumId=document.getElementById('dq-gb-accum').value||a.gbAccumId;
  // Pas na een geslaagde save() de footer terugzetten: anders maakt een nieuwe poging
  // via de "nieuw schema"-knoppen een tweede schema aan in plaats van dit bij te werken.
  if(!save()) return;
  // Reset footer
  document.querySelector('#modal-depr-vraag .modal-footer').innerHTML=`
    <button class="btn btn-secondary" onclick="closeModal('modal-depr-vraag')">Nee, niet afschrijven</button>
    <button class="btn btn-secondary" id="dq-btn-ja" onclick="dqToonForm()" style="display:block;">Ja, schema instellen ▸</button>
    <button class="btn btn-primary" id="dq-btn-opslaan" onclick="dqOpslaan()" style="display:none;">Schema opslaan</button>`;
  closeModal('modal-depr-vraag'); renderVasteActiva();
  toast('Activum bijgewerkt.','success');
}

// ===== VASTE ACTIVA RENDER =====

function vaHerbereken(){
  const aanschaf=parseFloat(document.getElementById('va-aanschaf')?.value)||0;
  const rest=parseFloat(document.getElementById('va-restwaarde')?.value)||0;
  const duur=parseInt(document.getElementById('va-duur')?.value)||0;
  const methode=document.getElementById('va-methode')?.value||'lineair';
  const preview=document.getElementById('va-preview');
  const inhoud=document.getElementById('va-preview-inhoud');
  if(!aanschaf||!duur){ if(preview) preview.style.display='none'; return; }
  const afschrijfbaar=Math.max(0,aanschaf-rest);
  preview.style.display='block';
  if(methode==='lineair'){
    const maandBedrag=afschrijfbaar/duur;
    inhoud.innerHTML=`<div>Afschrijfbaar: <strong>${fmt(afschrijfbaar)}</strong> &nbsp;·&nbsp; Maandelijks: <strong style="color:var(--accent);">${fmt(maandBedrag)}</strong> &nbsp;·&nbsp; Looptijd: <strong>${duur} mnd</strong> &nbsp;·&nbsp; Restwaarde: <strong>${fmt(rest)}</strong></div>`;
  } else {
    const jaarPerc=rest>0&&aanschaf>0?(1-Math.pow(rest/aanschaf,1/(duur/12)))*100:0;
    const eersteAfschr=aanschaf*jaarPerc/100/12;
    inhoud.innerHTML=`<div>Afschrijving%: <strong>${jaarPerc.toFixed(2)}% per jaar</strong> &nbsp;·&nbsp; Eerste maand: <strong style="color:var(--accent);">${fmt(eersteAfschr)}</strong> &nbsp;·&nbsp; Restwaarde: <strong>${fmt(rest)}</strong></div>`;
  }
}

function berekenSchema(a){
  const schema=[];
  const d=new Date(a.aanschafdatum);
  let boekwaarde=parseFloat(a.aanschafwaarde);
  const rest=parseFloat(a.restwaarde);
  const duur=parseInt(a.duurMaanden);
  const afschrijfbaar=Math.max(0,boekwaarde-rest);
  const maandLineair=a.methode==='lineair'?afschrijfbaar/duur:0;
  const jaarPerc=a.methode==='degressief'&&rest>0&&boekwaarde>0?(1-Math.pow(rest/boekwaarde,1/(duur/12))):0;

  for(let i=0;i<duur;i++){
    const md=new Date(d.getFullYear(),d.getMonth()+i+1,1);
    const opening=boekwaarde;
    let afschr=0;
    if(a.methode==='lineair'){
      afschr=i<duur-1?maandLineair:Math.max(0,boekwaarde-rest);
    } else {
      afschr=Math.min(boekwaarde*jaarPerc/12,Math.max(0,boekwaarde-rest));
    }
    afschr=Math.max(0,Math.round(afschr*100)/100);
    boekwaarde=Math.max(rest,Math.round((boekwaarde-afschr)*100)/100);
    const mk=`${md.getFullYear()}-${String(md.getMonth()+1).padStart(2,'0')}`;
    schema.push({
      nr:i+1,jaar:md.getFullYear(),maand:md.getMonth()+1,
      maandNaam:md.toLocaleString('nl-NL',{month:'short'})+' '+md.getFullYear(),
      maandKey:mk,opening,afschr,sluiting:boekwaarde,
      verwerkt:(a.verwerkteMaanden||[]).includes(mk)
    });
  }
  return schema;
}

function slaVAOp(editId){
  const naam=document.getElementById('va-naam').value.trim();
  const aanschaf=parseFloat(document.getElementById('va-aanschaf').value)||0;
  const rest=parseFloat(document.getElementById('va-restwaarde').value)||0;
  const duur=parseInt(document.getElementById('va-duur').value)||0;
  const methode=document.getElementById('va-methode').value;
  const datum=document.getElementById('va-datum').value;
  const gbActivaId=document.getElementById('va-gb-activa').value;
  const gbKostenId=document.getElementById('va-gb-kosten').value;
  const gbAccumId=document.getElementById('va-gb-accum').value;
  if(!naam||!aanschaf||!duur||!datum){toast('Vul naam, datum, aanschafwaarde en looptijd in.','error');return;}
  if(!DB.vasteActiva) DB.vasteActiva=[];
  if(editId){
    const a=DB.vasteActiva.find(a=>a.id===editId);
    if(a) Object.assign(a,{naam,aanschafwaarde:aanschaf,restwaarde:rest,duurMaanden:duur,methode,aanschafdatum:datum,gbActivaId,gbKostenId,gbAccumId});
  } else {
    DB.vasteActiva.push({id:uid(),naam,aanschafwaarde:aanschaf,restwaarde:rest,duurMaanden:duur,methode,aanschafdatum:datum,gbActivaId,gbKostenId,gbAccumId,verwerkteMaanden:[]});
  }
  if(!save()) return; closeModal('modal-va'); renderVasteActiva();
  toast(`${naam} opgeslagen.`,'success');
}

function verwerkAfschrijving(activumId, maandKey, afschrBedrag){
  const a=DB.vasteActiva.find(a=>a.id===activumId); if(!a) return;
  if((a.verwerkteMaanden||[]).includes(maandKey)){toast('Deze maand is al verwerkt.','warning');return;}
  const kostenRek=DB.grootboek.find(g=>g.id===a.gbKostenId);
  const accumRek=DB.grootboek.find(g=>g.id===a.gbAccumId);
  if(!kostenRek||!accumRek){toast('Koppel eerst de afschrijvingsrekeningen aan het activum.','error');return;}
  if(!DB.memoriaal) DB.memoriaal=[];
  const [jaar,maand]=maandKey.split('-');
  const datum=`${jaar}-${maand}-28`;
  kostenRek.saldo=saldoPlus(kostenRek.saldo, afschrBedrag);
  accumRek.saldo=saldoPlus(accumRek.saldo, afschrBedrag); // passiva verhoogt via credit
  DB.memoriaal.push({
    id:uid(),datum,
    oms:`Afschrijving ${a.naam} — ${maandKey}`,
    type:'afschrijving',
    relatie:'',
    regels:[
      {dc:'debet',gbId:a.gbKostenId,oms:`Afschrijving ${a.naam}`,bedrag:afschrBedrag},
      {dc:'credit',gbId:a.gbAccumId,oms:`Accum. afschr. ${a.naam}`,bedrag:afschrBedrag}
    ],
    debet:afschrBedrag,
    aangemaakt:new Date().toISOString()
  });
  if(!a.verwerkteMaanden) a.verwerkteMaanden=[];
  a.verwerkteMaanden.push(maandKey);
  if(!save()) return; renderVasteActiva();
  toast(`Afschrijving ${fmt(afschrBedrag)} verwerkt voor ${a.naam}.`,'success');
}

function renderVasteActiva(){
  if(!DB.vasteActiva) DB.vasteActiva=[];
  const lijst=DB.vasteActiva;

  // Stats
  let totAanschaf=0,totBoek=0,totAfschr=0,totMaand=0;
  lijst.forEach(a=>{
    const schema=berekenSchema(a);
    const boekwaarde=schema.filter(s=>s.verwerkt).reduce((v,s)=>v-s.afschr,parseFloat(a.aanschafwaarde));
    const volgend=schema.find(s=>!s.verwerkt);
    totAanschaf+=parseFloat(a.aanschafwaarde);
    totBoek+=boekwaarde;
    totAfschr+=(parseFloat(a.aanschafwaarde)-boekwaarde);
    totMaand+=volgend?.afschr||0;
  });
  const statIds=['va-stat-aanschaf','va-stat-boekwaarde','va-stat-afgeschreven','va-stat-maand'];
  [totAanschaf,totBoek,totAfschr,totMaand].forEach((v,i)=>{ const el=document.getElementById(statIds[i]); if(el) el.textContent=fmt(v); });

  const el=document.getElementById('va-lijst');
  if(!el) return;
  if(!lijst.length){
    el.innerHTML='<div class="empty"><span class="icon">⬛</span><p>Geen vaste activa geregistreerd</p><p style="font-size:12px;margin-top:6px;color:var(--text-dim);">Maak een inkoopfactuur aan op een activa rekening (200–2999) om automatisch een afschrijvingsschema te starten</p></div>';
    return;
  }

  el.innerHTML=lijst.map(a=>{
    const schema=berekenSchema(a);
    const aantalVerwerkt=a.verwerkteMaanden?.length||0;
    const volledig=aantalVerwerkt>=a.duurMaanden;
    const boekwaarde=schema.filter(s=>s.verwerkt).reduce((v,s)=>v-s.afschr,parseFloat(a.aanschafwaarde));
    const pct=Math.round((aantalVerwerkt/a.duurMaanden)*100);
    const volgend=schema.find(s=>!s.verwerkt);

    const schemaHTML=schema.map(s=>`<tr style="${s.verwerkt?'opacity:.45;':''}">
      <td class="mono" style="font-size:11px;">${s.maandNaam}</td>
      <td class="mono" style="font-size:11px;text-align:right;">${fmt(s.opening)}</td>
      <td class="mono amount-neg" style="font-size:11px;text-align:right;">${fmt(s.afschr)}</td>
      <td class="mono" style="font-size:11px;text-align:right;color:${s.sluiting<=parseFloat(a.restwaarde)+0.01?'var(--warning)':'var(--text)'};">${fmt(s.sluiting)}</td>
      <td style="text-align:center;">
        ${s.verwerkt
          ? '<span class="badge badge-green" style="font-size:9px;">✓</span>'
          : s.nr===aantalVerwerkt+1
            ? `<button class="btn btn-primary btn-sm" style="padding:3px 8px;font-size:11px;" onclick="verwerkAfschrijving('${a.id}','${s.maandKey}',${s.afschr})">Verwerk</button>`
            : '<span style="font-size:11px;color:var(--text-dim);">–</span>'
        }
      </td>
    </tr>`).join('');

    return `<div class="card">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:16px;gap:12px;">
        <div>
          <div style="font-size:15px;font-weight:600;margin-bottom:4px;">${a.naam}</div>
          <div style="font-size:12px;color:var(--text-dim);">Aanschaf: ${a.aanschafdatum} &nbsp;·&nbsp; ${a.methode==='lineair'?'Lineair':'Degressief'} &nbsp;·&nbsp; ${a.duurMaanden} maanden${a.factuurNummer?` &nbsp;·&nbsp; <span style="font-family:var(--mono);color:var(--accent2);">${a.factuurNummer}</span>`:''}</div>
        </div>
        <div style="display:flex;gap:8px;flex-shrink:0;">
          <button class="btn btn-secondary btn-sm" onclick="openVAModal('${a.id}')">Bewerk</button>
          <button class="btn btn-danger btn-sm" onclick="verwijderVA('${a.id}')">✕</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:16px;">
        <div><div style="font-size:10px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;margin-bottom:4px;">Aanschafwaarde</div><div style="font-size:14px;font-family:var(--mono);font-weight:600;">${fmt(a.aanschafwaarde)}</div></div>
        <div><div style="font-size:10px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;margin-bottom:4px;">Boekwaarde</div><div style="font-size:14px;font-family:var(--mono);font-weight:600;color:var(--accent);">${fmt(boekwaarde)}</div></div>
        <div><div style="font-size:10px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;margin-bottom:4px;">Afgeschreven</div><div style="font-size:14px;font-family:var(--mono);font-weight:600;color:var(--danger);">${fmt(parseFloat(a.aanschafwaarde)-boekwaarde)}</div></div>
        <div>
          <div style="font-size:10px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px;">Voortgang</div>
          <div style="height:5px;background:var(--surface2);border-radius:3px;overflow:hidden;">
            <div style="height:100%;width:${pct}%;background:${volledig?'var(--warning)':'var(--accent)'};border-radius:3px;transition:width .4s;"></div>
          </div>
          <div style="font-size:11px;color:var(--text-dim);margin-top:4px;font-family:var(--mono);">${aantalVerwerkt}/${a.duurMaanden}${volledig?' — volledig':''}</div>
        </div>
      </div>

      ${!volledig&&volgend?`
      <div style="background:var(--accent-dim);border:1px solid rgba(0,230,118,.25);border-radius:var(--radius);padding:10px 16px;margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:12px;">
        <span style="font-size:13px;">Volgende: <strong>${volgend.maandNaam}</strong> &nbsp;·&nbsp; <span style="font-family:var(--mono);color:var(--accent);">${fmt(volgend.afschr)}</span></span>
        <button class="btn btn-primary btn-sm" onclick="verwerkAfschrijving('${a.id}','${volgend.maandKey}',${volgend.afschr})">▶ Verwerk volgende maand</button>
      </div>`:volledig?`<div style="background:var(--warning-dim);border:1px solid rgba(255,193,7,.25);border-radius:var(--radius);padding:10px 16px;margin-bottom:14px;font-size:12px;color:var(--warning);">✓ Volledig afgeschreven — restwaarde ${fmt(a.restwaarde)}</div>`:''}

      <details>
        <summary style="cursor:pointer;font-size:12px;color:var(--text-dim);padding:4px 0;list-style:none;display:flex;align-items:center;gap:6px;user-select:none;">
          <span>▸</span> Volledig afschrijvingsschema (${schema.length} maanden)
        </summary>
        <div style="margin-top:10px;max-height:300px;overflow-y:auto;border:1px solid var(--border);border-radius:var(--radius);">
          <table>
            <thead><tr><th>Maand</th><th style="text-align:right;">Opening</th><th style="text-align:right;">Afschrijving</th><th style="text-align:right;">Boekwaarde</th><th style="text-align:center;">Status</th></tr></thead>
            <tbody>${schemaHTML}</tbody>
          </table>
        </div>
      </details>
    </div>`;
  }).join('');
}

async function verwijderVA(id){
  const a = (DB.vasteActiva||[]).find(a=>a.id===id);
  if(!a) return;
  const aantalVerwerkt = (a.verwerkteMaanden||[]).length;
  const bevestigTekst = aantalVerwerkt > 0
    ? `Activum "${a.naam}" verwijderen?\n\n${aantalVerwerkt} verwerkte afschrijving(en) worden teruggedraaid.`
    : `Activum "${a.naam}" en afschrijvingsschema verwijderen?`;
  const ok = await bevestig(bevestigTekst, 'Activum verwijderen', 'Verwijderen');
  if(!ok) return;
  // Draai verwerkte afschrijvingen terug
  if(aantalVerwerkt > 0){
    const kostenRek = DB.grootboek.find(g=>g.id===a.gbKostenId);
    const accumRek  = DB.grootboek.find(g=>g.id===a.gbAccumId);
    const verwerkt  = (DB.memoriaal||[]).filter(m=>m.type==='afschrijving'&&m.oms?.includes(a.naam));
    verwerkt.forEach(m=>{
      if(kostenRek) kostenRek.saldo = (parseFloat(kostenRek.saldo)||0) - parseFloat(m.debet||0);
      if(accumRek)  accumRek.saldo  = (parseFloat(accumRek.saldo)||0)  - parseFloat(m.debet||0);
    });
    DB.memoriaal = (DB.memoriaal||[]).filter(m=>!(m.type==='afschrijving'&&m.oms?.includes(a.naam)));
  }
  DB.vasteActiva = (DB.vasteActiva||[]).filter(x=>x.id!==id);
  if(!save()) return; renderVasteActiva();
  toast(`Activum "${a.naam}" verwijderd${aantalVerwerkt>0?' — afschrijvingen teruggedraaid':''}.`,'info');
}

// ============================================================
// MOBIELE KASSIER INTERFACE — JavaScript
// ============================================================

function isMobiel(){
  return window.innerWidth < 768;
}

// State
// Dashboard: gekozen jaar en maand (0-11). Standaard de huidige maand.
let _mobJaar  = new Date().getFullYear();
let _mobMaand = new Date().getMonth();
// BTW-blok: gekozen kwartaal (0-3), null = automatisch het kwartaal dat nu speelt.
let _mobBtwKwartaal = null;
let _mobFilter  = '';
let _mobActieveCat = null; // welke categorie numpad open
let _mobNumpadWaarde = '';
let _mobCatWaarden = {}; // { catNaam: bedrag }

// ---- Navigatie ----
function mobGetModules(){
  return _actieveKassier?.modules || ['dashboard','kassa','uploads'];
}

function mobBouwNav(){
  const modules = mobGetModules();
  const nav = document.querySelector('.mob-bottom-nav');
  if(!nav) return;
  const tabs = [
    { id:'dashboard',   icon:'📊', label:'Dashboard' },
    { id:'kassa',       icon:'💰', label:'Kassa' },
    { id:'uren',        icon:'⏱', label:'Uren' },
    { id:'facturen',    icon:'🧾', label:'Facturen' },
    { id:'uploads',     icon:'📎', label:'Bonnen' },
    { id:'overzichten', icon:'📋', label:'Lijsten' },
  ];
  // Uren-tab: zichtbaar als uren-registratie aan staat voor dit bedrijf én module 'uren' is aangevinkt.
  const urenZichtbaar = isUrenAan() && modules.includes('uren');
  // Sales invullen zit in het Facturen-tabblad, dus dat tabblad is er ook voor
  // wie alleen de module 'sales' heeft (zonder de factuurlijsten, zie
  // _renderMobFacturenIntern).
  const facturenZichtbaar = modules.includes('facturen') || modules.includes('sales');
  // Het BTW-overzicht staat op het dashboard, dus module 'btw' toont die tab ook.
  const dashboardZichtbaar = modules.includes('dashboard') || modules.includes('btw');
  // Overzichten altijd tonen als kassa actief is
  const zichtbaar = tabs.filter(t=>
    (t.id==='uren' ? urenZichtbaar : t.id==='facturen' ? facturenZichtbaar
      : t.id==='dashboard' ? dashboardZichtbaar : modules.includes(t.id)) ||
    (t.id==='overzichten' && modules.includes('kassa'))
  );
  nav.innerHTML = zichtbaar.map(t=>
    `<button class="mob-nav-btn" id="mob-btn-${t.id}" onclick="mobNav('${t.id}')">
      <span class="mob-nav-icon">${t.icon}</span>${t.label}
    </button>`
  ).join('');
  // De knoppen zijn net opnieuw gebouwd: markeer weer de tab van de open pagina
  // (mobNav() kan al gedraaid hebben, dan was zijn .active hierboven weggevaagd).
  const openPagina = document.querySelector('.mob-page.active');
  const actieveKnop = openPagina && document.getElementById(openPagina.id.replace('mob-page-','mob-btn-'));
  if(actieveKnop) actieveKnop.classList.add('active');
}

// Bedrijfsnaam onder de paginatitel. Met meer dan één bedrijf is het een knop die de
// bedrijfskiezer opent (mobKiesAnderBedrijf, auth.js), anders een rustig label.
function mobToonBedrijfInHeader(){
  const el = document.getElementById('mob-topbar-bedrijf');
  if(!el) return;
  const kanWisselen = (typeof _kiezerBedrijven !== 'undefined') && _kiezerBedrijven.length > 1;
  el.textContent = getBedrijfWeergavenaam(huidigBedrijf) + (kanWisselen ? ' ▾' : '');
  el.disabled = !kanWisselen;
  el.title = kanWisselen ? 'Ander bedrijf kiezen' : '';
}

function mobNav(tab){
  const allTabs = ['dashboard','kassa','uren','facturen','uploads','overzichten'];
  allTabs.forEach(t=>{
    const btn = document.getElementById('mob-btn-'+t);
    const page = document.getElementById('mob-page-'+t);
    if(btn) btn.classList.toggle('active', t===tab);
    if(page) page.classList.toggle('active', t===tab);
  });
  const titels = { dashboard:'Dashboard', kassa:'Kassa', uren:'Uren', facturen:'Facturen', uploads:'Bonnen', overzichten:'Lijsten' };
  const titEl = document.getElementById('mob-topbar-naam');
  if(titEl) titEl.textContent = titels[tab]||'';
  if(tab==='dashboard')   renderMobDashboard();
  if(tab==='kassa')       initMobKassa();
  if(tab==='uren')        initMobUren();
  if(tab==='overzichten') renderMobOverzichten();
  if(tab==='facturen')    renderMobFacturen();
  if(tab==='uploads')     initMobUploads();
}

// ---- Periode: jaar + maand ----
const MOB_MND_KORT = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
const MOB_MND_LANG = ['Januari','Februari','Maart','April','Mei','Juni','Juli','Augustus','September','Oktober','November','December'];

function mobKiesJaar(jaar){
  _mobJaar = jaar;
  const nu = new Date();
  // Huidig jaar: de huidige maand; een eerder jaar: december (laatste maand).
  _mobMaand = jaar === nu.getFullYear() ? nu.getMonth() : 11;
  _mobBtwKwartaal = null;
  renderMobDashboard();
}

function mobKiesBtwKwartaal(q){
  _mobBtwKwartaal = q;
  renderMobDashboard();
}

function mobKiesMaand(maand){
  _mobMaand = maand;
  renderMobDashboard();
}

// Datums zijn 'YYYY-MM-DD'-strings; op de 'YYYY-MM'-prefix vergelijken voorkomt
// tijdzone-verschuivingen van new Date() rond middernacht en de maandgrens.
function _mobMaandSleutel(jaar, maand){ return jaar + '-' + String(maand+1).padStart(2,'0'); }
function _mobInMaand(datum, jaar, maand){ return String(datum||'').slice(0,7) === _mobMaandSleutel(jaar, maand); }
function _mobInJaar(datum, jaar){ return String(datum||'').slice(0,5) === jaar + '-'; }

// Kort bedrag boven een balk: 4650 → '4,7k', 820 → '820'.
function _mobKortBedrag(v){
  const a = Math.abs(v);
  const t = a >= 1000 ? (Math.round(a/100)/10).toLocaleString('nl-NL') + 'k' : String(Math.round(a));
  return (v < 0 ? '−' : '') + t;
}

// ---- BTW per kwartaal (dashboard-blok) ----
// Status van een kwartaal t.o.v. vandaag. Aangifte + betaling uiterlijk de
// laatste dag van de maand ná het kwartaal (Q4 → 31 januari volgend jaar).
function _mobBtwStatus(jaar, q, nu){
  const start    = new Date(jaar, q*3, 1);
  const eind     = new Date(jaar, q*3+3, 1);            // eerste dag ná het kwartaal
  const deadline = new Date(jaar, q*3+4, 0);            // laatste dag van de maand erna
  const vandaag  = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate());
  const dl = deadline.toLocaleDateString('nl-NL',{day:'numeric',month:'long',year:'numeric'});
  if(vandaag < start)     return { code:'toekomst', tekst:'Nog niet begonnen', deadline: dl };
  if(vandaag < eind)      return { code:'lopend',   tekst:'Loopt nog', deadline: dl };
  if(vandaag <= deadline) return { code:'aangeven', tekst:'Aangifte vóór '+deadline.toLocaleDateString('nl-NL',{day:'numeric',month:'short'}), deadline: dl };
  return { code:'klaar', tekst:'Afgelopen', deadline: dl };
}

function _renderMobBtw(nu){
  const periodes = ['jan – mrt','apr – jun','jul – sep','okt – dec'];
  const kw = [0,1,2,3].map(q=>{
    const r = berekenBtwPeriode(_mobJaar, [q*3, q*3+1, q*3+2]);
    // Zelfde saldo als het BTW-rapport: omzet-BTW (1a+1b) min voorbelasting (5b).
    return { q, r, saldo: r.btw1a + r.btw1b - r.btw5b, status: _mobBtwStatus(_mobJaar, q, nu) };
  });
  // Automatisch: het kwartaal waarvoor nu aangifte moet, anders het lopende,
  // anders (eerder jaar) Q4.
  let sel = _mobBtwKwartaal;
  if(sel === null){
    const aangeven = kw.find(k=>k.status.code==='aangeven');
    const lopend   = kw.find(k=>k.status.code==='lopend');
    sel = (aangeven || lopend || kw[3]).q;
  }

  const titel = document.getElementById('mob-btw-titel');
  if(titel) titel.textContent = 'BTW ' + _mobJaar;

  const grid = document.getElementById('mob-btw-kwartalen');
  if(grid){
    grid.innerHTML = kw.map(k=>{
      const toekomst = k.status.code === 'toekomst';
      const bedrag = toekomst ? '–' : (k.saldo < 0 ? 'terug ' : '') + fmt(Math.abs(k.saldo));
      return `<button class="mob-btw-kaart${k.q===sel?' sel':''}" onclick="mobKiesBtwKwartaal(${k.q})"${toekomst?' disabled':''}>` +
        `<div class="mob-btw-kw">Q${k.q+1} · ${periodes[k.q]}</div>` +
        `<div class="mob-btw-bedrag">${bedrag}</div>` +
        `<span class="mob-btw-tag ${k.status.code}">${k.status.tekst}</span></button>`;
    }).join('');
  }

  const k = kw[sel], r = k.r;
  const rij = (label, sub, waarde, klasse='') =>
    `<div class="mob-btw-rij"><span>${label}${sub?`<small>${sub}</small>`:''}</span><span class="${klasse}">${waarde}</span></div>`;
  const detail = document.getElementById('mob-btw-detail');
  if(detail){
    detail.innerHTML =
      `<div class="mob-btw-titel">Q${k.q+1} ${_mobJaar} · ${periodes[k.q]}</div>` +
      rij('BTW over omzet 21%', 'omzet ' + fmt(r.gs1a), fmt(r.btw1a)) +
      rij('BTW over omzet 9%',  'omzet ' + fmt(r.gs1b), fmt(r.btw1b)) +
      (r.gs1d ? rij('Omzet 0% / vrijgesteld', '', fmt(r.gs1d)) : '') +
      rij('Voorbelasting (aftrekbaar)', 'BTW op kosten en inkoop', '− ' + fmt(r.btw5b), 'terug') +
      `<div class="mob-btw-rij totaal"><span>${k.saldo>=0?'Te betalen':'Terug te krijgen'}</span>` +
        `<span class="${k.saldo>=0?'betalen':'terug'}">${fmt(Math.abs(k.saldo))}</span></div>` +
      `<div class="mob-btw-deadline">Uiterlijk aangeven en betalen: ${k.status.deadline}</div>`;
  }

  const noot = document.getElementById('mob-btw-noot');
  if(noot) noot.textContent = 'Indicatie op basis van de boekhouding (' +
    (r.kasstelsel ? 'kasstelsel' : 'factuurstelsel') + ').';
}

// ---- Dashboard render ----
function renderMobDashboard(){
  const nu = new Date();
  // ALLE verkoopfacturen tellen mee — handmatige facturen van de eigenaar net zo
  // goed als uren- en salesfacturen.
  const facturen = (DB.verkoop||[]).filter(f=>f);
  // Afgewezen kassalijsten zijn nooit geboekt (keurKassaGoed boekt alleen goedgekeurde)
  // en tellen dus niet mee; ingediende wel, als verwachte omzet.
  const lijsten = (DB.kassalijsten||[]).filter(l=>l && l.status!=='afgewezen' && l.status!=='afgekeurd');
  const inkoop  = (DB.inkoop||[]).filter(f=>f);

  // Omzet, kosten en netto komen uit de P&L (plVoorMaanden, btw-rapport.js) —
  // exact dezelfde cijfers als het W&V-rapport van de boekhouder, inclusief
  // bankboekingen en memoriaal. Ingediende kassalijsten staan daar pas na
  // goedkeuring in; die tonen we apart als "nog goed te keuren".
  const omzetVan = past=>{
    const l = lijsten.filter(x=>past(x.datum));
    const f = facturen.filter(x=>past(x.datum));
    const wacht = l.filter(x=>x.status==='ingediend'||x.status==='open');
    return {
      lijsten: l, facturen: f,
      wachtExcl: wacht.reduce((s,x)=>s+(parseFloat(x.totaalOmzet||0)),0),
    };
  };
  const plMaand = m => plVoorMaanden(_mobJaar, [m+1]); // m = 0..11
  const set = (id,val)=>{ const el=document.getElementById(id); if(el) el.textContent=val; };

  // ---- Jaarknoppen: huidig jaar + elk jaar waarin iets geboekt staat ----
  const jaren = new Set([nu.getFullYear(), _mobJaar]);
  [...facturen, ...lijsten, ...inkoop, ...(DB.transacties||[]), ...(DB.memoriaal||[])].forEach(x=>{
    const j = _parseDatum(x.datum)?.jaar; // zelfde datumlezing als de P&L (ook DD-MM-YYYY)
    if(j) jaren.add(j);
  });
  const jaarBar = document.getElementById('mob-jaar-bar');
  if(jaarBar){
    jaarBar.innerHTML = [...jaren].sort((a,b)=>b-a).slice(0,4).map(j=>
      `<button class="mob-period-pill${j===_mobJaar?' active':''}" onclick="mobKiesJaar(${j})">${j}</button>`
    ).join('');
  }

  // ---- Jaartotaal ----
  const jaar = omzetVan(d=>_mobInJaar(d, _mobJaar));
  const jaarPL = plVoorMaanden(_mobJaar, null);
  set('mob-jaar-label', 'Omzet ' + _mobJaar);
  set('mob-omzet', fmt(jaarPL.omzet));
  set('mob-jaar-sub', `${jaar.facturen.length} factu${jaar.facturen.length===1?'ur':'ren'}`
    + (jaar.wachtExcl > 0.005 ? ` · nog goed te keuren ${fmt(jaar.wachtExcl)}` : ''));

  // ---- Maandgrafiek: zes maanden, eindigend bij de huidige maand (of december
  // voor een eerder jaar). In januari t/m mei: jan–jun, toekomst grijs. ----
  const eind  = _mobJaar === nu.getFullYear() ? nu.getMonth() : 11;
  const start = Math.max(0, Math.min(eind-5, 6));
  const maanden = [];
  for(let m=start; m<start+6; m++){
    const toekomst = _mobJaar === nu.getFullYear() && m > nu.getMonth();
    maanden.push({ m, toekomst, excl: toekomst ? 0 : plMaand(m).omzet });
  }
  if(_mobMaand < start || _mobMaand > start+5) _mobMaand = eind;
  const hoogste = Math.max(0, ...maanden.map(x=>x.excl));
  const chart = document.getElementById('mob-maand-chart');
  if(chart){
    // Geen omzet in deze zes maanden: geen groot leeg vlak met nullen, maar een korte
    // melding. De maandknoppen blijven (compact) staan om een maand te kiezen.
    const leeg = hoogste <= 0;
    chart.classList.toggle('leeg', leeg);
    chart.innerHTML = (leeg ? '<div class="mob-maand-leeg">Nog geen omzet in deze maanden.</div>' : '') + maanden.map(x=>{
      const h = x.excl > 0 && hoogste > 0 ? Math.max(4, Math.round(x.excl/hoogste*100)) : 3;
      return `<button class="mob-maand-col${x.m===_mobMaand?' sel':''}" onclick="mobKiesMaand(${x.m})"${x.toekomst?' disabled':''}>` +
        `<span class="mob-maand-val">${x.toekomst ? '–' : _mobKortBedrag(x.excl)}</span>` +
        `<span class="mob-maand-bar" style="height:${x.toekomst?0:h}px"></span>` +
        `<span class="mob-maand-naam">${MOB_MND_KORT[x.m]}</span></button>`;
    }).join('');
  }

  // ---- Gekozen maand ----
  const inMaand = d=>_mobInMaand(d, _mobJaar, _mobMaand);
  const maand = omzetVan(inMaand);
  const maandPL = plMaand(_mobMaand);
  const kosten = maandPL.kosten;
  const netto = maandPL.resultaat;
  const openstaand = maand.lijsten.filter(l=>l.status==='ingediend'||l.status==='open').length
    + maand.facturen.filter(f=>f.status!=='betaald').length;

  set('mob-periode-label', MOB_MND_LANG[_mobMaand] + ' ' + _mobJaar);
  set('mob-maand-omzet', fmt(maandPL.omzet));
  set('mob-maand-omzet-incl', fmt(maand.wachtExcl));
  set('mob-maand-facturen', `${maand.facturen.length} factu${maand.facturen.length===1?'ur':'ren'}`);
  set('mob-kosten', fmt(kosten));
  set('mob-netto', fmt(netto));
  set('mob-aantal-lijsten', maand.lijsten.length);
  set('mob-openstaand', openstaand);

  // Kosten alleen rood als er kosten zijn; € 0,00 is geen alarm
  const kostenEl = document.getElementById('mob-kosten');
  if(kostenEl) kostenEl.className = 'mob-stat-val' + (Math.abs(kosten) >= 0.005 ? ' red' : '');

  // Netto kleur
  const nettoEl = document.getElementById('mob-netto');
  if(nettoEl){
    nettoEl.className = 'mob-stat-val ' + (netto>=0?'green':'red');
  }

  // BTW per kwartaal: alleen met module 'btw' (aan te vinken per gebruiker).
  const btwSectie = document.getElementById('mob-btw-sectie');
  if(btwSectie){
    const heeftBtw = (mobGetModules()||[]).includes('btw') && typeof berekenBtwPeriode === 'function';
    btwSectie.style.display = heeftBtw ? '' : 'none';
    if(heeftBtw) _renderMobBtw(nu);
  }

  // Uren-sectie (gekozen maand): toon als kassier uren-module heeft
  const urenSectie = document.getElementById('mob-uren-dashboard-sectie');
  if(urenSectie){
    const heeftUren = (mobGetModules()||[]).includes('uren') && isUrenAan();
    urenSectie.style.display = heeftUren ? '' : 'none';
    if(heeftUren){
      // Gezamenlijk dashboard: álle uren van het bedrijf, niet alleen die van
      // de ingelogde kassier — iedereen met toegang ziet hetzelfde beeld.
      const alleUren = (DB.uren||[]).filter(u=>!isSalesIngave(u) && inMaand(u.datum));
      const urenOmzetExcl = alleUren.reduce((s,u)=>s+(parseFloat(u.bedrag)||0),0);
      const btwFactor = DB.profiel?.urenZonderBtw ? 0 : 0.21;
      const urenOmzetIncl = Math.round(urenOmzetExcl * (1 + btwFactor) * 100) / 100;
      const totaalUren = alleUren.reduce((s,u)=>s+(parseFloat(u.uren)||0),0);
      set('mob-uren-omzet', fmt(urenOmzetExcl));
      set('mob-uren-omzet-incl', fmt(urenOmzetIncl));
      set('mob-uren-ingediend', alleUren.filter(u=>u.status==='ingediend').length);
      set('mob-uren-goedgekeurd', alleUren.filter(u=>u.status==='goedgekeurd').length);
      set('mob-uren-totaal', totaalUren % 1 === 0 ? totaalUren+'u' : totaalUren.toFixed(1)+'u');
    }
  }

  // Recente lijsten (5 meest recent)
  const recentEl = document.getElementById('mob-recente-lijsten');
  if(!recentEl) return;
  const alle = [...(DB.kassalijsten||[])].sort((a,b)=>(b.datum||'').localeCompare(a.datum||'')).slice(0,5);
  if(!alle.length){
    recentEl.innerHTML = '<div style="color:rgba(255,255,255,0.25);font-size:14px;text-align:center;padding:32px 0">Nog geen kassalijsten.</div>';
    return;
  }
  recentEl.innerHTML = alle.map(l=>{
    const statusClass = l.status==='goedgekeurd'?'goed':l.status==='afgekeurd'?'afgekeurd':l.status==='ingediend'?'ingediend':'open';
    const statusLabel = {goedgekeurd:'Goedgekeurd',afgekeurd:'Afgekeurd',ingediend:'Ingediend',open:'Openstaand'}[l.status]||l.status;
    const datum = l.datum?new Date(l.datum).toLocaleDateString('nl-NL',{day:'numeric',month:'short'}):'-';
    return '<div class="mob-lijst-item" onclick="mobOpenDetail(\''+l.id+'\')"><div><div class="mob-lijst-datum">'+datum+'</div><div class="mob-lijst-bedrag">'+fmt(l.totaalOmzet||0)+'</div></div><span class="mob-lijst-status '+statusClass+'">'+statusLabel+'</span></div>';
  }).join('');
}

// ---- Kassa ----
function initMobKassa(){
  _mobCatWaarden = {};
  const datumEl = document.getElementById('mob-kassa-datum');
  if(datumEl) datumEl.value = today();

  // Beginsaldo uit vorige dag
  const vorigeSaldo = berekenVorigEindsaldo();
  const beginEl = document.getElementById('mob-beginsaldo');
  if(beginEl) beginEl.value = vorigeSaldo>0 ? vorigeSaldo.toFixed(2).replace('.',',') : '';

  const eindsaldoEl = document.getElementById('mob-eindsaldo');
  if(eindsaldoEl) eindsaldoEl.value = '';
  const notitiesEl = document.getElementById('mob-notities');
  if(notitiesEl) notitiesEl.value = '';

  mobHerbereken();
  renderMobKassaHistorie();
}

// Historie onder het invoerformulier: iedereen met de kassa-module ziet dezelfde
// ingediende lijsten van dit bedrijf, met de ingevoerde begin- en eindsaldi.
function renderMobKassaHistorie(){
  const el = document.getElementById('mob-kassa-historie');
  if(!el) return;
  const lijsten = [...(DB.kassalijsten||[])]
    .sort((a,b)=>(b.datum||'').localeCompare(a.datum||''))
    .slice(0,10);
  if(!lijsten.length){
    el.innerHTML = '<div style="color:rgba(255,255,255,0.25);font-size:14px;text-align:center;padding:24px 0">Nog geen kassalijsten.</div>';
    return;
  }
  el.innerHTML = lijsten.map(l=>{
    const statusClass = l.status==='goedgekeurd'?'goed':l.status==='afgekeurd'?'afgekeurd':l.status==='ingediend'?'ingediend':'open';
    const statusLabel = {goedgekeurd:'Goedgekeurd',afgekeurd:'Afgekeurd',ingediend:'Ingediend',open:'Openstaand'}[l.status]||l.status;
    const datum = l.datum?new Date(l.datum).toLocaleDateString('nl-NL',{weekday:'short',day:'numeric',month:'short'}):'-';
    const heeftTelling = l.eindsaldo!==undefined && l.eindsaldo!==null && l.eindsaldo!=='';
    const begin = parseFloat(l.beginsaldo||0);
    const eind  = parseFloat(l.eindsaldo||0);
    const door  = l.ingevoerdDoor ? ' · '+esc(l.ingevoerdDoor) : '';
    // Oude lijsten hebben geen kastelling — toon dan gewoon de omzet.
    const bedrag = heeftTelling
      ? fmt(begin)+' → '+fmt(eind)
      : fmt(l.totaalOmzetIncl||l.totaalOmzet||0);
    return '<div class="mob-lijst-item" onclick="mobOpenDetail(\''+l.id+'\')">'
      +'<div><div class="mob-lijst-datum">'+datum+door+'</div>'
      +'<div class="mob-lijst-bedrag" style="font-size:14px;">'+bedrag+'</div></div>'
      +'<span class="mob-lijst-status '+statusClass+'">'+statusLabel+'</span></div>';
  }).join('');
}

function bouwMobCatGrid(){
  const grid = document.getElementById('mob-cat-grid');
  if(!grid) return;
  grid.innerHTML = KASSA_CATEGORIEEN.map(cat=>{
    return '<button class="mob-cat-btn" id="mob-cat-'+cat.replace(/[^a-z0-9]/gi,'_')+'" onclick="mobOpenCat(\''+cat+'\')"><div class="mob-cat-naam">'+cat+'</div><div class="mob-cat-bedrag leeg" id="mob-cat-bedrag-'+cat.replace(/[^a-z0-9]/gi,'_')+'">€ 0</div></button>';
  }).join('');
}

function mobUpdateCatBtn(cat){
  const safeId = cat.replace(/[^a-z0-9]/gi,'_');
  const btn = document.getElementById('mob-cat-'+safeId);
  const bedragEl = document.getElementById('mob-cat-bedrag-'+safeId);
  const val = parseFloat(_mobCatWaarden[cat]||0);
  if(btn) btn.classList.toggle('heeft-waarde', val>0);
  if(bedragEl){
    bedragEl.className = 'mob-cat-bedrag'+(val>0?'':' leeg');
    bedragEl.textContent = '€ '+val.toFixed(0);
  }
}

function mobHerbereken(){
  // Komma én punt: de velden zijn type="text" + inputmode="decimal" (zie CLAUDE.md)
  const begin = _parseBedragInvoer(document.getElementById('mob-beginsaldo')?.value);
  const eind = _parseBedragInvoer(document.getElementById('mob-eindsaldo')?.value);
  const verschilEl = document.getElementById('mob-kassa-verschil-val');
  if(verschilEl){
    const v = eind - begin;
    const isNul = !document.getElementById('mob-eindsaldo')?.value;
    verschilEl.textContent = isNul ? '—' : (v>=0?'+':'')+fmt(v);
    verschilEl.style.color = isNul ? 'rgba(255,255,255,0.45)' : v>=0 ? '#34d399' : '#f87171';
  }
}

// ---- Numpad ----
function mobOpenCat(cat){
  _mobActieveCat = cat;
  _mobNumpadWaarde = String(parseFloat(_mobCatWaarden[cat]||0)||'');
  document.getElementById('mob-input-titel').textContent = cat;
  mobNumpadDisplay();
  document.getElementById('mob-input-overlay').classList.add('open');
}

function mobNumpadDisplay(){
  const displayEl = document.getElementById('mob-input-display');
  if(displayEl){
    const val = parseFloat(_mobNumpadWaarde)||0;
    displayEl.textContent = '€ '+(_mobNumpadWaarde===''?'0':_mobNumpadWaarde);
  }
}

function mobNumpad(key){
  if(key==='cancel'){
    document.getElementById('mob-input-overlay').classList.remove('open');
    return;
  }
  if(key==='ok'){
    if(_mobActieveCat){
      const val = parseFloat(_mobNumpadWaarde)||0;
      if(val>0) _mobCatWaarden[_mobActieveCat]=val;
      else delete _mobCatWaarden[_mobActieveCat];
      mobUpdateCatBtn(_mobActieveCat);
      mobHerbereken();
    }
    document.getElementById('mob-input-overlay').classList.remove('open');
    return;
  }
  if(key==='del'){
    _mobNumpadWaarde = _mobNumpadWaarde.slice(0,-1);
  } else if(key==='.'){
    if(!_mobNumpadWaarde.includes('.')) _mobNumpadWaarde += '.';
  } else {
    // Max 2 decimalen
    if(_mobNumpadWaarde.includes('.')){
      const parts = _mobNumpadWaarde.split('.');
      if(parts[1].length >= 2) return;
    }
    _mobNumpadWaarde += key;
  }
  mobNumpadDisplay();
}

function mobSlaKassaOp(){
  if(!checkOnline()) return;
  const datum = document.getElementById('mob-kassa-datum')?.value;
  if(!datum){ toast('Selecteer een datum.','error'); return; }

  const begin = _parseBedragInvoer(document.getElementById('mob-beginsaldo')?.value);
  const eindsaldo = _parseBedragInvoer(document.getElementById('mob-eindsaldo')?.value);
  const notities = document.getElementById('mob-notities')?.value||'';
  const naam = _actieveKassier?.naam||'Kassier';

  // BTW berekening — identiek aan slaKassaOp desktop
  const kassaBtwTarief = parseInt(DB.profiel?.btwStandaard||'9');
  const omzetIncl = eindsaldo - begin;
  const omzetExcl = kassaBtwTarief > 0 ? omzetIncl / (1 + kassaBtwTarief / 100) : omzetIncl;
  const omzetBtw  = omzetIncl - omzetExcl;

  if(omzetIncl <= 0){ toast('Eindsaldo moet hoger zijn dan beginsaldo.','error'); return; }

  const nieuw = {
    id: 'kassa_'+uid(), // uid() = tijd + random; Date.now() alleen botst tussen toestellen (#31)
    datum,
    ingevoerdDoor: naam,
    ingevoerdOp: new Date().toISOString(),
    status: 'ingediend',
    beginsaldo: begin,
    eindsaldo: eindsaldo||0,
    verwacht: begin,
    verschil: eindsaldo ? eindsaldo-begin : 0,
    totContant: 0,
    totPin: 0,
    totUitgaven: 0,
    totaalOmzet: omzetExcl,      // excl BTW
    totaalOmzetIncl: omzetIncl,  // incl BTW
    omzetBtw,
    btwTarief: kassaBtwTarief,
    categorieen: [],
    uitgaven: [],
    notities,
  };

  if(!DB.kassalijsten) DB.kassalijsten=[];
  DB.kassalijsten.push(nieuw);
  slaKassalijstOpCloud(nieuw);
  localStorage.setItem(storageKey(), JSON.stringify(DB));
  toast('Kassalijst van '+datum+' ingediend. ✓','success');
  initMobKassa();
  mobNav('overzichten');
}

// ---- Facturen ----
function renderMobFacturen(){
  // Herlaad data vers uit Firebase voor actuele factuurinformatie
  if(window.FB && huidigBedrijf){
    fbAanroep(fb=>fb.laadAlles(huidigBedrijf)).then(json=>{
      try{
        const d = JSON.parse(json||'{}');
        if(d.verkoop) DB.verkoop = d.verkoop;
        if(d.inkoop) DB.inkoop = d.inkoop;
        // Sales-ingaves staan in het uren-document; vers ophalen zodat de
        // status (goedgekeurd/afgewezen door de eigenaar) actueel is.
        if(d.uren) DB.uren = d.uren;
      }catch(e){}
      _renderMobFacturenIntern();
    }).catch(()=>_renderMobFacturenIntern());
  } else {
    _renderMobFacturenIntern();
  }
}

// "27 nov" — dag-string (YYYY-MM-DD) of ISO-tijdstempel; leeg/ongeldig → ''.
function _mobKorteDatum(s){
  if(!s) return '';
  const d = new Date(String(s).length === 10 ? s + 'T12:00:00' : s);
  return isNaN(d) ? String(s) : d.toLocaleDateString('nl-NL',{day:'numeric',month:'short'});
}

// Bouwt één factuurregel met knoppen eronder: altijd "Bekijk factuur", plus de
// actieknop. `actie` is 'betaald', 'terugdraaien' of null (geen actieknop).
function _mobFactuurRegel(f, {regel, bedragKleur, actie}){
  const bekijk = `<button class="mob-factuur-btn bekijk" onclick="mobToonFactuur('${f.id}')">📄 Bekijk factuur</button>`;
  const knop = actie === 'betaald'
    ? `<button class="mob-factuur-btn" onclick="mobMeldFactuurBetaald('${f.id}')">✓ Betaald</button>`
    : actie === 'terugdraaien'
    ? `<button class="mob-factuur-btn terug" onclick="mobDraaiFactuurTerug('${f.id}')">↩ Terugdraaien</button>`
    : '';
  return `<div class="mob-lijst-item mob-factuur-item">
    <div class="mob-factuur-top">
      <div>
        <div class="mob-lijst-datum">${regel}</div>
        <div class="mob-lijst-bedrag" style="font-size:15px;">${esc(f.nummer||f.id)}</div>
      </div>
      <span style="font-size:15px;font-weight:700;color:${bedragKleur};white-space:nowrap;flex-shrink:0;">${fmt(f.totaalIncl??f.totaal??0)}</span>
    </div>
    <div class="mob-factuur-knoppen">${bekijk}${knop}</div>
  </div>`;
}

// ---- Factuur bekijken / downloaden vanaf de telefoon ----
// Toont het factuurdocument in een venster binnen de app i.p.v. window.open():
// een geïnstalleerde PWA op iOS opent een leeg pop-upvenster niet betrouwbaar.
// Het document zelf komt uit bouwVerkoopFactuurDocument() (facturen.js), dus de
// kassier ziet precies de factuur die de eigenaar met "📄 Factuur" opent.
// Alleen-lezen: hier wordt niets geboekt of opgeslagen.
let _mobFactuurHtml = null, _mobFactuurNaam = '';

function mobToonFactuur(id){
  const f = (DB.verkoop||[]).find(x=>x.id===id);
  if(!f){ toast('Factuur niet gevonden — ververs de lijst.','error'); return; }

  _mobFactuurHtml = bouwVerkoopFactuurDocument(f);
  _mobFactuurNaam = 'Factuur-' + String(f.nummer||f.id).replace(/[^\w\-]+/g,'_') + '.html';

  const viewer = document.getElementById('mob-factuur-viewer');
  const frame  = document.getElementById('mob-factuur-frame');
  document.getElementById('mob-factuur-titel').textContent = 'Factuur ' + (f.nummer||'');
  // De eigen afdrukknop in het document is hier overbodig: de balk bovenin heeft
  // er al een. In het gedownloade bestand blijft hij wel staan.
  frame.onload = _mobSchaalFactuur;
  frame.srcdoc = _mobFactuurHtml.replace('</head>','<style>.print-btn{display:none!important}</style></head>');
  viewer.classList.add('open');
  document.body.style.overflow = 'hidden';
}

// Het document is A4-breed (794px). Op een telefoon verkleinen we het hele
// document zodat de factuur in één keer in beeld staat, net als een PDF.
function _mobSchaalFactuur(){
  const frame = document.getElementById('mob-factuur-frame');
  const wrap  = document.getElementById('mob-factuur-schaal');
  const doc   = frame?.contentDocument;
  if(!frame || !wrap || !doc) return;
  const hoogte = Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight||0, 1123);
  const schaal = Math.min(1, (wrap.parentElement.clientWidth - 16) / 794);
  frame.style.height = hoogte + 'px';
  frame.style.transform = `scale(${schaal})`;
  wrap.style.width  = (794*schaal) + 'px';
  wrap.style.height = (hoogte*schaal) + 'px';
}

function mobSluitFactuur(){
  document.getElementById('mob-factuur-viewer')?.classList.remove('open');
  const frame = document.getElementById('mob-factuur-frame');
  if(frame){ frame.onload = null; frame.srcdoc = ''; }
  document.body.style.overflow = '';
  _mobFactuurHtml = null;
}

// Slaat de factuur op als bestand op de telefoon. Openen kan daarna in elke
// browser, en via de knop onderaan het document ook als PDF bewaren.
function mobDownloadFactuur(){
  if(!_mobFactuurHtml) return;
  const url = URL.createObjectURL(new Blob([_mobFactuurHtml], {type:'text/html'}));
  const a = document.createElement('a');
  a.href = url;
  a.download = _mobFactuurNaam;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 10000);
}

// Opent het afdrukmenu van de telefoon; daar kies je "Opslaan als PDF"
// (Android) of deel/bewaar je de PDF (iPhone).
function mobPrintFactuur(){
  const w = document.getElementById('mob-factuur-frame')?.contentWindow;
  if(!w){ toast('De factuur is nog niet geladen.','warning'); return; }
  w.focus();
  w.print();
}

window.addEventListener('resize', ()=>{
  if(document.getElementById('mob-factuur-viewer')?.classList.contains('open')) _mobSchaalFactuur();
});

// Sales-formulier open/dicht. Zonder argument wisselen, met true/false vastzetten.
function mobToggleSalesForm(open){
  const form = document.getElementById('mob-sales-form');
  const btn = document.getElementById('mob-sales-open-btn');
  if(!form) return;
  const toon = (typeof open === 'boolean') ? open : form.hidden;
  form.hidden = !toon;
  if(btn){
    btn.textContent = toon ? 'Sluiten' : '+ Sales invullen';
    btn.setAttribute('aria-expanded', String(toon));
  }
}

function _renderMobFacturenIntern(){
  const modules = mobGetModules();
  const salesSectie = document.getElementById('mob-sales-sectie');
  if(salesSectie){
    salesSectie.style.display = modules.includes('sales') ? '' : 'none';
    if(modules.includes('sales')) renderMobSales();
    // Zonder factuurlijsten is het formulier het enige op dit tabblad: dan open.
    if(modules.includes('sales') && !modules.includes('facturen')) mobToggleSalesForm(true);
  }
  // De factuurlijsten tonen bedrijfsfacturen; wie alleen 'sales' heeft, ziet ze niet.
  const lijstenEl = document.getElementById('mob-facturen-lijsten');
  if(lijstenEl) lijstenEl.style.display = modules.includes('facturen') ? '' : 'none';
  if(!modules.includes('facturen')) return;

  const facturen = (DB.verkoop||[]).filter(f=>f);
  const nu = new Date();

  // Top klanten (op totaal gefactureerd, incl. BTW). Handmatige verkoopfacturen
  // hebben alleen totaalIncl, uren-/salesfacturen ook totaal — op f.totaal
  // alleen kwam een handmatige factuur hier als € 0,00 binnen.
  const klantTotaal = {};
  facturen.forEach(f=>{
    const naam = f.klant||'Onbekend';
    klantTotaal[naam] = (klantTotaal[naam]||0) + (parseFloat(f.totaalIncl??f.totaal)||0);
  });
  const topKlanten = Object.entries(klantTotaal)
    .sort((a,b)=>b[1]-a[1]).slice(0,5);

  const topEl = document.getElementById('mob-top-klanten');
  if(topEl){
    if(!topKlanten.length){
      topEl.innerHTML = '<div style="color:rgba(255,255,255,0.25);font-size:14px;padding:16px 0">Geen facturen gevonden.</div>';
    } else {
      topEl.innerHTML = topKlanten.map(([naam,totaal],i)=>`
        <div class="mob-lijst-item" style="cursor:default;">
          <div>
            <div class="mob-lijst-datum">#${i+1}</div>
            <div class="mob-lijst-bedrag" style="font-size:15px;">${esc(naam)}</div>
          </div>
          <span style="font-size:16px;font-weight:700;color:#34d399;white-space:nowrap;flex-shrink:0;margin-left:12px;">${fmt(totaal)}</span>
        </div>`).join('');
    }
  }

  // Vervallen facturen
  const vervallen = facturen.filter(f=>{
    if(!f.vervaldatum || f.status==='betaald') return false;
    return new Date(f.vervaldatum) < nu;
  }).sort((a,b)=>a.vervaldatum.localeCompare(b.vervaldatum));

  const vervalEl = document.getElementById('mob-vervallen');
  if(vervalEl){
    if(!vervallen.length){
      vervalEl.innerHTML = '<div style="color:rgba(255,255,255,0.25);font-size:14px;padding:16px 0">Geen vervallen facturen.</div>';
    } else {
      vervalEl.innerHTML = vervallen.slice(0,10).map(f=>{
        const dagen = Math.floor((nu - new Date(f.vervaldatum))/(1000*60*60*24));
        return _mobFactuurRegel(f, {
          regel: `${esc(f.klant||'Onbekend')} · ${dagen} dag${dagen===1?'':'en'} over`,
          bedragKleur: '#f87171',
          actie: 'betaald'
        });
      }).join('');
    }
  }

  // Open facturen (niet betaald, niet vervallen)
  const open = facturen.filter(f=>{
    if(f.status==='betaald') return false;
    if(f.vervaldatum && new Date(f.vervaldatum) < nu) return false;
    return true;
  }).sort((a,b)=>(a.vervaldatum||'').localeCompare(b.vervaldatum||''));

  const openEl = document.getElementById('mob-open-facturen');
  if(openEl){
    if(!open.length){
      openEl.innerHTML = '<div style="color:rgba(255,255,255,0.25);font-size:14px;padding:16px 0">Geen openstaande facturen.</div>';
    } else {
      openEl.innerHTML = open.slice(0,10).map(f=>_mobFactuurRegel(f, {
        regel: `${esc(f.klant||'Onbekend')}${f.vervaldatum?' · vervalt '+_mobKorteDatum(f.vervaldatum):''}`,
        bedragKleur: '#60a5fa',
        actie: 'betaald'
      })).join('');
    }
  }

  // Alle betaalde facturen in één lijst — wie hem op betaald zette (zelf, een
  // collega, de eigenaar of via de bank) maakt voor het zien niet uit.
  // Alleen de terugdraaiknop is persoonlijk: die staat alleen bij een betaling
  // die je zelf gemeld hebt, zodat je een misklik kunt herstellen. Een betaling
  // van iemand anders of een afgeletterde bankregel mag hier nooit ongedaan.
  const mijnEmail = String(_actieveKassier?.email||'').toLowerCase();
  const doorMij = f => !!mijnEmail && !!f.handmatigBetaald &&
    String(f.betaaldDoorKassier?.email||'').toLowerCase() === mijnEmail;
  const betaald = facturen.filter(f=>f.status==='betaald')
    .sort((a,b)=>String(b.betaaldOp||b.datum||'').localeCompare(String(a.betaaldOp||a.datum||'')));

  const betaaldEl = document.getElementById('mob-betaald');
  if(betaaldEl){
    if(!betaald.length){
      betaaldEl.innerHTML = '<div style="color:rgba(255,255,255,0.25);font-size:14px;padding:16px 0">Geen betaalde facturen.</div>';
    } else {
      betaaldEl.innerHTML = betaald.slice(0,20).map(f=>{
        const mij = doorMij(f);
        const door = mij ? ' door jou' : f.betaaldDoorKassier?.naam ? ' door '+esc(f.betaaldDoorKassier.naam) : '';
        return _mobFactuurRegel(f, {
          regel: `${esc(f.klant||'Onbekend')} · betaald ${esc(_mobKorteDatum(f.betaaldOp))}${door}`,
          bedragKleur: '#34d399',
          actie: mij ? 'terugdraaien' : null
        });
      }).join('');
    }
  }
}

// ---- Factuur op betaald zetten vanaf de telefoon ----
// De boeking zelf gebeurt in één Firestore-transactie (markeerFactuurBetaald in
// firebase-config.js): factuur én grootboek tegelijk, of geen van beide. Hier
// staat alleen de bevestiging en de terugkoppeling — nooit een eigen boeking,
// want save() vanaf een kassiertoestel zou het hele main-document overschrijven.
async function _mobZetFactuurStatus(factuurId, richting){
  if(!checkOnline()) return;
  const f = (DB.verkoop||[]).find(x=>x.id===factuurId);
  if(!f){ toast('Factuur niet gevonden — ververs de lijst.','error'); return; }

  const bedrag = fmt(f.totaalIncl||f.totaal||0);
  const ok = richting > 0
    ? await bevestig(
        `Factuur ${f.nummer||''} van ${f.klant||'onbekend'} — ${bedrag} — op betaald zetten?`,
        'Betaald melden', 'Ja, betaald')
    : await bevestig(
        `Betaling van factuur ${f.nummer||''} (${bedrag}) terugdraaien? De factuur komt weer open te staan.`,
        'Terugdraaien', 'Terugdraaien');
  if(!ok) return;

  toonSyncStatus('opslaan');
  const kassier = {
    naam: _actieveKassier?.naam || '',
    email: _actieveKassier?.email || '',
  };

  try {
    const antwoord = await fbAanroep(fb=>
      fb.markeerFactuurBetaald(huidigBedrijf, factuurId, richting, JSON.stringify(kassier))
    );
    const res = JSON.parse(antwoord||'{}');
    if(!res.ok){
      toonSyncStatus('fout');
      toast(res.reden || 'De boeking is niet doorgevoerd.','error',7000);
      // Verse stand ophalen: de weigering komt meestal doordat dit scherm
      // achterloopt op de werkelijkheid.
      renderMobFacturen();
      return;
    }
    toonSyncStatus('opgeslagen');
    toast(richting > 0
      ? `Factuur betaald — ${fmt(res.bedrag)} van Debiteuren naar ${res.bankNaam}.`
      : 'Betaling teruggedraaid — de factuur staat weer open.',
      'success', 5000);
  } catch(e){
    toonSyncStatus('fout');
    toast('Boeking mislukt — controleer je verbinding en probeer opnieuw.','error',7000);
    console.error('[mobZetFactuurStatus]', e);
  }
  // Altijd vers herladen: de transactie heeft de cloud gewijzigd, niet DB.
  renderMobFacturen();
}

function mobMeldFactuurBetaald(id){ return _mobZetFactuurStatus(id, 1); }
function mobDraaiFactuurTerug(id){ return _mobZetFactuurStatus(id, -1); }

// ---- Uploads ----
let _mobHuidigBestand = null; // { naam, type, size, base64 }

function initMobUploads(){
  mobResetUpload();
  laadMobUploads();
}

// Max base64 grootte voor Firestore (~680KB origineel = ~900KB base64)
const UPLOAD_MAX_BASE64 = 900000;

function mobToonBestandPreview(naam, type, base64, origGrootte){
  _mobHuidigBestand = { naam, type, size: origGrootte, base64 };

  const preview = document.getElementById('mob-upload-preview');
  if(preview) preview.style.display = 'block';

  const naamEl = document.getElementById('mob-upload-bestandsnaam');
  if(naamEl) naamEl.textContent = naam;

  const groottEl = document.getElementById('mob-upload-bestandsgrootte');
  if(groottEl){
    const kb = Math.round(base64.length * 0.75 / 1024);
    const origKb = Math.round(origGrootte / 1024);
    if(kb < origKb - 10){
      groottEl.textContent = origKb+'KB → gecomprimeerd naar '+kb+'KB';
    } else {
      groottEl.textContent = kb < 1024 ? kb+'KB' : (kb/1024).toFixed(1)+'MB';
    }
  }

  const thumbEl = document.getElementById('mob-upload-thumb');
  if(thumbEl){
    if(type.startsWith('image/')){
      thumbEl.innerHTML = '<img src="'+base64+'" style="width:100%;height:100%;object-fit:cover;border-radius:10px;">';
    } else {
      thumbEl.innerHTML = '📄';
    }
  }
}

function mobComprimeerAfbeelding(dataUrl, maxBase64, kwaliteit, callback){
  const img = new Image();
  img.onload = function(){
    let breedte = img.width;
    let hoogte = img.height;
    // Verklein als te groot (max 1600px breed)
    const maxPx = 1600;
    if(breedte > maxPx){
      hoogte = Math.round(hoogte * maxPx / breedte);
      breedte = maxPx;
    }
    const canvas = document.createElement('canvas');
    canvas.width = breedte;
    canvas.height = hoogte;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, breedte, hoogte);
    let result = canvas.toDataURL('image/jpeg', kwaliteit);
    // Als nog steeds te groot: verklein verder
    if(result.length > maxBase64 && kwaliteit > 0.3){
      mobComprimeerAfbeelding(result, maxBase64, kwaliteit - 0.15, callback);
    } else {
      callback(result);
    }
  };
  img.src = dataUrl;
}

function mobFileGekozen(input){
  const file = input.files[0];
  if(!file) return;

  const maxMB = 20;
  if(file.size > maxMB * 1024 * 1024){
    toast('Bestand is te groot (max '+maxMB+'MB).','error');
    input.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e){
    const dataUrl = e.target.result;

    if(file.type.startsWith('image/')){
      // Afbeelding: automatisch comprimeren als te groot
      if(dataUrl.length > UPLOAD_MAX_BASE64){
        toast('Afbeelding wordt gecomprimeerd...', 'laden');
        mobComprimeerAfbeelding(dataUrl, UPLOAD_MAX_BASE64, 0.75, function(gecomprimeerd){
          if(gecomprimeerd.length > UPLOAD_MAX_BASE64){
            toast('Foto is na compressie nog te groot. Maak een kleinere foto.','error');
            input.value = '';
            return;
          }
          mobToonBestandPreview(file.name, file.type, gecomprimeerd, file.size);
        });
      } else {
        mobToonBestandPreview(file.name, file.type, dataUrl, file.size);
      }
    } else if(file.type === 'application/pdf'){
      // PDF: niet comprimeerbaar, check grootte
      if(dataUrl.length > UPLOAD_MAX_BASE64){
        const mb = (file.size/1024/1024).toFixed(1);
        toast('PDF is te groot ('+mb+'MB). Gebruik een kleinere PDF of comprimeer hem eerst.','error');
        input.value = '';
        return;
      }
      mobToonBestandPreview(file.name, file.type, dataUrl, file.size);
    } else {
      // Ander type: gewoon proberen
      if(dataUrl.length > UPLOAD_MAX_BASE64){
        toast('Bestand is te groot voor upload (max ~650KB).','error');
        input.value = '';
        return;
      }
      mobToonBestandPreview(file.name, file.type, dataUrl, file.size);
    }
  };
  reader.readAsDataURL(file);
}

function mobResetUpload(){
  _mobHuidigBestand = null;
  const preview = document.getElementById('mob-upload-preview');
  if(preview) preview.style.display = 'none';
  const input = document.getElementById('mob-file-input');
  if(input) input.value = '';
  const omschr = document.getElementById('mob-upload-omschrijving');
  if(omschr) omschr.value = '';
}

function mobStuurUpload(){
  if(!checkOnline()) return;
  if(!_mobHuidigBestand){ toast('Kies eerst een bestand.','error'); return; }
  const btn = document.getElementById('mob-upload-btn');

  function herstelKnop(){
    if(btn){ btn.disabled=false; btn.textContent='⬆  Uploaden'; }
  }

  // PDF waarschuwing — niet comprimeerbaar, kan te groot zijn
  if((_mobHuidigBestand.type||'').includes('pdf')){
    const kb = Math.round((_mobHuidigBestand.base64||'').length * 0.75 / 1024);
    if(kb > 600){
      toast(`PDF te groot (${kb}KB). Maak een foto van het document in plaats van PDF upload.`,'error');
      return;
    }
  }

  if(btn){ btn.disabled = true; btn.textContent = 'Bezig...'; }

  const omschr = document.getElementById('mob-upload-omschrijving')?.value||'';
  const bonData = {
    id: 'bon_'+uid(), // uid() = tijd + random; Date.now() alleen botst tussen toestellen (#31)
    naam: _mobHuidigBestand.naam,
    type: _mobHuidigBestand.type,
    bestand: _mobHuidigBestand.base64,
    omschrijving: omschr,
    uploadedBy: _actieveKassier?.naam||'Kassier',
    uploadedAt: new Date().toISOString()
  };

  // Timeout na 30 seconden
  const timeout = setTimeout(()=>{
    toast('Upload time-out. Probeer opnieuw.','error');
    herstelKnop();
  }, 30000);

  // Check bestandsgrootte vóór upload — Firestore limiet ~650KB
  const base64Bytes = Math.round((_mobHuidigBestand.base64||'').length * 0.75);
  const maxBytes = 650000;
  if(base64Bytes > maxBytes){
    const kb = Math.round(base64Bytes / 1024);
    toast(`Bestand te groot (${kb}KB). Maximum is 650KB. Maak een kleinere foto of gebruik JPEG.`, 'error');
    herstelKnop();
    return;
  }

  fbAanroep(fb=>fb.uploadBon(huidigBedrijf, JSON.stringify(bonData)))
    .then(json=>{
      clearTimeout(timeout);
      try{
        const r = JSON.parse(json||'{}');
        if(r.ok){
          toast('Geüpload: '+r.naam+' ✓','success');
          mobResetUpload();
          laadMobUploads();
        } else {
          toast('Upload mislukt — probeer opnieuw.','error');
        }
      }catch(e){ toast('Upload mislukt.','error'); }
      herstelKnop();
    })
    .catch(err=>{
      clearTimeout(timeout);
      const msg = err?.message||'';
      if(msg.includes('te groot') || msg.includes('size')){
        toast('Bestand te groot. Gebruik een kleinere afbeelding (max 650KB).','error');
      } else {
        toast('Geen verbinding. Verbind met internet en probeer opnieuw.','error');
      }
      herstelKnop();
    });
}

function laadMobUploads(){
  const listEl = document.getElementById('mob-uploads-lijst');
  if(!listEl) return;
  listEl.innerHTML = '<div style="color:rgba(255,255,255,0.25);font-size:14px;text-align:center;padding:24px 0;">Laden...</div>';

  fbAanroep(fb=>fb.laadUploads(huidigBedrijf))
    .then(json=>{
      try{
        const uploads = JSON.parse(json||'[]');
        console.log('[Bonnen] Kassier ziet '+uploads.length+' uploads voor bedrijf: '+huidigBedrijf);
        renderMobUploadsList(uploads);
      }catch(e){ renderMobUploadsList([]); }
    })
    .catch(()=>renderMobUploadsList([]));
}

function renderMobUploadsList(uploads){
  const listEl = document.getElementById('mob-uploads-lijst');
  if(!listEl) return;
  if(!uploads.length){
    listEl.innerHTML = '<div style="color:rgba(255,255,255,0.25);font-size:14px;text-align:center;padding:24px 0;">Nog geen uploads.</div>';
    return;
  }
  window._mobBonnenData = uploads;
  listEl.innerHTML = uploads.slice(0,20).map((u,i)=>{
    const datum = u.uploadedAt ? new Date(u.uploadedAt).toLocaleDateString('nl-NL',{day:'numeric',month:'short'}) : '-';
    const isAfb = (u.type||'').startsWith('image/');
    const icon = isAfb ? '&#128444;' : '&#128196;';
    const heeftUrl = !!(u.bestandData || u.viewUrl);
    return '<div onclick="mobOpenBon('+i+')" style="'
      +'display:flex;align-items:flex-start;gap:10px;'
      +'background:rgba(255,255,255,0.05);'
      +'border:1px solid rgba(255,255,255,0.08);'
      +'border-radius:12px;padding:14px 12px;margin-bottom:10px;'
      +'cursor:'+(heeftUrl?'pointer':'default')+';">'
      +'<div style="font-size:26px;flex-shrink:0;line-height:1.2;">'+icon+'</div>'
      +'<div style="flex:1;min-width:0;overflow:hidden;">'
        +'<div style="font-size:13px;font-weight:600;color:#fff;'
          +'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
          +'margin-bottom:4px;">'+(u.naam||'Onbekend')+'</div>'
        +(u.omschrijving
          ? '<div style="font-size:12px;color:rgba(255,255,255,0.55);'
            +'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
            +'margin-bottom:4px;">'+u.omschrijving+'</div>'
          : '')
        +'<div style="font-size:11px;color:rgba(255,255,255,0.3);">'
          +datum+(u.uploadedBy?' &middot; '+u.uploadedBy:'')
        +'</div>'
      +'</div>'
      +(heeftUrl ? '<div style="font-size:13px;color:rgba(255,255,255,0.3);flex-shrink:0;padding-top:3px;padding-left:6px;">&#8599;</div>' : '')
    +'</div>';
  }).join('');
}

function mobOpenBon(idx){
  const bon = (window._mobBonnenData||[])[idx];
  if(!bon) return;
  const url = bon.bestandData || bon.viewUrl || '';
  if(!url){ toast('Bestand niet beschikbaar.','warning'); return; }
  try{
    const w = window.open('','_blank');
    if((bon.type||'').startsWith('image/')){
      w.document.write('<html><body style="margin:0;background:#000;display:flex;justify-content:center;align-items:center;min-height:100vh;"><img src="'+url+'" style="max-width:100%;max-height:100vh;object-fit:contain;"></body></html>');
    } else {
      w.document.write('<html><body style="margin:0;height:100vh;"><embed src="'+url+'" width="100%" height="100%" type="application/pdf"></body></html>');
    }
    w.document.close();
  }catch(e){ toast('Kan bestand niet openen.','error'); }
}

// ---- Overzichten ----
function mobSetFilter(filter){
  _mobFilter = filter;
  document.querySelectorAll('.mob-filter-pill').forEach(el=>{
    el.classList.toggle('active', el.getAttribute('onclick')==="mobSetFilter('"+filter+"')");
  });
  renderMobOverzichten();
}

function renderMobOverzichten(){
  const listEl = document.getElementById('mob-overzicht-lijst');
  if(!listEl) return;
  let lijsten = [...(DB.kassalijsten||[])].sort((a,b)=>(b.datum||'').localeCompare(a.datum||''));
  if(_mobFilter) lijsten = lijsten.filter(l=>l.status===_mobFilter);
  if(!lijsten.length){
    listEl.innerHTML = '<div style="color:rgba(255,255,255,0.25);font-size:14px;text-align:center;padding:32px 0">Geen kassalijsten gevonden.</div>';
    return;
  }
  listEl.innerHTML = lijsten.map(l=>{
    const statusClass = l.status==='goedgekeurd'?'goed':l.status==='afgekeurd'?'afgekeurd':l.status==='ingediend'?'ingediend':'open';
    const statusLabel = {goedgekeurd:'Goedgekeurd',afgekeurd:'Afgekeurd',ingediend:'Ingediend',open:'Openstaand'}[l.status]||l.status;
    const datum = l.datum?new Date(l.datum).toLocaleDateString('nl-NL',{weekday:'short',day:'numeric',month:'short'}):'-';
    return '<div class="mob-lijst-item" onclick="mobOpenDetail(\''+l.id+'\')"><div><div class="mob-lijst-datum">'+datum+'</div><div class="mob-lijst-bedrag">'+fmt(l.totaalOmzet||0)+'</div></div><span class="mob-lijst-status '+statusClass+'">'+statusLabel+'</span></div>';
  }).join('');
}

function mobOpenDetail(id){
  const l = (DB.kassalijsten||[]).find(x=>x.id===id);
  if(!l) return;
  const overlay = document.getElementById('mob-detail-overlay');
  const contentEl = document.getElementById('mob-detail-content');
  if(!overlay||!contentEl) return;
  const datum = l.datum?new Date(l.datum).toLocaleDateString('nl-NL',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'-';
  const statusLabel = {goedgekeurd:'Goedgekeurd',afgekeurd:'Afgekeurd',ingediend:'Ingediend',open:'Openstaand'}[l.status]||l.status;
  let regelsHTML = '';
  if(l.categorieen?.length){
    regelsHTML += '<div class="mob-section-title" style="margin:16px 0 8px;">Diensten</div>';
    l.categorieen.forEach(c=>{
      if((parseFloat(c.contant)||0)+(parseFloat(c.pin)||0)>0){
        regelsHTML += '<div class="mob-detail-row"><span>'+c.naam+'</span><span>'+fmt((parseFloat(c.contant)||0)+(parseFloat(c.pin)||0))+'</span></div>';
      }
    });
  }
  // Beginsaldo/eindsaldo zijn wat de kassier zelf heeft ingetikt — die horen
  // bovenaan, zodat hij (en de eigenaar) zijn eigen invoer kan controleren.
  const dHeeftTelling = l.eindsaldo!==undefined && l.eindsaldo!==null && l.eindsaldo!=='';
  const dBegin = parseFloat(l.beginsaldo||0);
  const dEind  = parseFloat(l.eindsaldo||0);
  const saldoHTML = dHeeftTelling
    ? '<div class="mob-detail-row"><span>Beginsaldo</span><span>'+fmt(dBegin)+'</span></div>'
      +'<div class="mob-detail-row"><span>Eindsaldo</span><span>'+fmt(dEind)+'</span></div>'
      +'<div class="mob-detail-row"><span>Verschil (eind − begin)</span><span>'+fmt(dEind-dBegin)+'</span></div>'
    : '';

  contentEl.innerHTML = '<div class="mob-detail-titel">Kassalijst</div>'
    +'<div class="mob-detail-row"><span>Datum</span><span>'+datum+'</span></div>'
    +saldoHTML
    +'<div class="mob-detail-row"><span>Omzet excl. BTW</span><span>'+fmt(l.totaalOmzet||0)+'</span></div>'
    +(l.totaalOmzetIncl?'<div class="mob-detail-row"><span>Omzet incl. BTW</span><span>'+fmt(l.totaalOmzetIncl)+'</span></div>':'')
    +(l.omzetBtw?'<div class="mob-detail-row"><span>BTW '+(l.btwTarief||9)+'%</span><span>'+fmt(l.omzetBtw)+'</span></div>':'')
    +'<div class="mob-detail-row"><span>Status</span><span>'+statusLabel+'</span></div>'
    +(l.ingevoerdDoor?'<div class="mob-detail-row"><span>Ingevoerd door</span><span>'+l.ingevoerdDoor+'</span></div>':'')
    +(l.notities?'<div class="mob-detail-row"><span>Notities</span><span style="max-width:180px;text-align:right;">'+l.notities+'</span></div>':'')
    +regelsHTML;
  overlay.classList.add('open');
}

function mobSluitDetail(e){
  if(e.target===document.getElementById('mob-detail-overlay')){
    document.getElementById('mob-detail-overlay').classList.remove('open');
  }
}


