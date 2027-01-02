// ===== KASSALIJST =====
const KASSA_CATEGORIEEN = ['Knippen','Kleuren','Wassen & Föhnen','Stylen','Baardverzorging','Overig'];

function initKassalijst(){
  const datumEl = document.getElementById('kassa-datum');
  if(datumEl) datumEl.value = today();

  // Kassier naam
  const badge = document.getElementById('kassier-naam-badge');
  if(badge) badge.textContent = _loginRol==='kassier' ? '👤 ' + (_actieveKassier?.naam||'Kassier') : '🔑 Eigenaar';

  // Bouw categorieën op
  const catEl = document.getElementById('kassa-categorieen');
  if(catEl){
    catEl.innerHTML = KASSA_CATEGORIEEN.map((cat,i)=>kassaCatRij(cat, i)).join('');
  }

  // Bouw uitgaven op
  const uitEl = document.getElementById('kassa-uitgaven');
  if(uitEl) uitEl.innerHTML = '';

  // Beginsaldo uit vorige dag
  const vorigeSaldo = berekenVorigEindsaldo();
  const beginEl = document.getElementById('kassa-beginsaldo');
  if(beginEl) beginEl.value = vorigeSaldo > 0 ? vorigeSaldo.toFixed(2) : '';

  herberekeKassa();
}

// Eindsaldo van de laatste lijst, ook als die nog niet is goedgekeurd: anders telt de omzet van
// een lijst die nog openstaat bij de volgende lijst dubbel mee.
function berekenVorigEindsaldo(){
  const laatste = alleKassalijsten()
    .filter(k=>k.status!=='afgewezen' && k.status!=='afgekeurd' && k.eindsaldo)
    .sort((a,b)=>b.datum.localeCompare(a.datum) || String(b.ingevoerdOp||'').localeCompare(String(a.ingevoerdOp||'')))[0];
  return laatste ? parseFloat(laatste.eindsaldo) : 0;
}

function kassaCatRij(naam, idx){
  return `<div class="kassa-cat-rij" id="kcr-${idx}" style="display:grid;grid-template-columns:1fr 80px 90px 90px 24px;gap:6px;align-items:center;margin-bottom:6px;">
    <input type="text" value="${naam}" placeholder="Categorie" style="font-size:12px;" oninput="herberekeKassa()">
    <input type="number" placeholder="Aantal" min="0" style="font-size:12px;text-align:center;font-family:var(--mono);" oninput="herberekeKassa()">
    <input type="number" placeholder="Contant" step="0.01" style="font-size:12px;text-align:right;font-family:var(--mono);" oninput="herberekeKassa()">
    <input type="number" placeholder="Pin/Kaart" step="0.01" style="font-size:12px;text-align:right;font-family:var(--mono);" oninput="herberekeKassa()">
    <button onclick="document.getElementById('kcr-${idx}').remove();herberekeKassa()" style="background:none;border:none;color:var(--danger);cursor:pointer;">✕</button>
  </div>`;
}

function voegKassaCategorieToeBetaling(){
  const el = document.getElementById('kassa-categorieen');
  const idx = Date.now();
  const div = document.createElement('div');
  div.innerHTML = kassaCatRij('', idx);
  el.appendChild(div.firstElementChild);
}

function voegKassaUitgaafToe(){
  const el = document.getElementById('kassa-uitgaven');
  const idx = Date.now();
  const div = document.createElement('div');
  div.style.cssText = 'display:grid;grid-template-columns:1fr 90px 24px;gap:6px;align-items:center;margin-bottom:6px;';
  div.innerHTML = `
    <input type="text" placeholder="Omschrijving uitgave" style="font-size:12px;" oninput="herberekeKassa()">
    <input type="number" placeholder="Bedrag" step="0.01" style="font-size:12px;text-align:right;font-family:var(--mono);" oninput="herberekeKassa()">
    <button onclick="this.closest('div').remove();herberekeKassa()" style="background:none;border:none;color:var(--danger);cursor:pointer;">✕</button>`;
  el.appendChild(div);
}

function herberekeKassa(){
  const begin    = parseFloat(document.getElementById('kassa-beginsaldo')?.value)||0;
  const eindsaldo= parseFloat(document.getElementById('kassa-eindsaldo')?.value)||0;
  const verwacht = begin; // Simpel: verwacht = beginsaldo (geen uitgaven/inkomsten apart)
  const verschil = eindsaldo > 0 ? eindsaldo - begin : 0;

  const verwEl = document.getElementById('kassa-af-verwacht');
  if(verwEl) verwEl.textContent = fmt(begin);

  const verschilEl = document.getElementById('kassa-af-verschil');
  if(verschilEl && eindsaldo > 0){
    verschilEl.textContent = fmt(verschil);
    verschilEl.style.color = Math.abs(verschil)<0.01 ? '#16a34a' : verschil>0 ? '#16a34a' : '#dc2626';
  } else if(verschilEl){
    verschilEl.textContent = '—';
    verschilEl.style.color = 'var(--text-dim)';
  }
}

async function slaKassaOp(){
  const waarde = id => document.getElementById(id)?.value||'';
  const ok = await dienKassalijstIn({
    datum: waarde('kassa-datum'),
    beginsaldo: parseFloat(waarde('kassa-beginsaldo'))||0,
    eindsaldo: parseFloat(waarde('kassa-eindsaldo'))||0,
    notities: waarde('kassa-notities'),
  });
  if(!ok) return;
  document.getElementById('kassa-eindsaldo').value = '';
  document.getElementById('kassa-notities').value = '';
  herberekeKassa();
}

// Bijwerken/verwijderen van één uren-/sales-ingave in de cloud. Kijkt naar het
// resultaat van de transactie: {ok:false} betekent dat er NIETS geschreven is
// (bv. de ingave is op een ander toestel al verwijderd) — dan geen "opgeslagen".
// De lokale wijziging blijft dan staan tot er een nieuwe snapshot of herlaad komt.
// alGoed: bij verwijderen is 'niet gevonden' gewoon 'al weg' — geen fout.
function _urenCloudWrite(aanroep, foutTekst, alGoed){
  toonSyncStatus('opslaan');
  return fbAanroep(aanroep)
    .then(result=>{
      const r = typeof result === 'string' ? JSON.parse(result) : result;
      if(r?.ok || (alGoed && r?.reden==='niet gevonden')){ toonSyncStatus('opgeslagen'); return; }
      toonSyncStatus('fout');
      toast(r?.reden==='niet gevonden'
        ? 'Deze ingave staat niet meer in de cloud (elders verwijderd?) — er is niets opgeslagen.'
        : foutTekst, 'error', 7000);
    })
    .catch(()=>{ toonSyncStatus('fout'); toast(foutTekst,'error'); });
}

// Sla één uren-ingave los op in de cloud (raakt de rest van de data niet)
function slaUrenOpCloud(ingave){
  if(!checkOnline()) return;
  toonSyncStatus('opslaan');

  fbAanroep(fb=>fb.voegUrenToe(huidigBedrijf, JSON.stringify(ingave)))
    .then(result=>{
      try{
        const r = typeof result === 'string' ? JSON.parse(result) : result;
        if(r?.ok) toonSyncStatus('opgeslagen');
        else { toonSyncStatus('fout'); toast('Opslaan mislukt — probeer opnieuw.','error'); }
      }catch(e){ toonSyncStatus('fout'); }
    })
    .catch((err)=>{
      toonSyncStatus('fout');
      console.error('[Uren] Cloud-upload mislukt:', err);
      toast('Geen verbinding. Verbind met internet en probeer opnieuw.','error');
    });
}

// ── Klant: uren en sales indienen, wijzigen en intrekken via de Cloud Functions ──
// De server rekent tarief en bedrag uit (firebase/functions/uren.js) en geeft de opgeslagen ingave terug.
let _ingaveBezig = false;
const _ingavePogingen = {}; // inhoud → id: opnieuw versturen na een fout gebruikt hetzelfde id, dus nooit dubbel

async function _stuurKlantIngave(functie, data){
  if(!checkOnline()) return null;
  if(_ingaveBezig){ toast('Even wachten, de vorige actie loopt nog.','warning'); return null; }
  const bedrijf = huidigBedrijf;
  const sleutel = JSON.stringify([bedrijf, functie, data]);
  if(!data.id) data = { ...data, id: _ingavePogingen[sleutel] ||= uid() };
  _ingaveBezig = true;
  toonSyncStatus('opslaan');
  try{
    const { ingave } = await fbAanroep(fb=>fb[functie](bedrijf, data));
    delete _ingavePogingen[sleutel];
    toonSyncStatus('opgeslagen');
    if(huidigBedrijf !== bedrijf) return null; // intussen ander bedrijf open: niets aan dit scherm wijzigen
    // Meteen tonen; de listener brengt zo dezelfde stand uit de cloud. Was die er eerder met een nieuwe
    // ingave, dan is die stand nieuwer. Intrekken geeft geen ingave terug.
    const alBinnen = functie.startsWith('dien') && (DB.uren||[]).some(u=>u.id===data.id);
    if(!alBinnen) DB.uren = (DB.uren||[]).filter(u=>u.id!==data.id).concat(ingave || []);
    try{ localStorage.setItem(storageKey(), JSON.stringify(DB)); }catch(e){ console.warn('[Uren] Lokale kopie niet bewaard', e); }
    return { ingave };
  }catch(e){
    console.warn('['+functie+']', e);
    toonSyncStatus('fout');
    toast('Niet gelukt: '+(e.message||'probeer het opnieuw.'),'error',7000);
    return null;
  }finally{ _ingaveBezig = false; }
}

async function mobTrekIngaveIn(id){
  const u = (DB.uren||[]).find(x=>x.id===id);
  if(!u || !checkOnline()) return;
  const wat = isSalesIngave(u)
    ? `Sales ${_salesMaandLabel(u.maand)} voor ${u.opdrachtgever} (${fmt(u.bedrag)})`
    : `${eenheidAantalTekst(u.uren, u.eenheid)} voor ${u.opdrachtgever} op ${new Date(u.datum).toLocaleDateString('nl-NL',{day:'numeric',month:'long'})}`;
  if(!await bevestig(wat+' intrekken?', 'Intrekken', 'Intrekken')) return;
  if(!await _stuurKlantIngave('trekUrenIn', { id })) return;
  toast('Ingetrokken.','success');
  renderMobUrenLijst();
  renderMobSales();
}

// Schrijf de kassiers-lijst direct naar Firebase, los van save() en de balanscheck.
// Wordt aangeroepen na elke wijziging aan een gebruiker (toevoegen/bewerken/verwijderen).
// Schrijft de VOLLEDIGE huidige DB.kassiers, zodat wijzigen en verwijderen ook
// doorkomen (uren/kassalijsten zijn append-only, kassiers niet). Geeft true als alles is weggeschreven.
function slaKassiersOpCloud(){
  if(!checkOnline()) return Promise.resolve(false);
  toonSyncStatus('opslaan');
  // Schrijf naar ALLE bekende bedrijven zodat module-wijzigingen overal zichtbaar zijn,
  // ongeacht in welk bedrijf de eigenaar op dat moment werkt.
  const bedrijven = typeof getBedrijven === 'function' ? getBedrijven() : [huidigBedrijf];
  return Promise.all(bedrijven.map(b=>
    fbAanroep(fb=>fb.slaKassiersOp(b, JSON.stringify(DB.kassiers||[])))
  ))
    .then(()=>{ toonSyncStatus('opgeslagen'); return true; })
    .catch(()=>{
      toonSyncStatus('fout');
      toast('Geen verbinding. Verbind met internet en probeer opnieuw.','error');
      return false;
    });
}
// ============================================================
function _mobUrenOpdrachtgevers(){
  return (DB.profiel?.opdrachtgevers || []).map(o=>{
    // Backward compat: oud enkel tarief-veld → tarieven array
    if(!Array.isArray(o.tarieven)){
      const t = parseFloat(o.tarief);
      return {...o, tarieven: t > 0 ? [{naam:'Standaard', bedrag:t}] : []};
    }
    return o;
  });
}

function initMobUren(){
  // Datum op vandaag
  const d = document.getElementById('mob-uren-datum');
  if(d && !d.value) d.value = new Date().toISOString().slice(0,10);

  // Opdrachtgever-dropdown vullen
  const sel = document.getElementById('mob-uren-opdrachtgever');
  const lijst = _mobUrenOpdrachtgevers();
  // Draait ook bij elke wijziging uit de cloud: alleen opnieuw vullen als het register anders is,
  // anders springt de keuze van de klant terug terwijl hij aan het invullen is.
  const register = JSON.stringify([huidigBedrijf, lijst]);
  if(sel?._register === register){ renderMobUrenLijst(); return; }
  const el = id => document.getElementById('mob-uren-'+id);
  const vorige = sel?._bedrijf === huidigBedrijf
    ? { naam: sel.selectedOptions[0]?.textContent, tarief: el('tarief')?.selectedOptions[0]?.textContent, eigen: el('eigen-tarief')?.value } : null;
  if(sel){
    sel._register = register;
    sel._bedrijf = huidigBedrijf;
    sel.innerHTML = lijst.map((o,i)=>`<option value="${i}">${esc(o.naam)}</option>`).join('');
  }
  if(vorige){
    // Keuze terugzetten; bestaat de opdrachtgever niet meer, dan leeg zodat de klant zelf kiest.
    if(vorige.naam) sel.selectedIndex = lijst.findIndex(o=>o.naam===vorige.naam);
    mobUrenVulTarieven();
    const ti = [...(el('tarief')?.options||[])].findIndex(o=>o.textContent===vorige.tarief);
    if(ti >= 0){
      el('tarief').selectedIndex = ti;
      if(el('eigen-tarief')) el('eigen-tarief').value = vorige.eigen;
    }
    mobUrenHerbereken();
  } else {
    // Ander bedrijf: geen half ingevulde invoer van het vorige meenemen.
    ['aantal','notitie'].forEach(id=>{ if(el(id)) el(id).value = ''; });
    _zetToeslagVeld('mob-uren', 0);
    mobUrenVulTarieven();
  }
  renderMobUrenLijst();
}

function mobUrenVulTarieven(){
  const oi = parseInt(document.getElementById('mob-uren-opdrachtgever')?.value);
  const opdr = _mobUrenOpdrachtgevers()[oi];
  const wrap = document.getElementById('mob-uren-tarief-wrap');
  const sel  = document.getElementById('mob-uren-tarief');
  const tarieven = opdr?.tarieven || [];
  const info = eenheidInfo(opdr?.eenheid);
  if(sel){
    sel.innerHTML = tarieven.map((t,i)=>
      `<option value="${i}">${esc(t.naam||'Tarief')} — ${fmt(t.bedrag)}${info.per}</option>`
    ).join('');
  }
  if(wrap) wrap.style.display = tarieven.length > 1 ? 'block' : 'none';
  // Flexibel tarief: kassier mag zelf het tarief invullen (voorinvulling = vast tarief)
  const eigenWrap = document.getElementById('mob-uren-eigen-tarief-wrap');
  if(eigenWrap) eigenWrap.style.display = opdr?.flexibelTarief ? 'block' : 'none';
  const eigenLbl = document.getElementById('mob-uren-eigen-tarief-label');
  if(eigenLbl) eigenLbl.textContent = 'Tarief (€' + info.per + ')';
  if(opdr?.flexibelTarief) _mobUrenVulEigenTarief();
  // Label van het aantal-veld volgt de eenheid (uren/dagen).
  const lbl = document.getElementById('mob-uren-aantal-label');
  if(lbl) lbl.textContent = 'Aantal ' + info.meervoud;
  mobUrenHerbereken();
}

// Getal-invoer (tarief, uren) accepteert zowel komma als punt als decimaalteken
function parseDecimaalInvoer(waarde){
  return parseFloat(String(waarde||'').trim().replace(',','.')) || 0;
}

// ── Toeslag (nachtdienst, feestdag) ──────────────────────────────────────────
// Percentage VAN het tarief: 150 = tarief × 1,5. Het verhoogde tarief wordt op
// centen afgerond en als gewoon tariefBedrag opgeslagen, zodat factuur en boeking
// ongewijzigd aantal × tarief blijven. Op de ingave staan daarnaast basisTarief,
// basisLabel en toeslagPct, zodat wijzigen het formulier weer goed invult.
// prefix = 'mob-uren' (kassier-app) of 'eu' (urenmodal).
function _leesToeslag(prefix){
  if(!document.getElementById(prefix+'-toeslag-aan')?.checked) return 0;
  const pct = parseDecimaalInvoer(document.getElementById(prefix+'-toeslag-pct')?.value);
  return (pct > 0 && pct !== 100) ? pct : 0;
}
// De server rekent met hetzelfde bestand: firebase/functions/rekenregels.js.
const { toeslagTarief, toeslagLabel, urenBedrag } = Rekenregels;
// Vinkje aan/uit: veld tonen, voorvullen met 150 en het bedrag herberekenen.
function toggleToeslag(prefix){
  const aan = !!document.getElementById(prefix+'-toeslag-aan')?.checked;
  const wrap = document.getElementById(prefix+'-toeslag-wrap');
  const inp = document.getElementById(prefix+'-toeslag-pct');
  if(wrap) wrap.style.display = aan ? '' : 'none';
  if(aan && inp && !inp.value) inp.value = '150';
  if(prefix === 'eu') eigenaarUrenHerbereken(); else mobUrenHerbereken();
}
function _zetToeslagVeld(prefix, pct){
  const cb = document.getElementById(prefix+'-toeslag-aan');
  const inp = document.getElementById(prefix+'-toeslag-pct');
  const wrap = document.getElementById(prefix+'-toeslag-wrap');
  if(cb) cb.checked = pct > 0;
  if(inp) inp.value = pct > 0 ? String(pct).replace('.',',') : '';
  if(wrap) wrap.style.display = pct > 0 ? '' : 'none';
}

function _mobUrenVulEigenTarief(){
  const inp = document.getElementById('mob-uren-eigen-tarief');
  if(!inp) return;
  const oi = parseInt(document.getElementById('mob-uren-opdrachtgever')?.value);
  const opdr = _mobUrenOpdrachtgevers()[oi];
  const tarieven = opdr?.tarieven || [];
  const ti = tarieven.length > 1 ? parseInt(document.getElementById('mob-uren-tarief')?.value||'0') : 0;
  const t = tarieven[ti] || tarieven[0];
  inp.value = (t && t.bedrag > 0) ? String(t.bedrag).replace('.',',') : '';
}

function mobUrenTariefGewijzigd(){
  const oi = parseInt(document.getElementById('mob-uren-opdrachtgever')?.value);
  const opdr = _mobUrenOpdrachtgevers()[oi];
  if(opdr?.flexibelTarief) _mobUrenVulEigenTarief();
  mobUrenHerbereken();
}

// Gekozen tarief incl. eventuele toeslag (basisTarief/basisLabel/toeslagPct erbij).
function _mobUrenGekozenTarief(){
  const g = _mobUrenBasisTarief();
  if(!g) return null;
  const pct = _leesToeslag('mob-uren');
  g.basisTarief = g.tarief.bedrag || 0;
  g.basisLabel  = g.tarief.label || '';
  g.toeslagPct  = pct;
  if(pct) g.tarief = { label: toeslagLabel(g.basisLabel, pct), bedrag: toeslagTarief(g.basisTarief, pct) };
  return g;
}

function _mobUrenBasisTarief(){
  const oi = parseInt(document.getElementById('mob-uren-opdrachtgever')?.value);
  const opdr = _mobUrenOpdrachtgevers()[oi];
  if(!opdr) return null;
  const tarieven = opdr.tarieven || [];
  const eenheid = opdr.eenheid === 'dag' ? 'dag' : 'uur';
  const ti = tarieven.length > 1 ? parseInt(document.getElementById('mob-uren-tarief')?.value||'0') : 0;
  const t = tarieven[ti] || tarieven[0] || null;
  const keuze = { index: tarieven[ti] ? ti : 0, naam: t?.naam || '' }; // zo zoekt de server het tarief op
  if(opdr.flexibelTarief){
    // Kassier vult zelf het tarief in; label blijft het vaste tarief als het bedrag gelijk is
    const eigen = parseDecimaalInvoer(document.getElementById('mob-uren-eigen-tarief')?.value);
    const label = (t && parseFloat(t.bedrag) === eigen) ? (t.naam || eenheidInfo(eenheid).gewerkt) : 'Eigen tarief';
    return { opdrachtgever: opdr.naam, eenheid, keuze, flexibel: true, tarief: { label, bedrag: eigen } };
  }
  if(!t) return null;
  return { opdrachtgever: opdr.naam, eenheid, keuze, tarief: { label: t.naam || eenheidInfo(eenheid).gewerkt, bedrag: parseFloat(t.bedrag) || 0 } };
}

function mobUrenHerbereken(){
  const aantal = parseDecimaalInvoer(document.getElementById('mob-uren-aantal')?.value);
  const g = _mobUrenGekozenTarief();
  const el = document.getElementById('mob-uren-bedrag-val');
  if(!el) return;
  if(!g || !aantal){ el.textContent = '—'; return; }
  el.textContent = fmt(urenBedrag(aantal, g.tarief.bedrag));
}

async function mobSlaUrenOp(){
  const datum = document.getElementById('mob-uren-datum')?.value;
  const aantal = parseDecimaalInvoer(document.getElementById('mob-uren-aantal')?.value);
  const notitie = document.getElementById('mob-uren-notitie')?.value.trim() || '';
  const g = _mobUrenGekozenTarief();

  if(!checkOnline()) return;
  if(!datum){ toast('Kies een datum.','error'); return; }
  if(!g){ toast('Kies een opdrachtgever.','error'); return; }
  if(aantal <= 0){ toast('Vul het aantal '+eenheidInfo(g.eenheid).meervoud+' in.','error'); return; }
  if(g.flexibel && !(g.basisTarief > 0)){ toast('Vul een tarief in.','error'); return; }

  const btn = document.getElementById('mob-uren-indienen-btn');
  if(btn) btn.disabled = true;
  const r = await _stuurKlantIngave('dienUrenIn', {
    datum, opdrachtgever: g.opdrachtgever, tarief: { ...g.keuze, bedrag: g.basisTarief },
    toeslagPct: g.toeslagPct, aantal, notitie
  });
  if(btn) btn.disabled = false;
  if(!r) return; // formulier blijft ingevuld

  toast('Uren ingediend: '+fmt(r.ingave.bedrag)+'.','success');
  // Formulier deels resetten — datum en opdrachtgever laten staan voor snel volgende ingave.
  // Toeslag gaat ook uit: anders krijgt de volgende gewone dienst per ongeluk 150%.
  document.getElementById('mob-uren-aantal').value = '';
  document.getElementById('mob-uren-notitie').value = '';
  _zetToeslagVeld('mob-uren', 0);
  mobUrenHerbereken();
  renderMobUrenLijst();
}

function _vulMobUrenMaandFilter(){
  const sel = document.getElementById('mob-uren-maand-filter');
  if(!sel || sel.options.length > 1) return;
  const nu = new Date();
  const opties = [];
  for(let i = 0; i < 6; i++){
    const d = new Date(nu.getFullYear(), nu.getMonth() - i, 1);
    // LOKALE jaar-maand, niet toISOString(): die zet 1 juli 00:00 (UTC+2) terug naar
    // 30 juni 22:00 UTC → '2026-06', waardoor de optie "juli" op juni ging filteren
    // en de echte huidige maand helemaal geen optie kreeg.
    const val = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
    const label = d.toLocaleDateString('nl-NL',{month:'long',year:'numeric'});
    opties.push(`<option value="${val}">${label}</option>`);
  }
  sel.innerHTML = opties.join('');
}

function renderMobUrenLijst(){
  const el = document.getElementById('mob-uren-lijst');
  if(!el) return;
  _vulMobUrenMaandFilter();
  const sel = document.getElementById('mob-uren-maand-filter');
  const _nu = new Date();
  const filterMaand = sel?.value || (_nu.getFullYear() + '-' + String(_nu.getMonth()+1).padStart(2,'0'));
  // Gezamenlijke lijst: alle uren van het bedrijf, niet alleen eigen ingaves.
  const lijst = (DB.uren||[])
    .filter(u=> !isSalesIngave(u) && (u.datum||'').slice(0,7)===filterMaand)
    .sort((a,b)=> (b.datum||'').localeCompare(a.datum||''));

  if(!lijst.length){
    el.innerHTML = '<div style="color:rgba(255,255,255,0.25);font-size:14px;padding:16px 0;">Geen uren gevonden voor deze maand.</div>';
    return;
  }
  el.innerHTML = lijst.map(u=>{
    const dd = new Date(u.datum).toLocaleDateString('nl-NL',{day:'numeric',month:'short'});
    const status = u.status==='goedgekeurd' ? '<span style="color:#34d399;">✓ goedgekeurd</span>' : u.status==='afgewezen' ? '<span style="color:#f87171;">✗ afgewezen</span>' : 'ingediend';
    const wijzigBtn = u.status==='ingediend'
      ? `<button onclick="openEigenaarUrenModal('${u.id}')" class="mob-uren-wijzig-btn">Wijzigen</button>
         <button onclick="mobTrekIngaveIn('${u.id}')" class="mob-uren-wijzig-btn">Intrekken</button>`
      : '';
    return `<div class="mob-uren-kaart">
      <div class="mob-uren-kaart-top">
        <strong>${esc(u.opdrachtgever)}</strong>
        <span class="mob-uren-kaart-bedrag">${fmt(u.bedrag)}</span>
      </div>
      <div class="mob-uren-kaart-meta">
        ${dd} · ${eenheidAantalTekst(u.uren, u.eenheid)}${u.tariefLabel?(' · '+esc(u.tariefLabel)):''}${u.wie?(' · '+esc(u.wie)):''} · ${status}
      </div>
      ${u.notitie?`<div class="mob-uren-kaart-notitie">${esc(u.notitie)}</div>`:''}
      ${wijzigBtn}
    </div>`;
  }).join('');
}

// ============================================================
// URENOVERZICHT (eigenaar) — nakijken, goedkeuren, factureren
// ============================================================
function initUrenoverzichtMaand(){
  const el = document.getElementById('uren-filter-maand');
  if(el && !el.value){
    const nu = new Date();
    el.value = nu.getFullYear() + '-' + String(nu.getMonth()+1).padStart(2,'0');
  }
}

function _urenMaandFilter(){
  return document.getElementById('uren-filter-maand')?.value || '';
}

// Periode van het urenoverzicht: één maand, of een reeks maanden als
// "Meerdere maanden" aanstaat (bv. juli t/m augustus op één factuur).
// Geeft {van, tot} als 'YYYY-MM'; tot === van bij een enkele maand.
function _urenPeriode(){
  const van = _urenMaandFilter();
  const aan = document.getElementById('uren-filter-periode')?.checked;
  const totRaw = document.getElementById('uren-filter-maand-tot')?.value || '';
  const tot = (aan && totRaw && totRaw >= van) ? totRaw : van;
  return { van, tot, meerdere: tot !== van };
}

function toggleUrenPeriode(){
  const aan = document.getElementById('uren-filter-periode')?.checked;
  const wrap = document.getElementById('uren-filter-tm');
  if(wrap) wrap.style.display = aan ? 'inline-flex' : 'none';
  const totEl = document.getElementById('uren-filter-maand-tot');
  // Standaard: t/m dezelfde maand, zodat het overzicht niet leeg springt
  if(aan && totEl && !totEl.value) totEl.value = _urenMaandFilter();
  renderUrenoverzicht();
}

function _urenVanMaand(){
  const { van, tot } = _urenPeriode();
  if(!van) return [];
  return (DB.uren||[]).filter(u=>{
    if(isSalesIngave(u)) return false;
    const m = (u.datum||'').slice(0,7);
    return m >= van && m <= tot;
  });
}

// Leesbaar label voor de gekozen periode: "augustus 2026" of "juli t/m augustus 2026"
function _urenPeriodeLabel(){
  const { van, tot, meerdere } = _urenPeriode();
  const naam = m => {
    if(!m) return '';
    const [j,mm] = m.split('-');
    return new Date(j, parseInt(mm)-1, 1).toLocaleDateString('nl-NL',{month:'long',year:'numeric'});
  };
  if(!meerdere) return naam(van);
  // Zelfde jaar → jaartal alleen achteraan ("juli t/m augustus 2026")
  const kort = m => { const [j,mm]=m.split('-'); return new Date(j,parseInt(mm)-1,1).toLocaleDateString('nl-NL',{month:'long'}); };
  return van.slice(0,4)===tot.slice(0,4)
    ? `${kort(van)} t/m ${naam(tot)}`
    : `${naam(van)} t/m ${naam(tot)}`;
}

function renderUrenoverzicht(){
  werkMenuBij();
  const lijst = _urenVanMaand();

  // Afgewezen uren komen niet op de factuur en tellen dus ook niet mee in de totalen.
  const telt = u=>u.status!=='afgewezen';
  const totUren = lijst.filter(telt).reduce((a,u)=>a+(parseFloat(u.uren)||0),0);
  const totBedrag = lijst.filter(telt).reduce((a,u)=>a+(parseFloat(u.bedrag)||0),0);
  const wacht = lijst.filter(u=>u.status==='ingediend').length;
  const opdrSet = new Set(lijst.map(u=>u.opdrachtgever));
  const z=(id,v)=>{ const e=document.getElementById(id); if(e) e.textContent=v; };
  z('uov-uren', String(Math.round(totUren*100)/100).replace('.',','));
  z('uov-bedrag', fmt(totBedrag));
  z('uov-wacht', wacht.toString());
  z('uov-opdr', opdrSet.size.toString());

  const el = document.getElementById('uren-overzicht-lijst');
  if(!el) return;
  if(!lijst.length){
    el.innerHTML = `<div style="color:var(--text-dim);padding:24px 0;text-align:center;">Geen uren in ${esc(_urenPeriodeLabel()||'deze periode')}.</div>`;
    return;
  }

  const perOpdr = {};
  lijst.forEach(u=>{ (perOpdr[u.opdrachtgever] ||= []).push(u); });

  el.innerHTML = Object.keys(perOpdr).sort().map(opdr=>{
    const items = perOpdr[opdr].sort((a,b)=>(a.datum||'').localeCompare(b.datum||''));
    const uSom = items.filter(telt).reduce((a,u)=>a+(parseFloat(u.uren)||0),0);
    const bSom = items.filter(telt).reduce((a,u)=>a+(parseFloat(u.bedrag)||0),0);
    const allGoed = items.some(telt) && items.filter(telt).every(u=>u.status==='goedgekeurd');
    // Eenheid van deze opdrachtgever (uur/dag) — bepaalt het label in het totaal
    const grpInfo = eenheidInfo(items[0]?.eenheid || eenheidVanOpdrachtgever(opdr));

    const rijen = items.map(u=>{
      const dd = new Date(u.datum).toLocaleDateString('nl-NL',{day:'2-digit',month:'short'});
      const keurBtns = u.status==='goedgekeurd'
        ? '<span style="color:#16a34a;">✓</span>'
        : `<span style="display:inline-flex;gap:6px;">
             <button onclick="urenKeur('${u.id}','goedgekeurd')" style="font-size:11px;padding:2px 8px;border-radius:5px;border:none;background:#16a34a;color:#fff;cursor:pointer;">Goedkeuren</button>
             <button onclick="urenKeur('${u.id}','afgewezen')" style="font-size:11px;padding:2px 8px;border-radius:5px;border:1px solid var(--border);background:var(--surface);color:var(--text-mid);cursor:pointer;">×</button>
           </span>`;
      const st = `<span style="display:inline-flex;gap:4px;align-items:center;">${keurBtns}<button onclick="openEigenaarUrenModal('${u.id}')" title="Bewerken" style="font-size:12px;padding:2px 6px;border-radius:5px;border:1px solid var(--border);background:var(--surface);cursor:pointer;">✏️</button><button onclick="verwijderUrenEigenaar('${u.id}')" title="Verwijderen" style="font-size:12px;padding:2px 6px;border-radius:5px;border:none;background:#ef4444;color:#fff;cursor:pointer;">🗑</button></span>`;
      const afgewezen = u.status==='afgewezen' ? 'opacity:0.45;text-decoration:line-through;' : '';
      return `<tr style="${afgewezen}">
        <td style="padding:6px 8px;font-size:12px;">${dd}</td>
        <td style="padding:6px 8px;font-size:12px;">${esc(u.wie||'')}</td>
        <td style="padding:6px 8px;font-size:12px;">${esc(u.tariefLabel||'')}</td>
        <td style="padding:6px 8px;font-size:12px;text-align:right;font-family:var(--mono);">${String(u.uren??'').replace('.',',')}</td>
        <td style="padding:6px 8px;font-size:12px;text-align:right;font-family:var(--mono);">${fmt(u.bedrag)}</td>
        <td style="padding:6px 8px;font-size:12px;color:var(--text-dim);">${esc(u.notitie||'')}</td>
        <td style="padding:6px 8px;text-align:right;">${st}</td>
      </tr>`;
    }).join('');

    return `<div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:14px 16px;margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <div>
          <strong style="font-size:15px;">${esc(opdr)}</strong>
          <span style="font-size:12px;color:var(--text-mid);margin-left:10px;">${eenheidAantalTekst(uSom, grpInfo.eenheid)} · ${fmt(bSom)}</span>
        </div>
        <button onclick="maakUrenFactuur('${encodeURIComponent(opdr)}')"
          style="font-size:12px;padding:6px 14px;border-radius:6px;border:none;background:var(--accent);color:#fff;cursor:pointer;"
          title="${allGoed?'':'Let op: nog niet alle uren zijn goedgekeurd'}">
          🧾 Factuur maken${allGoed?'':' *'}
        </button>
      </div>
      <table style="width:100%;border-collapse:collapse;">
        <thead><tr style="border-bottom:1px solid var(--border);">
          <th style="padding:4px 8px;text-align:left;font-size:11px;color:var(--text-dim);font-weight:600;">Datum</th>
          <th style="padding:4px 8px;text-align:left;font-size:11px;color:var(--text-dim);font-weight:600;">Wie</th>
          <th style="padding:4px 8px;text-align:left;font-size:11px;color:var(--text-dim);font-weight:600;">Tarief</th>
          <th style="padding:4px 8px;text-align:right;font-size:11px;color:var(--text-dim);font-weight:600;">Aantal</th>
          <th style="padding:4px 8px;text-align:right;font-size:11px;color:var(--text-dim);font-weight:600;">Bedrag</th>
          <th style="padding:4px 8px;text-align:left;font-size:11px;color:var(--text-dim);font-weight:600;">Notitie</th>
          <th style="padding:4px 8px;text-align:right;font-size:11px;color:var(--text-dim);font-weight:600;">Status</th>
        </tr></thead>
        <tbody>${rijen}</tbody>
      </table>
    </div>`;
  }).join('');
}

function openEigenaarUrenModal(editId){
  const isEdit = !!editId;
  const bestaand = isEdit ? (DB.uren||[]).find(u=>u.id===editId) : null;

  // Titel aanpassen
  const titel = document.getElementById('eu-modal-titel');
  if(titel) titel.textContent = isEdit ? 'Uren bewerken' : 'Uren toevoegen';
  const editIdEl = document.getElementById('eu-edit-id');
  if(editIdEl) editIdEl.value = editId || '';

  // Kassier-dropdown: toon bij eigenaar (add én edit), verberg bij kassier-edit
  const kasRij = document.getElementById('eu-kassier-rij');
  const kasSelect = document.getElementById('eu-kassier');
  const isEigenaarView = (typeof _loginRol !== 'undefined' && _loginRol === 'eigenaar');
  if(kasRij) kasRij.style.display = isEigenaarView ? '' : 'none';
  if(kasSelect){
    const kassiers = (DB.kassiers||[]).filter(k=>(k.bedrijven||[]).includes(huidigBedrijf));
    if(isEigenaarView && !kassiers.length){ toast('Geen medewerkers gevonden voor dit bedrijf.','warning'); return; }
    kasSelect.innerHTML = kassiers.map(k=>`<option value="${esc(k.naam)}">${esc(k.naam)}</option>`).join('');
    if(isEdit && bestaand) kasSelect.value = bestaand.wie;
  }

  // Tarief-dropdown
  const tarSelect = document.getElementById('eu-tarief');
  if(!tarSelect) return;
  const opdrachtgevers = DB.profiel?.opdrachtgevers || [];
  const opties = [];
  opdrachtgevers.forEach(o=>{
    const eenheid = o.eenheid === 'dag' ? 'dag' : 'uur';
    const flexibel = !!o.flexibelTarief;
    let tarLijst = Array.isArray(o.tarieven) ? o.tarieven : [{naam:'Standaard',bedrag:o.tarief||0}];
    // Flexibele opdrachtgever zonder vaste tarieven moet toch kiesbaar zijn
    if(!tarLijst.length && flexibel) tarLijst = [{naam:'Eigen tarief', bedrag:0}];
    tarLijst.forEach((t,index)=>{
      opties.push({ keuze: { index, naam: t.naam||'' }, opdrachtgever: o.naam, eenheid, flexibel, tariefLabel: t.naam||t.label||eenheidInfo(eenheid).gewerkt, tariefBedrag: parseFloat(t.bedrag||0) });
    });
  });
  if(!opties.length){ toast('Geen opdrachtgevers ingesteld. Voeg ze toe via ⚙ Opdrachtgevers.','warning'); return; }
  tarSelect.innerHTML = opties.map((o,i)=>
    `<option value="${i}">${esc(o.opdrachtgever)} — ${esc(o.tariefLabel)} (€ ${(o.tariefBedrag).toFixed(2).replace('.',',')}${eenheidInfo(o.eenheid).per})</option>`
  ).join('');
  tarSelect._opties = opties;

  // Pre-vullen bij bewerken
  const datumEl = document.getElementById('eu-datum');
  if(isEdit && bestaand){
    if(datumEl) datumEl.value = bestaand.datum || '';
    document.getElementById('eu-uren').value = bestaand.uren != null ? String(bestaand.uren).replace('.',',') : '';
    document.getElementById('eu-notitie').value = bestaand.notitie || '';
    // Tarief-optie zoeken op opdrachtgever + label + bedrag, dan steeds ruimer (een tarief zonder naam
    // kreeg vroeger het label 'Standaard'; flexibele entry: val terug op opdrachtgever).
    // Bij een toeslag-ingave staat het oorspronkelijke label in basisLabel.
    const zoekLabel = bestaand.toeslagPct ? bestaand.basisLabel : bestaand.tariefLabel;
    const zoekBedrag = parseFloat(bestaand.toeslagPct ? bestaand.basisTarief : bestaand.tariefBedrag)||0;
    const zoek = extra => opties.findIndex(o=>o.opdrachtgever===bestaand.opdrachtgever && extra(o));
    const matchIdx = [
      zoek(o=>o.tariefLabel===zoekLabel && o.tariefBedrag===zoekBedrag),
      zoek(o=>o.tariefBedrag===zoekBedrag),
      zoek(o=>o.tariefLabel===zoekLabel),
      zoek(()=>true)
    ].find(i=>i>=0) ?? -1;
    if(matchIdx >= 0) tarSelect.value = matchIdx;
  } else {
    if(datumEl && !datumEl.value) datumEl.value = new Date().toISOString().slice(0,10);
    document.getElementById('eu-uren').value = '';
    document.getElementById('eu-notitie').value = '';
  }
  // Eigen-tariefveld toont het tarief zónder toeslag; de toeslag komt in zijn eigen veld.
  _euSyncEigenTarief(isEdit && bestaand
    ? (bestaand.toeslagPct ? bestaand.basisTarief : bestaand.tariefBedrag)
    : null);
  _zetToeslagVeld('eu', isEdit && bestaand ? (parseFloat(bestaand.toeslagPct)||0) : 0);
  eigenaarUrenHerbereken();
  openModal('modal-eigenaar-uren');
}

// Toont/verbergt het eigen-tariefveld en vult het voor met het vaste tarief.
// bestaandBedrag: tariefBedrag van een entry die bewerkt wordt (anders null).
function _euSyncEigenTarief(bestaandBedrag){
  const tarSelect = document.getElementById('eu-tarief');
  const opties = tarSelect?._opties || [];
  const optie = opties[parseInt(tarSelect?.value||'0')] || {};
  const wrap = document.getElementById('eu-eigen-tarief-wrap');
  const inp = document.getElementById('eu-eigen-tarief');
  if(wrap) wrap.style.display = optie.flexibel ? '' : 'none';
  if(inp && optie.flexibel){
    const voorvul = bestaandBedrag != null ? bestaandBedrag : optie.tariefBedrag;
    inp.value = voorvul > 0 ? String(voorvul).replace('.',',') : '';
  }
}

function eigenaarUrenTariefGewijzigd(){
  _euSyncEigenTarief(null);
  eigenaarUrenHerbereken();
}

function eigenaarUrenHerbereken(){
  const tarSelect = document.getElementById('eu-tarief');
  const opties = tarSelect?._opties || [];
  const idx = parseInt(tarSelect?.value||'0');
  const tarief = opties[idx] || {};
  const uren = parseDecimaalInvoer(document.getElementById('eu-uren')?.value);
  const basis = tarief.flexibel
    ? parseDecimaalInvoer(document.getElementById('eu-eigen-tarief')?.value)
    : (tarief.tariefBedrag||0);
  const perEenheid = toeslagTarief(basis, _leesToeslag('eu'));
  const bedrag = urenBedrag(uren, perEenheid);
  const el = document.getElementById('eu-bedrag-preview');
  if(el) el.textContent = '€ ' + bedrag.toFixed(2).replace('.',',');
  // Aantal-label volgt de eenheid van de gekozen opdrachtgever
  const lbl = document.getElementById('eu-uren-label');
  if(lbl) lbl.textContent = 'Aantal ' + eenheidInfo(tarief.eenheid).meervoud;
}

async function eigenaarVoegUrenToe(){
  const editId = document.getElementById('eu-edit-id')?.value || '';
  const datum = document.getElementById('eu-datum')?.value;
  const kasEl = document.getElementById('eu-kassier');
  const isEigenaarView = (typeof _loginRol !== 'undefined' && _loginRol === 'eigenaar');
  const wie = isEigenaarView
    ? (kasEl?.value || '')
    : (_actieveKassier?.naam || '');
  const uren = parseDecimaalInvoer(document.getElementById('eu-uren')?.value);
  const notitie = document.getElementById('eu-notitie')?.value.trim() || '';
  const tarSelect = document.getElementById('eu-tarief');
  const opties = tarSelect?._opties || [];
  const idx = parseInt(tarSelect?.value||'0');
  const tarief = opties[idx];

  if(!datum){ toast('Kies een datum.','error'); return; }
  if(!wie){ toast('Kies een medewerker.','error'); return; }
  if(!tarief){ toast('Kies een opdrachtgever en tarief.','error'); return; }
  if(uren <= 0){ toast('Vul het aantal '+eenheidInfo(tarief.eenheid).meervoud+' in.','error'); return; }

  // Flexibel tarief: het ingevulde bedrag telt; label blijft het vaste tarief als het gelijk is
  let tariefBedrag = tarief.tariefBedrag;
  let tariefLabel = tarief.tariefLabel;
  if(tarief.flexibel){
    tariefBedrag = parseDecimaalInvoer(document.getElementById('eu-eigen-tarief')?.value);
    if(tariefBedrag <= 0){ toast('Vul een tarief in.','error'); return; }
    if(tariefBedrag !== tarief.tariefBedrag) tariefLabel = 'Eigen tarief';
  }

  if(!isEigenaarView){
    const r = await _stuurKlantIngave('wijzigUrenIn', {
      id: editId, datum, opdrachtgever: tarief.opdrachtgever, tarief: { ...tarief.keuze, bedrag: tariefBedrag },
      toeslagPct: _leesToeslag('eu'), aantal: uren, notitie
    });
    if(!r) return;
    if(document.getElementById('eu-edit-id')?.value === editId) closeModal('modal-eigenaar-uren');
    renderMobUrenLijst();
    toast('Uren bijgewerkt: '+fmt(r.ingave.bedrag)+'.','success');
    return;
  }

  // Toeslag bovenop het (vaste of eigen) tarief. De drie toeslagvelden gaan bij
  // bewerken ALTIJD mee: updateUrenItem merget, dus een weggehaalde toeslag moet
  // expliciet op 0 gezet worden, anders blijft het oude percentage op de ingave staan.
  const toeslagPct  = _leesToeslag('eu');
  const basisTarief = tariefBedrag;
  const basisLabel  = toeslagPct ? tariefLabel : '';
  if(toeslagPct){
    tariefBedrag = toeslagTarief(basisTarief, toeslagPct);
    tariefLabel  = toeslagLabel(basisLabel, toeslagPct);
  }

  const bedrag = urenBedrag(uren, tariefBedrag);
  const eenheid = tarief.eenheid === 'dag' ? 'dag' : 'uur';
  // Uren gaan alleen via de losse cloud-write, niet via save() — offline zou de
  // wijziging bij de volgende snapshot verdwijnen. Dus eerst online controleren.
  if(!checkOnline()) return;

  if(editId){
    // Bewerken
    const entry = (DB.uren||[]).find(u=>u.id===editId);
    if(!entry){ toast('Uren-entry niet gevonden.','error'); return; }
    const velden = { datum, wie, opdrachtgever: tarief.opdrachtgever, eenheid, tariefLabel, tariefBedrag, uren, bedrag, notitie, toeslagPct, basisTarief, basisLabel };
    Object.assign(entry, velden);
    localStorage.setItem(storageKey(), JSON.stringify(DB));
    _urenCloudWrite(fb=>fb.updateUrenItem(huidigBedrijf, editId, JSON.stringify(velden)), 'Opslaan mislukt — probeer opnieuw.');
    closeModal('modal-eigenaar-uren');
    renderUrenoverzicht();
    toast('Uren bijgewerkt.','success');
    return;
  }

  // Nieuw toevoegen
  const ingave = {
    id: uid(), datum, wie,
    opdrachtgever: tarief.opdrachtgever,
    eenheid,
    tariefLabel,
    tariefBedrag,
    uren, bedrag, notitie,
    status: 'goedgekeurd',
    aangemaakt: new Date().toISOString()
  };
  if(toeslagPct) Object.assign(ingave, { toeslagPct, basisTarief, basisLabel });
  if(!DB.uren) DB.uren = [];
  DB.uren.push(ingave);
  localStorage.setItem(storageKey(), JSON.stringify(DB));
  slaUrenOpCloud(ingave);
  closeModal('modal-eigenaar-uren');
  renderUrenoverzicht();
  toast(`Uren toegevoegd voor ${wie}.`,'success');
}

function verwijderUrenEigenaar(id){
  const u = (DB.uren||[]).find(x=>x.id===id);
  if(!u) return;
  if(!checkOnline()) return;
  if(!confirm(`Uren van ${u.wie} op ${u.datum} verwijderen?`)) return;
  DB.uren = (DB.uren||[]).filter(x=>x.id!==id);
  localStorage.setItem(storageKey(), JSON.stringify(DB));
  _urenCloudWrite(fb=>fb.verwijderUrenItem(huidigBedrijf, id), 'Verwijderen mislukt — probeer opnieuw.', true);
  renderUrenoverzicht();
  toast('Uren verwijderd.','success');
}

function urenKeur(id, status){
  const u = (DB.uren||[]).find(x=>x.id===id);
  if(!u) return;
  if(!checkOnline()) return;
  u.status = status;
  // Lokaal cachen en alleen deze ene status in de cloud bijwerken
  localStorage.setItem(storageKey(), JSON.stringify(DB));
  _urenCloudWrite(fb=>fb.updateUrenStatus(huidigBedrijf, id, status), 'Bijwerken mislukt — probeer opnieuw.');
  renderUrenoverzicht();
}

// Datum voor een factuurregel: 2026-08-01 → 01-08-2026 (leeg blijft leeg)
function _factuurDatumKort(iso){
  if(!iso) return '';
  const d = String(iso).slice(0,10).split('-');
  return d.length===3 ? `${d[2]}-${d[1]}-${d[0]}` : String(iso);
}

// Zoekt een eerder gemaakte uren-/dagfactuur voor dezelfde opdrachtgever én periode,
// zodat maakUrenFactuur() die kan vervangen i.p.v. er een tweede naast te zetten.
//
// Matcht ALLEEN op een exact vastgelegde periode. Er heeft hier eerst een terugval
// op de maand van de factuurdatum gezeten voor facturen van vóór aug 2026 (die geen
// periodeVan/periodeTot hebben), maar die gokte ernaast: een factuur over juni die
// begin juli verstuurd was, werd aangezien voor de julifactuur en aangeboden om te
// overschrijven. Een misser kost hier een al verstuurde factuur, dus liever geen
// match dan een verkeerde — het nummer is in de factuurgegevens-dialoog alsnog
// met de hand te kiezen.
function _zoekBestaandeUrenFactuur(opdr, van, tot){
  if(!van) return null;
  return (DB.verkoop||[]).find(f=>
    f && f.type==='uren' && f.klant===opdr &&
    f.periodeVan===van && f.periodeTot===tot
  ) || null;
}

// ── Factuurgegevens-dialoog (modal-uren-factuurnr in index.html) ──────────────
// Geeft een Promise die {nummer, datum, vervaldatum} teruggeeft, of null bij
// annuleren. Bestaat zodat de eigenaar een teruggestuurde factuur opnieuw kan
// maken met hetzelfde nummer en dezelfde factuurdatum als de klant al heeft.
// voorstel.type = 'uren' (standaard) of 'sales': alleen een bestaande factuur
// van datzelfde type mag via het nummer vervangen worden.
let _ufnResolve = null;
let _ufnType = 'uren';

function vraagUrenFactuurGegevens(voorstel){
  return new Promise(resolve=>{
    _ufnResolve = resolve;
    _ufnType = voorstel.type || 'uren';
    document.getElementById('ufn-context').innerHTML   = voorstel.context || '';
    document.getElementById('ufn-nummer').value        = voorstel.nummer || '';
    document.getElementById('ufn-datum').value         = voorstel.datum || '';
    document.getElementById('ufn-vervaldatum').value   = voorstel.vervaldatum || '';
    // Alleen bij samengevoegde uren: de andere regels krijgen hun naam van het tarief of de notitie.
    document.getElementById('ufn-naam-rij').style.display = voorstel.naam ? '' : 'none';
    document.getElementById('ufn-naam').value          = voorstel.naam || '';
    openModal('modal-uren-factuurnr');
    _ufnControleer();
  });
}

// Live terugkoppeling op het ingetypte nummer: bestaat het al, dan moet zichtbaar
// zijn DÁT er een bestaande factuur vervangen wordt, en welke.
function _ufnControleer(){
  const nr  = (document.getElementById('ufn-nummer').value||'').trim();
  const mld = document.getElementById('ufn-melding');
  const ok  = document.getElementById('ufn-ok');
  const zet = (tekst, kleur)=>{
    mld.style.display    = tekst ? 'block' : 'none';
    mld.innerHTML        = tekst;
    mld.style.background = kleur==='rood' ? 'rgba(220,38,38,.1)' : 'rgba(234,179,8,.12)';
    mld.style.color      = kleur==='rood' ? '#dc2626' : '#a16207';
  };

  if(!nr){ zet('Vul een factuurnummer in.','rood'); ok.disabled = true; return; }

  const bestaand = (DB.verkoop||[]).find(f=>f && (f.nummer||'').trim()===nr);
  if(!bestaand){
    zet('',''); ok.disabled = false; ok.textContent = 'Factuur aanmaken'; return;
  }
  if(bestaand.type!==_ufnType){
    const soort = bestaand.type==='uren' ? 'een urenfactuur' : bestaand.type==='sales' ? 'een salesfactuur' : 'een handmatige verkoopfactuur';
    zet(`Nummer ${esc(nr)} is al in gebruik door ${soort} (${esc(bestaand.klant||'')}). Kies een ander nummer.`,'rood');
    ok.disabled = true; return;
  }
  if(bestaand.status==='betaald' || _getBetalingen(bestaand).length){
    zet(`Factuur ${esc(nr)} is al betaald of gekoppeld aan een banktransactie. Draai die betaling eerst terug bij Verkoopfacturen.`,'rood');
    ok.disabled = true; return;
  }
  zet(`Let op: factuur ${esc(nr)} (${esc(bestaand.klant||'')}, ${fmt(bestaand.totaalIncl)}) bestaat al en wordt vervángen. De oude boeking wordt teruggedraaid.`,'geel');
  ok.disabled = false; ok.textContent = 'Factuur vervangen';
}

function _ufnBevestig(){
  const nr     = (document.getElementById('ufn-nummer').value||'').trim();
  const datum  = document.getElementById('ufn-datum').value;
  const verval = document.getElementById('ufn-vervaldatum').value;
  if(!nr)    { toast('Vul een factuurnummer in.','error'); return; }
  if(!datum) { toast('Vul een factuurdatum in.','error'); return; }
  if(verval && verval < datum){ toast('De vervaldatum ligt vóór de factuurdatum.','error'); return; }
  closeModal('modal-uren-factuurnr');
  const r = _ufnResolve; _ufnResolve = null;
  const naam = document.getElementById('ufn-naam').value.trim();
  if(r) r({ nummer:nr, datum, vervaldatum: verval || datum, naam });
}

function _ufnAnnuleer(){
  closeModal('modal-uren-factuurnr');
  const r = _ufnResolve; _ufnResolve = null;
  if(r) r(null);
}

// De globale Escape-handler (state.js) sluit élke open modal, maar weet niets van
// onze Promise — zonder dit bleef maakUrenFactuur() na een Escape eeuwig wachten.
document.addEventListener('keydown', e=>{
  if(e.key==='Escape' && _ufnResolve) _ufnAnnuleer();
});

// Alle urenregels samen tot één regel. Is het tarief overal gelijk, dan blijft het
// uren × tarief. Verschilt het (toeslag), dan wordt het 1 × het totaalbedrag en staat
// het aantal uren in `gewerkt`: een gemiddeld tarief zou door afronding niet meer
// precies op het totaal uitkomen. `opbouw` noemt de uren per tarief: de prijs per uur
// moet op de factuur staan (art. 35a Wet OB), en een kolom met het uurtarief is er dan niet.
function _voegUrenRegelsSamen(regels, eenheid){
  const uren   = Math.round(regels.reduce((a,r)=>a+r.uren,0)*100)/100;
  const tarief = regels[0].tarief;
  const deel = (n,prijs)=>`${eenheidAantalTekst(n, eenheid)} × ${fmt(prijs)}`;
  if(regels.every(r=>r.tarief===tarief)) return { uren, tarief, bedrag: uren*tarief, opbouw: deel(uren,tarief) };
  // Uren en tarief hebben elk 2 decimalen, dus 4 decimalen is het exacte bedrag.
  const totaal = Math.round(regels.reduce((a,r)=>a+r.bedrag,0)*10000)/10000;
  const perTarief = new Map();
  regels.forEach(r=>perTarief.set(r.tarief, (perTarief.get(r.tarief)||0)+r.uren));
  const opbouw = [...perTarief].map(([prijs,n])=>deel(n,prijs)).join(' + ');
  return { uren:1, tarief:totaal, bedrag:totaal, gewerkt:uren, opbouw };
}

async function maakUrenFactuur(opdrEnc){
  const opdr = decodeURIComponent(opdrEnc);
  const items = _urenVanMaand()
    .filter(u=>u.opdrachtgever===opdr && u.status!=='afgewezen')
    .sort((a,b)=>(a.datum||'').localeCompare(b.datum||''));
  if(!items.length){ toast('Geen factureerbare uren voor deze opdrachtgever.','warning'); return; }

  const p = DB.profiel || {};
  const bedrijf = p.naam || huidigBedrijf;

  // Opdrachtgever-object opzoeken uit centraal register
  const opdrObj = (DB.profiel?.opdrachtgevers||[]).find(o=>o.naam===opdr) || {};

  if(!await _bevestigFactuurVelden(p, opdrObj, opdr)) return;

  // Periode van deze factuur — legt ook vast welke eerdere factuur bij dezelfde
  // periode hoort, zodat de dialoog verderop die kan voorstellen om te vervangen.
  const { van: perVan, tot: perTot } = _urenPeriode();

  // Periode op de factuur: één maand, of de hele reeks bij "Meerdere maanden"
  const maandLabel = _urenPeriodeLabel();

  // Eenheid van deze opdrachtgever (uur/dag) — bepaalt de factuurregels.
  // Uit de ingaves zelf, met het opdrachtgever-register als fallback.
  const opdrEenheid = items.find(u=>u.eenheid)?.eenheid || eenheidVanOpdrachtgever(opdr);
  const eInfo = eenheidInfo(opdrEenheid);

  // Drie factuurindelingen (per opdrachtgever in te stellen):
  // - regelPerDienst: elke ingave een eigen regel met datum en notitie — voor klanten
  //   die per dienst gespecificeerd willen zien;
  // - allesOpEenRegel: alle uren samen, ook met toeslag of een ander tarief;
  // - standaard: samengevoegd per tarieftype, één regel per tarief.
  const perDienst = !!opdrObj.regelPerDienst;
  const samen = !perDienst && !!opdrObj.allesOpEenRegel;
  let regelLijst;
  if(perDienst){
    regelLijst = items.map(u=>({
      // Notitie vervangt het tarieflabel — bij een toeslag moet die er dan wél bij,
      // anders ziet de klant alleen een hoger uurtarief zonder uitleg.
      label: u.notitie
        ? (u.toeslagPct ? toeslagLabel(u.notitie, u.toeslagPct) : u.notitie)
        : (u.tariefLabel || eInfo.gewerkt),
      datum: u.datum || '',
      tarief: parseFloat(u.tariefBedrag)||0,
      uren: parseFloat(u.uren)||0,
      bedrag: parseFloat(u.bedrag)||0
    }));
  } else {
    // Groepeer per tarieftype (aantal = uren óf dagen, afhankelijk van eenheid)
    const groepen = {};
    items.forEach(u=>{
      const lbl = u.tariefLabel || eInfo.gewerkt;
      const tarief = parseFloat(u.tariefBedrag)||0;
      const key = lbl + '|' + tarief;
      if(!groepen[key]) groepen[key] = { label:lbl, tarief, uren:0, bedrag:0 };
      groepen[key].uren += parseFloat(u.uren)||0;
      groepen[key].bedrag += parseFloat(u.bedrag)||0;
    });
    regelLijst = Object.values(groepen);
  }

  // Regelbedrag is exact aantal × tarief. De uren worden eerst op 2 decimalen
  // gezet, want dat aantal komt zo op de factuur én in de opgeslagen regel te
  // staan; het bedrag mag daarna NIET afgerond worden.
  regelLijst.forEach(r=>{
    r.uren = Math.round((parseFloat(r.uren)||0)*100)/100;
    r.bedrag = r.uren * (parseFloat(r.tarief)||0);
  });
  if(samen) regelLijst = [_voegUrenRegelsSamen(regelLijst, eInfo.eenheid)];

  const zonderBtw = !!p.urenZonderBtw;
  const btwPct = 21;
  // Exact dezelfde twee formules als slaFactuurOp() in facturen.js: subtotaal is de
  // ongeronde som van aantal × prijs, BTW wordt PER REGEL afgerond. Dat is geen
  // detail — draaiFactuurGBTerug() en de BTW-aangifte herberekenen deze bedragen
  // uit de opgeslagen regels. Rondde je hier anders af, dan haalde de terugdraai
  // een iets ander bedrag van de omzetrekening dan er ooit op geboekt is, bleef er
  // na het vervangen van een factuur een restje staan, en gaf rubriek 1a een ander
  // BTW-bedrag dan er op 1510 staat.
  const subtotaalExcl = regelLijst.reduce((a,r)=>a+r.bedrag,0);
  const btwBedrag = zonderBtw ? 0
    : regelLijst.reduce((a,r)=>a+Rekenregels.btwOver(r.bedrag, btwPct),0);
  const totaalIncl = subtotaalExcl + btwBedrag;

  // ── Factuurnummer, factuurdatum en vervaldatum: de app stelt voor, de eigenaar
  // beslist. Automatisch bepalen ging mis zodra een factuur gecorrigeerd moest
  // worden: dan kreeg de klant een nieuw, hoger nummer terwijl hij het oude al
  // op zijn bureau had liggen.
  const bestaande = _zoekBestaandeUrenFactuur(opdr, perVan, perTot);
  const standaardDatum = bestaande?.datum || new Date().toISOString().slice(0,10);
  const standaardVerval = bestaande?.vervaldatum
    || (()=>{ const d=new Date(standaardDatum); d.setDate(d.getDate()+30); return d.toISOString().slice(0,10); })();

  const keuze = await vraagUrenFactuurGegevens({
    context: bestaande
      ? `Er staat al een factuur voor ${esc(opdr)} over ${esc(maandLabel)}. Laat het nummer staan om die te vervangen, of geef een ander nummer op.`
      : `Factuur voor ${esc(opdr)} over ${esc(maandLabel)} — ${fmt(totaalIncl)} incl. BTW.`,
    nummer: bestaande?.nummer || nextFactuurNummer('uren'),
    datum: standaardDatum,
    vervaldatum: standaardVerval,
    naam: samen ? (opdrObj.urenNaam || eInfo.gewerkt) : ''
  });
  if(!keuze) return;

  const urenNaam       = keuze.naam || eInfo.gewerkt; // leeggemaakt: een factuurregel is nooit leeg
  const factuurNr      = keuze.nummer;
  const datumISO       = keuze.datum;
  const betaaldatumISO = keuze.vervaldatum;
  const vandaagFmt     = new Date(datumISO).toLocaleDateString('nl-NL',{day:'numeric',month:'long',year:'numeric'});
  const betaaldatumFmt = new Date(betaaldatumISO).toLocaleDateString('nl-NL',{day:'numeric',month:'long',year:'numeric'});

  // Hoort het gekozen nummer al bij een uren-factuur, dan vervangen we die. De
  // dialoog heeft dat zichtbaar gemaakt; hier nog een keer de betaal-/bankcheck,
  // want de data kan tussentijds via de cloud gewijzigd zijn.
  const vervangen = (DB.verkoop||[]).find(f=>f && f.type==='uren' && (f.nummer||'').trim()===factuurNr) || null;
  if(vervangen && (vervangen.status==='betaald' || _getBetalingen(vervangen).length)){
    toast(`Factuur ${factuurNr} is al betaald of gekoppeld aan een banktransactie. Draai die betaling eerst terug bij Verkoopfacturen.`,'error',9000);
    return;
  }

  // Opmaak komt uit de gedeelde bouwFactuurHtml() in facturen.js — dezelfde
  // template als de "Factuur"-knop bij verkoopfacturen, zodat er maar een
  // factuurontwerp te onderhouden is (zie CLAUDE.md, geen dubbele code).
  const html = bouwFactuurHtml({
    bedrijf, p,
    klantNaam: opdr,
    klantRegels: [
      opdrObj.straat || opdrObj.adres || '',
      (String(opdrObj.postcode||'')+' '+String(opdrObj.stad||'')).trim(),
      opdrObj.btwNummer ? 'BTW: '+opdrObj.btwNummer : ''
    ],
    factuurNr,
    factuurdatumFmt: vandaagFmt,
    vervaldatumFmt: betaaldatumFmt,
    // Uit de datums zelf: de vervaldatum is nu vrij te kiezen, dus een vaste
    // "30 dagen" op de factuur zou een onwaarheid kunnen worden.
    termijnLabel: berekenTermijnLabel(datumISO, betaaldatumISO),
    kolommen: ['Omschrijving', perDienst?'Datum':'Periode', 'Aantal', ...(samen?[]:[eInfo.tariefLabel]), 'Bedrag'],
    rijen: regelLijst.map(r=>[
      perDienst
        ? r.label
        : samen ? { tekst:urenNaam, klein:r.opbouw } : `${eInfo.gewerkt} — ${r.label}`,
      perDienst ? _factuurDatumKort(r.datum) : maandLabel,
      eenheidAantalTekst(r.gewerkt ?? r.uren, eInfo.eenheid),
      ...(samen ? [] : [fmt(r.tarief)+eInfo.per]),
      fmt(r.bedrag)
    ]),
    subtotaalExcl,
    btwRegels: zonderBtw ? [] : [{label:`BTW ${btwPct}%`, bedrag:btwBedrag}],
    totaalIncl,
    zonderBtw
  });

  // Sla op als verkoop-entry zodat factuurnummer-teller klopt en factuur in dashboard verschijnt.
  // De factuurregels gaan MEE: zonder `regels` toonde de knop "📄 Factuur" bij
  // Verkoopfacturen een lege regeltabel en maakte "Bewerk" er één regel van met
  // aantal 1 en omschrijving "Factuur UF-…" — de urenspecificatie was dan weg.
  const gbOmzetRek = _zorgFactuurRekeningen();
  const verkoopRegels = regelLijst.map(r=>({
    omschrijving: perDienst
      ? `${r.label}${r.datum?' — '+_factuurDatumKort(r.datum):''}`
      : samen
        ? `${urenNaam} (${maandLabel})${r.gewerkt!=null?`: ${r.opbouw}`:''}`
        : `${eInfo.gewerkt} — ${r.label} (${maandLabel})`,
    aantal: r.uren,          // al afgerond op 2 decimalen, en r.bedrag = aantal × tarief
    prijs: parseFloat(r.tarief)||0,
    // Expliciet de omzetrekening waarop hieronder ook geboekt wordt. Leeg laten zou
    // deze omzet in de P&L onder "overig" laten vallen (btw-rapport.js, verdeelFactuur).
    gbId: gbOmzetRek?.id || '',
    btw: zonderBtw ? '0' : String(btwPct)
  }));
  const verkoopEntry = {
    id: vervangen?.id || uid(),
    nummer: factuurNr,
    datum: datumISO,
    vervaldatum: betaaldatumISO,
    klant: opdr,
    adres: _opdrachtgeverAdres(opdrObj),
    btwnr: opdrObj.btwNummer || '',
    regels: verkoopRegels,
    omschrijving: `${eInfo.gewerkt} ${maandLabel}`,
    totaalExcl: subtotaalExcl,
    totaalIncl: totaalIncl,
    totaal: totaalIncl,
    btwBedrag: btwBedrag,
    btwTarief: zonderBtw ? 0 : btwPct,
    status: 'verstuurd',
    type: 'uren',
    // Periode vastleggen zodat een volgende generatie deze factuur terugvindt
    periodeVan: perVan,
    periodeTot: perTot,
    periodeLabel: maandLabel
  };

  if(!_boekGegenereerdeFactuur(verkoopEntry, vervangen)) return;
  openFactuurVenster(html);
}

// ── Gedeeld door maakUrenFactuur() en maakSalesFactuur() ─────────────────────

// Waarschuwt over ontbrekende wettelijk verplichte velden (art. 35a Wet OB 1968).
// Geeft true als er doorgegaan mag worden.
async function _bevestigFactuurVelden(p, opdrObj, opdr){
  const ontbrekend = [];
  if(!p.straat)      ontbrekend.push('Bedrijfsadres (Instellingen → Bedrijfsprofiel)');
  if(!p.btw && !p.urenZonderBtw) ontbrekend.push('BTW-nummer (Instellingen → Bedrijfsprofiel)');
  if(!p.kvk)         ontbrekend.push('KvK-nummer (Instellingen → Bedrijfsprofiel)');
  if(!p.iban)        ontbrekend.push('IBAN (Instellingen → Bedrijfsprofiel)');
  if(!opdrObj.straat && !opdrObj.adres) ontbrekend.push(`Adres van opdrachtgever "${opdr}" (Instellingen → Opdrachtgevers)`);
  if(!ontbrekend.length) return true;
  return bevestig(
    `Waarschuwing: de factuur is mogelijk ongeldig.\n\nOntbrekende verplichte velden:\n• ${ontbrekend.join('\n• ')}\n\nToch doorgaan?`,
    'Toch aanmaken', 'Annuleer'
  );
}

// Adres van een opdrachtgever zoals het in f.adres van een verkoopfactuur staat.
function _opdrachtgeverAdres(opdrObj){
  return [
    opdrObj.straat || opdrObj.adres || '',
    (String(opdrObj.postcode||'')+' '+String(opdrObj.stad||'')).trim()
  ].filter(Boolean).join('\n');
}

// Zorgt dat Debiteuren, Omzet en BTW te betalen bestaan (aangevuld uit
// DEFAULT_GB als ze ontbreken) en geeft de omzetrekening terug. Moet vóór het
// opbouwen van de factuurregels, want die verwijzen naar de omzetrekening
// waar _boekGegenereerdeFactuur() straks ook echt op boekt.
function _zorgFactuurRekeningen(){
  if(!DB.grootboek) DB.grootboek = [];
  [
    {nummer:'1300', naam:'Debiteuren',              type:'activa'},
    {nummer:'4000', naam:'Omzet diensten',           type:'omzet'},
    {nummer:'1510', naam:'BTW te betalen (verkoop)', type:'passiva'},
  ].forEach(def => {
    const bestaat = DB.grootboek.find(g=>g.nummer===def.nummer);
    if(!bestaat) DB.grootboek.push({id:'gb_auto_'+def.nummer, ...def, saldo:0});
  });
  return DB.grootboek.find(g=>g.type==='omzet')
      || DB.grootboek.find(g=>(g.naam||'').toLowerCase().includes('omzet'));
}

// Zet een gegenereerde factuur (uren of sales) in DB.verkoop en boekt hem
// (factuurstelsel, CLAUDE.md #11): Debiteuren D totaalIncl / Omzet C totaalExcl /
// BTW te betalen C btwBedrag. Bij `vervangen` wordt de oude boeking eerst
// gespiegeld (#21.4). Geeft false als save() de handeling heeft teruggedraaid.
function _boekGegenereerdeFactuur(entry, vervangen){
  if(!DB.verkoop) DB.verkoop=[];
  if(vervangen){
    // Oude boeking eerst spiegelen, anders komt de nieuwe er bovenop (#21.4)
    draaiFactuurGBTerug(vervangen, 'verkoop');
    const i = DB.verkoop.findIndex(f=>f.id===vervangen.id);
    if(i>=0) DB.verkoop[i] = entry; else DB.verkoop.push(entry);
  } else {
    DB.verkoop.push(entry);
  }

  const gbDebiteuren = DB.grootboek.find(g=>g.nummer==='1300')
                    || DB.grootboek.find(g=>(g.naam||'').toLowerCase().includes('debiteuren'));
  if(gbDebiteuren) gbDebiteuren.saldo = (parseFloat(gbDebiteuren.saldo)||0) + entry.totaalIncl;

  const gbOmzet = DB.grootboek.find(g=>g.type==='omzet')
               || DB.grootboek.find(g=>(g.naam||'').toLowerCase().includes('omzet'));
  if(gbOmzet) gbOmzet.saldo = (parseFloat(gbOmzet.saldo)||0) + entry.totaalExcl;

  // Drempel MOET gelijk blijven aan die in draaiFactuurGBTerug() (facturen.js),
  // anders draait vervangen/verwijderen niet exact terug wat hier geboekt is.
  if(entry.btwBedrag > 0.01){
    const gbBtw = DB.grootboek.find(g=>g.nummer==='1510')
               || DB.grootboek.find(g=>g.nummer==='1530')
               || DB.grootboek.find(g=>(g.naam||'').toLowerCase().includes('btw te betalen'));
    if(gbBtw) gbBtw.saldo = (parseFloat(gbBtw.saldo)||0) + entry.btwBedrag;
  }

  // save() draait de hele handeling terug zodra de balans niet klopt. Dat resultaat
  // MOET gecontroleerd worden (zie state.js), anders volgt een succesmelding en
  // een factuurvenster terwijl er niets bewaard is.
  if(!save()){
    toast('De factuur is niet aangemaakt: de balans zou er niet meer door kloppen. Er is niets gewijzigd.','error',9000);
    return false;
  }

  // Verkooplijst en dashboard bijwerken — bij vervangen verandert een bestaande
  // rij, en die blijft anders de oude bedragen tonen tot de pagina herladen wordt.
  if(typeof renderFacturen==='function') renderFacturen('verkoop');
  if(typeof renderDashboard==='function') renderDashboard();

  toast(vervangen
    ? `Factuur ${entry.nummer} vervangen — de oude boeking is teruggedraaid.`
    : `Factuur ${entry.nummer} aangemaakt.`, 'success', 6000);
  return true;
}

// ============================================================
// SALES — medewerker vult per maand zijn omzet excl. BTW in, eigenaar keurt
// goed en factureert per opdrachtgever per maand.
//
// Een sales-ingave staat in hetzelfde document als de uren (DB.uren /
// data/uren) met soort:'sales'. Zo werken de bestaande directe cloud-writes
// (voegUrenToe, updateUrenStatus, updateUrenItem, verwijderUrenItem — alle vier
// transactioneel, en de enige schrijvers van data/uren: save() raakt het niet)
// en de security rules ongewijzigd (een klant schrijft via firebase/functions/uren.js), en hoeft de sync-set (#22) niet uitgebreid.
// Gevolg: ELKE uren-doorloop moet isSalesIngave() uitsluiten, anders telt een
// salesbedrag als gewerkte uren mee.
//
// Velden: id, soort:'sales', maand ('YYYY-MM'), datum (maand+'-01', voor
// code die op datum filtert), wie, wieEmail, opdrachtgever, bedrag (excl.
// BTW, 2 decimalen), notitie, status ('ingediend'|'goedgekeurd'|'afgewezen'),
// aangemaakt.
// ============================================================
function isSalesIngave(u){ return u?.soort === 'sales'; }

function _salesMaandLabel(m){
  if(!m) return '';
  const [j,mm] = m.split('-');
  return new Date(j, parseInt(mm)-1, 1).toLocaleDateString('nl-NL',{month:'long',year:'numeric'});
}

// Bedrag-invoer met Nederlandse duizendtallen. parseDecimaalInvoer() leest
// "2.500" als 2,5 — prima voor uren, maar een salesbedrag van € 2.500 zou dan
// € 2,50 worden. Hier: met een komma zijn punten duizendtallen ("2.500,75");
// zonder komma alleen als het patroon er exact op lijkt ("2.500", "12.500.000").
function _parseBedragInvoer(waarde){
  let s = String(waarde||'').replace(/[€\s]/g,'');
  if(s.includes(',')) s = s.replace(/\./g,'').replace(',','.');
  else if(/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g,'');
  return Math.round((parseFloat(s)||0)*100)/100;
}

function _salesHuidigeMaand(){
  const nu = new Date();
  return nu.getFullYear() + '-' + String(nu.getMonth()+1).padStart(2,'0');
}

// Bestaat er voor deze medewerker al een (niet-afgewezen) ingave voor dezelfde
// opdrachtgever, maand én notitie? Meerdere bedragen per maand mogen (bv. "Sales"
// en "Promotievideo", die op aparte facturen kunnen), maar twee keer hetzelfde
// zou dubbel gefactureerd worden. `behalveId` = de ingave die nu bewerkt wordt.
function _salesDubbel(wieEmail, wieNaam, opdr, maand, notitie, behalveId){
  const email = String(wieEmail||'').toLowerCase();
  const not = String(notitie||'').trim().toLowerCase();
  return (DB.uren||[]).find(u=>
    isSalesIngave(u) && u.id!==behalveId && u.status!=='afgewezen' &&
    u.opdrachtgever===opdr && u.maand===maand &&
    String(u.notitie||'').trim().toLowerCase()===not &&
    (email ? String(u.wieEmail||'').toLowerCase()===email : u.wie===wieNaam)
  ) || null;
}

// Eigenaar: zichtbaar als minstens één medewerker van dit bedrijf de module heeft.
// Ook zolang er sales staan: anders is ingediende sales onvindbaar zodra de laatste gebruiker geen sales meer heeft.
function isSalesInGebruik(){
  return (DB.uren||[]).some(isSalesIngave) || (DB.kassiers||[]).some(k=>
    (k.modules||[]).includes('sales') && (k.bedrijven||[]).includes(huidigBedrijf));
}

// ---- Kassier (telefoon) ----
function renderMobSales(){
  const sel = document.getElementById('mob-sales-opdrachtgever');
  if(sel){
    const vorige = sel.value;
    const lijst = (DB.profiel?.opdrachtgevers||[]).map(o=>o.naam).filter(Boolean);
    sel.innerHTML = lijst.length
      ? lijst.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('')
      : '<option value="">Geen opdrachtgevers — vraag de eigenaar</option>';
    if(lijst.includes(vorige)) sel.value = vorige;
  }
  const formulier = document.getElementById('mob-sales-form');
  if(formulier && formulier._bedrijf !== huidigBedrijf){ // geen invoer van een ander bedrijf meenemen
    formulier._bedrijf = huidigBedrijf;
    ['mob-sales-bedrag','mob-sales-notitie'].forEach(id=>{ document.getElementById(id).value = ''; });
  }
  const maandEl = document.getElementById('mob-sales-maand');
  if(maandEl && !maandEl.value) maandEl.value = _salesHuidigeMaand();

  const el = document.getElementById('mob-sales-lijst');
  if(!el) return;
  const mijnEmail = String(_actieveKassier?.email||'').toLowerCase();
  const mijn = (DB.uren||[]).filter(u=>isSalesIngave(u) &&
    (mijnEmail ? String(u.wieEmail||'').toLowerCase()===mijnEmail : u.wie===_actieveKassier?.naam))
    .sort((a,b)=>(b.maand||'').localeCompare(a.maand||'') || String(b.aangemaakt||'').localeCompare(String(a.aangemaakt||'')))
    .slice(0,12);
  if(!mijn.length){
    el.innerHTML = '<div style="color:rgba(255,255,255,0.25);font-size:14px;padding:16px 0">Nog geen sales ingediend.</div>';
    return;
  }
  el.innerHTML = mijn.map(u=>{
    const st = u.status==='goedgekeurd' ? ['goed','Goedgekeurd']
             : u.status==='afgewezen'   ? ['afgekeurd','Afgewezen']
             : ['ingediend','Ingediend'];
    const intrekken = u.status==='ingediend'
      ? `<button class="mob-factuur-btn terug" onclick="mobTrekIngaveIn('${u.id}')">↩ Intrekken</button>` : '';
    return `<div class="mob-lijst-item mob-factuur-item">
      <div class="mob-factuur-top">
        <div>
          <div class="mob-lijst-datum">${esc(u.opdrachtgever||'')} · ${esc(_salesMaandLabel(u.maand))}</div>
          <div class="mob-lijst-bedrag" style="font-size:15px;">${fmt(u.bedrag||0)} <span style="font-size:11px;opacity:.6;font-weight:400;">excl. BTW</span></div>
          ${u.notitie?`<div style="font-size:12px;color:rgba(255,255,255,0.45);margin-top:2px;">${esc(u.notitie)}</div>`:''}
        </div>
        <span class="mob-lijst-status ${st[0]}">${st[1]}</span>
      </div>
      ${intrekken}
    </div>`;
  }).join('');
}

async function mobSlaSalesOp(){
  if(!checkOnline()) return;
  const opdr    = document.getElementById('mob-sales-opdrachtgever')?.value || '';
  const maand   = document.getElementById('mob-sales-maand')?.value || '';
  const bedrag  = _parseBedragInvoer(document.getElementById('mob-sales-bedrag')?.value);
  const notitie = document.getElementById('mob-sales-notitie')?.value.trim() || '';
  const wie      = _actieveKassier?.naam || '';
  const wieEmail = String(_actieveKassier?.email||'').toLowerCase();

  if(!opdr){ toast('Kies een opdrachtgever.','error'); return; }
  if(!/^\d{4}-\d{2}$/.test(maand)){ toast('Kies een maand.','error'); return; }
  if(!(bedrag > 0)){ toast('Vul het bedrag excl. BTW in.','error'); return; }
  const dubbel = _salesDubbel(wieEmail, wie, opdr, maand, notitie);
  if(dubbel){
    toast(`Je hebt voor ${opdr} over ${_salesMaandLabel(maand)} al ${fmt(dubbel.bedrag)} ingediend${notitie?` met notitie "${notitie}"`:' zonder notitie'}. `+
          (dubbel.status==='ingediend' ? 'Trek die eerst in, of geef dit bedrag een andere notitie (bv. "Promotievideo").' : 'Die is al goedgekeurd — vraag de eigenaar om het aan te passen, of geef dit bedrag een andere notitie.'),
          'error', 8000);
    return;
  }

  const btn = document.getElementById('mob-sales-indienen-btn');
  if(btn) btn.disabled = true;
  const r = await _stuurKlantIngave('dienSalesIn', { opdrachtgever: opdr, maand, bedrag, notitie });
  if(btn) btn.disabled = false;
  if(!r) return;

  toast(`Sales ${_salesMaandLabel(maand)} ingediend: ${fmt(bedrag)} excl. BTW.`,'success');
  document.getElementById('mob-sales-bedrag').value = '';
  document.getElementById('mob-sales-notitie').value = '';
  renderMobSales();
}

// ---- Eigenaar: overzicht, goedkeuren, factureren ----
function _salesFilterMaand(){
  const el = document.getElementById('sales-filter-maand');
  if(el && !el.value) el.value = _salesHuidigeMaand();
  return el?.value || _salesHuidigeMaand();
}

// Op welke factuur staat deze ingave? Een salesfactuur legt in `salesIds` vast
// welke ingaves erop staan, zodat er per opdrachtgever per maand meerdere
// facturen kunnen zijn (bv. sales en promotievideo apart).
function _salesFactuurVan(id){
  return (DB.verkoop||[]).find(f=>
    f && f.type==='sales' && Array.isArray(f.salesIds) && f.salesIds.includes(id)
  ) || null;
}

// Salesfacturen van vóór de vinkjes (zonder `salesIds`) weten niet welke
// ingaves erop staan. Alleen exact op de vastgelegde periode — nooit gokken
// welke ingaves dat waren (CLAUDE.md #29); we waarschuwen alleen.
function _oudeSalesFactuur(opdr, maand){
  return (DB.verkoop||[]).find(f=>
    f && f.type==='sales' && !Array.isArray(f.salesIds) &&
    f.klant===opdr && f.periodeVan===maand && f.periodeTot===maand
  ) || null;
}

// Vinkjes in het Salesoverzicht (alleen in het geheugen). Zonder eigen keuze
// staat een goedgekeurde ingave aangevinkt zolang hij nog op geen factuur staat.
const _salesVink = {};
function _salesAangevinkt(u){
  if(u.status!=='goedgekeurd') return false;
  return (u.id in _salesVink) ? _salesVink[u.id] : !_salesFactuurVan(u.id);
}
function salesVink(id, aan){
  _salesVink[id] = !!aan;
  renderSalesoverzicht();
}

function renderSalesoverzicht(){
  werkMenuBij();
  const maand = _salesFilterMaand();
  const lijst = (DB.uren||[]).filter(u=>isSalesIngave(u) && u.maand===maand);
  const geldig = lijst.filter(u=>u.status!=='afgewezen');
  const z=(id,v)=>{ const e=document.getElementById(id); if(e) e.textContent=v; };
  z('sov-bedrag', fmt(geldig.reduce((a,u)=>a+(parseFloat(u.bedrag)||0),0)));
  z('sov-goed',   fmt(geldig.filter(u=>u.status==='goedgekeurd').reduce((a,u)=>a+(parseFloat(u.bedrag)||0),0)));
  z('sov-wacht',  String(lijst.filter(u=>u.status==='ingediend').length));
  z('sov-opdr',   String(new Set(geldig.map(u=>u.opdrachtgever)).size));

  const el = document.getElementById('sales-overzicht-lijst');
  if(!el) return;
  if(!lijst.length){
    el.innerHTML = `<div style="color:var(--text-dim);padding:24px 0;text-align:center;">Geen sales ingediend over ${esc(_salesMaandLabel(maand))}.</div>`;
    return;
  }

  const perOpdr = {};
  lijst.forEach(u=>{ (perOpdr[u.opdrachtgever] ||= []).push(u); });
  const th = (t,r)=>`<th style="padding:4px 8px;text-align:${r?'right':'left'};font-size:11px;color:var(--text-dim);font-weight:600;">${t}</th>`;

  el.innerHTML = Object.keys(perOpdr).sort().map(opdr=>{
    const items = perOpdr[opdr].sort((a,b)=>(a.wie||'').localeCompare(b.wie||''));
    const som = items.filter(u=>u.status!=='afgewezen').reduce((a,u)=>a+(parseFloat(u.bedrag)||0),0);
    const gekozen = items.filter(_salesAangevinkt);
    const kanFactureren = gekozen.length > 0;
    const wacht = items.some(u=>u.status==='ingediend');
    const oude = _oudeSalesFactuur(opdr, maand);
    // Staat een gekozen ingave al op een factuur, dan wordt die vervangen
    // (ook als er nieuwe bedragen bij komen).
    const gekozenFacturen = new Set(gekozen.map(u=>_salesFactuurVan(u.id)?.nummer).filter(Boolean));
    const opnieuw = gekozenFacturen.size===1;

    const rijen = items.map(u=>{
      const fct = _salesFactuurVan(u.id);
      const vink = u.status==='goedgekeurd'
        ? `<input type="checkbox" ${_salesAangevinkt(u)?'checked':''} onchange="salesVink('${u.id}',this.checked)" title="Op de factuur" style="width:auto;cursor:pointer;">`
        : '';
      const opFactuur = fct ? `<span style="font-size:10px;color:var(--text-dim);margin-left:6px;white-space:nowrap;">op ${esc(fct.nummer||'')}</span>` : '';
      const keur = u.status==='goedgekeurd'
        ? '<span style="color:#16a34a;">✓</span>'
        : u.status==='afgewezen'
        ? '<span style="color:var(--text-dim);font-size:11px;">afgewezen</span>'
        : `<span style="display:inline-flex;gap:6px;">
             <button onclick="salesKeur('${u.id}','goedgekeurd')" style="font-size:11px;padding:2px 8px;border-radius:5px;border:none;background:#16a34a;color:#fff;cursor:pointer;">Goedkeuren</button>
             <button onclick="salesKeur('${u.id}','afgewezen')" style="font-size:11px;padding:2px 8px;border-radius:5px;border:1px solid var(--border);background:var(--surface);color:var(--text-mid);cursor:pointer;">×</button>
           </span>`;
      const knoppen = `<span style="display:inline-flex;gap:4px;align-items:center;">${keur}<button onclick="openSalesModal('${u.id}')" title="Bewerken" style="font-size:12px;padding:2px 6px;border-radius:5px;border:1px solid var(--border);background:var(--surface);cursor:pointer;">✏️</button><button onclick="verwijderSales('${u.id}')" title="Verwijderen" style="font-size:12px;padding:2px 6px;border-radius:5px;border:none;background:#ef4444;color:#fff;cursor:pointer;">🗑</button></span>`;
      const afgewezen = u.status==='afgewezen' ? 'opacity:0.45;text-decoration:line-through;' : '';
      return `<tr style="${afgewezen}">
        <td style="padding:6px 4px 6px 8px;width:24px;">${vink}</td>
        <td style="padding:6px 8px;font-size:12px;">${esc(u.wie||'')}</td>
        <td style="padding:6px 8px;font-size:12px;text-align:right;font-family:var(--mono);">${fmt(u.bedrag||0)}</td>
        <td style="padding:6px 8px;font-size:12px;color:var(--text-dim);">${esc(u.notitie||'')}${opFactuur}</td>
        <td style="padding:6px 8px;text-align:right;">${knoppen}</td>
      </tr>`;
    }).join('');

    return `<div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:14px 16px;margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:10px;flex-wrap:wrap;">
        <div>
          <strong style="font-size:15px;">${esc(opdr)}</strong>
          <span style="font-size:12px;color:var(--text-mid);margin-left:10px;">${fmt(som)} excl. BTW</span>
          ${oude?`<span style="font-size:11px;color:var(--warning);margin-left:10px;" title="Deze factuur is van vóór de vinkjes: niet bekend welke bedragen erop staan">⚠ Oude factuur ${esc(oude.nummer||'')}</span>`:''}
        </div>
        <button onclick="maakSalesFactuur('${encodeURIComponent(opdr)}')" ${kanFactureren?'':'disabled'}
          style="font-size:12px;padding:6px 14px;border-radius:6px;border:none;background:var(--accent);color:#fff;cursor:${kanFactureren?'pointer':'default'};opacity:${kanFactureren?1:.5};"
          title="${kanFactureren?(wacht?'Alleen de aangevinkte, goedgekeurde bedragen gaan op de factuur':'Alleen de aangevinkte bedragen gaan op de factuur'):'Vink een goedgekeurd bedrag aan'}">
          🧾 ${opnieuw?`${esc([...gekozenFacturen][0])} opnieuw maken`:'Factuur maken'} (${gekozen.length})${wacht?' *':''}
        </button>
      </div>
      <table style="width:100%;border-collapse:collapse;">
        <thead><tr style="border-bottom:1px solid var(--border);"><th></th>${th('Medewerker')}${th('Bedrag excl. BTW',1)}${th('Omschrijving')}${th('Status',1)}</tr></thead>
        <tbody>${rijen}</tbody>
      </table>
    </div>`;
  }).join('');
}

function salesKeur(id, status){
  const u = (DB.uren||[]).find(x=>x.id===id);
  if(!u || !isSalesIngave(u)) return;
  if(!checkOnline()) return;
  // Niet meer goedgekeurd → van de factuur af (factuur eerst, dan de ingave).
  if(status!=='goedgekeurd' && !_werkSalesFactuurBij(id, {status})) return;
  u.status = status;
  localStorage.setItem(storageKey(), JSON.stringify(DB));
  _urenCloudWrite(fb=>fb.updateUrenStatus(huidigBedrijf, id, status), 'Bijwerken mislukt — probeer opnieuw.');
  renderSalesoverzicht();
}

async function verwijderSales(id){
  const u = (DB.uren||[]).find(x=>x.id===id);
  if(!u || !isSalesIngave(u)) return;
  if(!checkOnline()) return;
  const fct = _salesFactuurVan(id);
  const opFactuur = !fct ? ''
    : fct.salesIds.length>1 ? `\n\nDit bedrag staat op factuur ${fct.nummer}. Die wordt bijgewerkt en opnieuw geboekt.`
    : `\n\nDit is het enige bedrag op factuur ${fct.nummer}. Die factuur wordt ook verwijderd.`;
  const ok = await bevestig(`Sales van ${u.wie||'?'} voor ${u.opdrachtgever} over ${_salesMaandLabel(u.maand)} (${fmt(u.bedrag)}) verwijderen?${opFactuur}`, 'Verwijderen', 'Verwijderen');
  if(!ok) return;
  // Factuur eerst bijwerken; lukt dat niet, dan blijft de ingave staan.
  if(!_werkSalesFactuurBij(id, null)) return;
  DB.uren = DB.uren.filter(x=>x.id!==id);
  localStorage.setItem(storageKey(), JSON.stringify(DB));
  _urenCloudWrite(fb=>fb.verwijderUrenItem(huidigBedrijf, id), 'Verwijderen mislukt — probeer opnieuw.', true);
  renderSalesoverzicht();
  toast('Sales verwijderd.','success');
}

// Toevoegen (door de eigenaar, meteen goedgekeurd) of bewerken van een ingave.
function openSalesModal(editId){
  const bestaand = editId ? (DB.uren||[]).find(u=>u.id===editId && isSalesIngave(u)) : null;
  if(editId && !bestaand){ toast('Sales-ingave niet gevonden.','error'); return; }
  const kassiers = (DB.kassiers||[]).filter(k=>(k.bedrijven||[]).includes(huidigBedrijf) && (k.modules||[]).includes('sales'));
  if(!bestaand && !kassiers.length){ toast('Geen medewerkers met de module Sales in dit bedrijf.','warning'); return; }
  const opdrachtgevers = (DB.profiel?.opdrachtgevers||[]).map(o=>o.naam).filter(Boolean);
  if(!opdrachtgevers.length){ toast('Voeg eerst een opdrachtgever toe (⚙ Opdrachtgevers).','warning'); return; }

  document.getElementById('sm-titel').textContent = bestaand ? 'Sales bewerken' : 'Sales toevoegen';
  document.getElementById('sm-edit-id').value = editId || '';
  const kasSel = document.getElementById('sm-kassier');
  // Bij bewerken: de oorspronkelijke medewerker altijd selecteerbaar, ook als
  // zijn module inmiddels uit staat.
  const opties = kassiers.map(k=>({naam:k.naam, email:String(k.email||'').toLowerCase()}));
  if(bestaand && !opties.some(o=>o.email && o.email===String(bestaand.wieEmail||'').toLowerCase()))
    opties.unshift({naam:bestaand.wie||'?', email:String(bestaand.wieEmail||'').toLowerCase()});
  kasSel.innerHTML = opties.map((o,i)=>`<option value="${i}">${esc(o.naam)}</option>`).join('');
  kasSel._opties = opties;
  if(bestaand){
    const i = opties.findIndex(o=>o.email===String(bestaand.wieEmail||'').toLowerCase());
    kasSel.value = String(Math.max(0,i));
  }
  const opdrSel = document.getElementById('sm-opdrachtgever');
  const opdrLijst = bestaand && !opdrachtgevers.includes(bestaand.opdrachtgever) ? [bestaand.opdrachtgever, ...opdrachtgevers] : opdrachtgevers;
  opdrSel.innerHTML = opdrLijst.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('');
  if(bestaand) opdrSel.value = bestaand.opdrachtgever;
  document.getElementById('sm-maand').value   = bestaand?.maand || _salesFilterMaand();
  document.getElementById('sm-bedrag').value  = bestaand ? String(bestaand.bedrag).replace('.',',') : '';
  document.getElementById('sm-notitie').value = bestaand?.notitie || '';
  openModal('modal-sales');
}

function slaSalesModalOp(){
  const editId  = document.getElementById('sm-edit-id').value || '';
  const kasSel  = document.getElementById('sm-kassier');
  const kassier = (kasSel._opties||[])[parseInt(kasSel.value||'0')];
  const opdr    = document.getElementById('sm-opdrachtgever').value || '';
  const maand   = document.getElementById('sm-maand').value || '';
  const bedrag  = _parseBedragInvoer(document.getElementById('sm-bedrag').value);
  const notitie = document.getElementById('sm-notitie').value.trim();

  if(!kassier){ toast('Kies een medewerker.','error'); return; }
  if(!opdr){ toast('Kies een opdrachtgever.','error'); return; }
  if(!/^\d{4}-\d{2}$/.test(maand)){ toast('Kies een maand.','error'); return; }
  if(!(bedrag > 0)){ toast('Vul het bedrag excl. BTW in.','error'); return; }
  const dubbel = _salesDubbel(kassier.email, kassier.naam, opdr, maand, notitie, editId);
  if(dubbel){
    toast(`${kassier.naam} heeft voor ${opdr} over ${_salesMaandLabel(maand)} al ${fmt(dubbel.bedrag)} staan${notitie?` met notitie "${notitie}"`:' zonder notitie'}. Pas die aan, of geef dit bedrag een andere notitie (bv. "Promotievideo").`,'error',8000);
    return;
  }
  if(!checkOnline()) return;

  const velden = { maand, datum: maand+'-01', wie: kassier.naam, wieEmail: kassier.email, opdrachtgever: opdr, bedrag, notitie };
  if(editId){
    const u = (DB.uren||[]).find(x=>x.id===editId);
    if(!u){ toast('Sales-ingave niet gevonden.','error'); return; }
    // Staat hij op een factuur, dan die eerst bijwerken en opnieuw boeken.
    if(!_werkSalesFactuurBij(editId, velden)) return;
    Object.assign(u, velden);
    _urenCloudWrite(fb=>fb.updateUrenItem(huidigBedrijf, editId, JSON.stringify(velden)), 'Opslaan mislukt — probeer opnieuw.');
    toast('Sales bijgewerkt.','success');
  } else {
    const ingave = { id: uid(), soort:'sales', ...velden, status:'goedgekeurd', aangemaakt: new Date().toISOString() };
    if(!DB.uren) DB.uren = [];
    DB.uren.push(ingave);
    slaUrenOpCloud(ingave);
    toast(`Sales toegevoegd voor ${kassier.naam}.`,'success');
  }
  localStorage.setItem(storageKey(), JSON.stringify(DB));
  closeModal('modal-sales');
  // Overzicht naar de maand van de ingave, zodat hij direct zichtbaar is
  const f = document.getElementById('sales-filter-maand');
  if(f) f.value = maand;
  renderSalesoverzicht();
}

// Factuur over één maand voor één opdrachtgever, uit de AANGEVINKTE goedgekeurde
// bedragen (zo kunnen bv. sales en een promotievideo op aparte facturen).
// Per ingave één regel "<notitie of Sales-/verkoopwerkzaamheden> <maand> — <naam>"
// met het bedrag — geen aantal of tarief.
async function maakSalesFactuur(opdrEnc){
  const opdr  = decodeURIComponent(opdrEnc);
  const maand = _salesFilterMaand();
  const alle  = (DB.uren||[]).filter(u=>isSalesIngave(u) && u.maand===maand && u.opdrachtgever===opdr);
  const items = alle.filter(_salesAangevinkt).sort((a,b)=>(a.wie||'').localeCompare(b.wie||'') || (a.notitie||'').localeCompare(b.notitie||''));
  if(!items.length){ toast('Vink een goedgekeurd bedrag aan — alleen aangevinkte bedragen worden gefactureerd.','warning'); return; }

  // Een ingave mag maar op één factuur staan. Gekozen ingaves die al op een
  // factuur staan bepalen welke factuur vervangen wordt — van twee verschillende
  // facturen tegelijk kan dus niet.
  const huidigeFacturen = [...new Set(items.map(u=>_salesFactuurVan(u.id)).filter(Boolean))];
  if(huidigeFacturen.length > 1){
    toast(`De aangevinkte bedragen staan op verschillende facturen (${huidigeFacturen.map(f=>f.nummer).join(', ')}). Maak die één voor één opnieuw.`,'error',9000);
    return;
  }
  const bestaande = huidigeFacturen[0] || null;
  const oude = _oudeSalesFactuur(opdr, maand);
  if(!bestaande && oude){
    const ok = await bevestig(
      `Er staat al een salesfactuur ${oude.nummer} voor ${opdr} over ${_salesMaandLabel(maand)}, van vóór de vinkjes. Niet bekend is welke bedragen daarop staan.\n\nControleer dat deze bedragen daar niet al op staan — anders factureer je ze dubbel.`,
      'Oude factuur in deze maand', 'Toch maken');
    if(!ok) return;
  }
  const openstaand = alle.filter(u=>u.status==='ingediend');
  if(openstaand.length){
    const ok = await bevestig(
      `${openstaand.length} bedrag(en) voor ${opdr} wacht(en) nog op goedkeuring en gaan NIET mee op de factuur.\n\nToch de factuur maken met alleen de aangevinkte, goedgekeurde bedragen?`,
      'Nog niet alles goedgekeurd', 'Toch maken');
    if(!ok) return;
  }

  const p = DB.profiel || {};
  const opdrObj = (p.opdrachtgevers||[]).find(o=>o.naam===opdr) || {};
  if(!await _bevestigFactuurVelden(p, opdrObj, opdr)) return;

  const maandLabel = _salesMaandLabel(maand);
  const voorlopig = _bouwSalesFactuurEntry(opdr, maand, items, {});
  const totaalIncl = voorlopig.totaalIncl;

  const standaardDatum = bestaande?.datum || new Date().toISOString().slice(0,10);
  const standaardVerval = bestaande?.vervaldatum
    || (()=>{ const d=new Date(standaardDatum); d.setDate(d.getDate()+30); return d.toISOString().slice(0,10); })();
  const keuze = await vraagUrenFactuurGegevens({
    type: 'sales',
    context: bestaande
      ? `De aangevinkte bedragen staan al op salesfactuur ${esc(bestaande.nummer||'')}. Laat het nummer staan om die te vervangen (${fmt(totaalIncl)} incl. BTW).`
      : `Salesfactuur voor ${esc(opdr)} over ${esc(maandLabel)} — ${items.length} bedrag(en), ${fmt(totaalIncl)} incl. BTW.`,
    nummer: bestaande?.nummer || nextFactuurNummer('sales'),
    datum: standaardDatum,
    vervaldatum: standaardVerval
  });
  if(!keuze) return;

  const factuurNr = keuze.nummer;
  const vervangen = (DB.verkoop||[]).find(f=>f && f.type==='sales' && (f.nummer||'').trim()===factuurNr) || null;
  if(vervangen && (vervangen.status==='betaald' || _getBetalingen(vervangen).length)){
    toast(`Factuur ${factuurNr} is al betaald of gekoppeld aan een banktransactie. Draai die betaling eerst terug bij Verkoopfacturen.`,'error',9000);
    return;
  }
  // Een ander nummer gekozen terwijl bedragen al op een factuur staan: dan
  // zouden ze op twee facturen komen.
  if(bestaande && (!vervangen || vervangen.id!==bestaande.id)){
    toast(`De aangevinkte bedragen staan al op ${bestaande.nummer}. Gebruik dat nummer om die factuur te vervangen, of vink ze uit.`,'error',9000);
    return;
  }
  // Het nummer van een andere salesfactuur intypen zou die overschrijven en de
  // bedragen die erop stonden weer vrijgeven (dubbel factureren). Vervangen kan
  // alleen door bedragen van die factuur zelf aan te vinken.
  if(vervangen && !bestaande && (Array.isArray(vervangen.salesIds) || vervangen.klant!==opdr)){
    toast(`${factuurNr} is een andere salesfactuur${vervangen.klant!==opdr?` (${vervangen.klant})`:''}. Kies een nieuw nummer, of vink de bedragen van die factuur aan om hem opnieuw te maken.`,'error',9000);
    return;
  }

  const entry = _bouwSalesFactuurEntry(opdr, maand, items, {
    id: vervangen?.id, nummer: factuurNr, datum: keuze.datum, vervaldatum: keuze.vervaldatum
  });

  if(!_boekGegenereerdeFactuur(entry, vervangen)) return;
  // Vinkjes terug naar de standaard: gefactureerd = uit.
  items.forEach(u=>{ delete _salesVink[u.id]; });
  (vervangen?.salesIds||[]).forEach(id=>{ delete _salesVink[id]; });
  renderSalesoverzicht();
  openFactuurVenster(bouwVerkoopFactuurDocument(entry));
}

// Bouwt de verkoopfactuur (entry voor DB.verkoop) uit sales-ingaves. Gedeeld door
// maakSalesFactuur() en _werkSalesFactuurBij(), zodat een bijgewerkte factuur
// precies zo wordt opgebouwd en geboekt als een nieuwe.
// Per ingave één regel: letterlijk de ingevulde omschrijving. Alleen als die leeg
// is valt de regel terug op "Sales-/verkoopwerkzaamheden <maand>".
function _bouwSalesFactuurEntry(opdr, maand, items, {id, nummer, datum, vervaldatum, status}){
  const p = DB.profiel || {};
  const opdrObj = (p.opdrachtgevers||[]).find(o=>o.naam===opdr) || {};
  const maandLabel = _salesMaandLabel(maand);
  // De omschrijving komt ONGEWIJZIGD op de factuur: de gebruiker bepaalt zelf de
  // volledige regeltekst, dus hier niets aan plakken (geen maand, geen naam — de
  // klanten zijn zzp'ers zonder personeel). Art. 35a Wet OB vraagt wel de aard van
  // de dienst en de periode; die horen dus in de omschrijving zelf te staan.
  // Lege omschrijving valt terug op de oude tekst, zodat een factuurregel nooit leeg is.
  const regelLijst = items.map(u=>({
    omschrijving: String(u.notitie||'').trim() || `Sales-/verkoopwerkzaamheden ${maandLabel}`,
    bedrag: Math.round((parseFloat(u.bedrag)||0)*100)/100
  }));

  const zonderBtw = !!p.urenZonderBtw;
  const btwPct = 21;
  // Zelfde formules als slaFactuurOp() (CLAUDE.md #30): subtotaal = som van
  // aantal × prijs (aantal is hier 1), BTW per regel afgerond.
  const subtotaalExcl = regelLijst.reduce((a,r)=>a+r.bedrag,0);
  const btwBedrag = zonderBtw ? 0 : regelLijst.reduce((a,r)=>a+Rekenregels.btwOver(r.bedrag, btwPct),0);
  const totaalIncl = subtotaalExcl + btwBedrag;

  const gbOmzetRek = nummer ? _zorgFactuurRekeningen() : null;
  return {
    id: id || uid(),
    nummer,
    datum,
    vervaldatum,
    klant: opdr,
    adres: _opdrachtgeverAdres(opdrObj),
    btwnr: opdrObj.btwNummer || '',
    // Aantal 1 × prijs = bedrag: zo rekenen draaiFactuurGBTerug(), de
    // BTW-aangifte en de grootboekkaart exact hetzelfde terug als hier geboekt.
    regels: regelLijst.map(r=>({
      omschrijving: r.omschrijving,
      aantal: 1,
      prijs: r.bedrag,
      gbId: gbOmzetRek?.id || '',
      btw: zonderBtw ? '0' : String(btwPct)
    })),
    omschrijving: `Sales-/verkoopwerkzaamheden ${maandLabel}`,
    totaalExcl: subtotaalExcl,
    totaalIncl,
    totaal: totaalIncl,
    btwBedrag,
    btwTarief: zonderBtw ? 0 : btwPct,
    status: status || 'verstuurd',
    type: 'sales',
    periodeVan: maand,
    periodeTot: maand,
    periodeLabel: maandLabel,
    salesIds: items.map(u=>u.id)
  };
}

// Een sales-ingave op een factuur wordt gewijzigd, verwijderd of afgewezen.
// `wijziging(u)` past de ingave lokaal toe (of `null` = weghalen). Bouwt de
// factuur opnieuw op uit de ingaves die er dan nog bij horen en boekt hem opnieuw
// (oude boeking eerst gespiegeld) — of verwijdert hem als er niets overblijft.
// Doet save() en geeft true/false; de aanroeper schrijft de ingave pas daarna
// naar de cloud, zodat factuur en ingave nooit uit elkaar lopen.
// Staat de ingave op geen factuur, dan is er niets te doen: true.
function _werkSalesFactuurBij(id, nieuweVelden){
  const fct = _salesFactuurVan(id);
  if(!fct) return true;
  if(fct.status==='betaald' || _getBetalingen(fct).length){
    toast(`Dit bedrag staat op factuur ${fct.nummer}, die al betaald is of aan een banktransactie hangt. Draai die betaling eerst terug bij Verkoopfacturen.`,'error',9000);
    return false;
  }
  // De ingaves zoals ze ná de wijziging zijn. Alleen wat nog goedgekeurd is en
  // bij deze opdrachtgever en maand hoort, blijft op de factuur.
  const items = fct.salesIds.map(sid=>{
    const u = (DB.uren||[]).find(x=>x.id===sid && isSalesIngave(x));
    if(!u) return null;
    if(sid!==id) return u;
    return nieuweVelden ? {...u, ...nieuweVelden} : null;
  }).filter(u=>u && u.status==='goedgekeurd' && u.opdrachtgever===fct.klant && u.maand===fct.periodeVan);

  if(!items.length){
    draaiFactuurGBTerug(fct, 'verkoop');
    DB.verkoop = DB.verkoop.filter(f=>f.id!==fct.id);
    if(!save()){ toast('Factuur niet verwijderd: de balans zou niet meer kloppen. Er is niets gewijzigd.','error',9000); return false; }
    toast(`Factuur ${fct.nummer} verwijderd — er stond geen bedrag meer op.`,'info',6000);
    // Net als verwijderFactuur(): bijlagen pas ná de geslaagde save opruimen.
    verwijderAlleBijlagen(fct.id, fct.bijlagenMeta);
  } else {
    const entry = _bouwSalesFactuurEntry(fct.klant, fct.periodeVan, items, {
      id: fct.id, nummer: fct.nummer, datum: fct.datum, vervaldatum: fct.vervaldatum, status: fct.status
    });
    // Velden die niet uit de ingaves komen (notities, bijlagen) blijven staan.
    ['notities','kvk','bijlagenMeta'].forEach(k=>{ if(fct[k]!==undefined) entry[k]=fct[k]; });
    if(!_boekGegenereerdeFactuur(entry, fct)) return false;
  }
  if(typeof renderFacturen==='function') renderFacturen('verkoop');
  if(typeof renderDashboard==='function') renderDashboard();
  return true;
}

// ── Kassaoverzicht (eigenaar) ──
function renderKassaoverzicht(){
  werkMenuBij();
  const filter = document.getElementById('kassa-filter-status')?.value||'';
  const alle = alleKassalijsten();
  let lijst = [...alle].sort((a,b)=>b.datum.localeCompare(a.datum));
  if(filter) lijst = lijst.filter(k=>k.status===filter);

  // Stats
  const geboekt  = alle.filter(k=>k.status==='goedgekeurd');
  // Gebruik totaalOmzetIncl voor weergave — dat is wat fysiek in de kassa zat
  const totOmzet = geboekt.reduce((a,k)=>a+parseFloat(k.totaalOmzetIncl||k.totaalOmzet||0),0);
  // Contant in kas = exact het bedrag dat keurKassaGoed op rekening 1000 boekt:
  // totContant als die gevuld is, anders de omzet incl BTW, min de uitgaven.
  const totCont  = geboekt.reduce((a,k)=>{
    const cont = parseFloat(k.totContant||0);
    const incl = parseFloat(k.totaalOmzetIncl||k.totaalOmzet||0);
    return a + (cont>0?cont:incl) - parseFloat(k.totUitgaven||0);
  },0);
  const wacht    = alle.filter(k=>k.status==='ingediend').length;
  // BTW die met deze kassalijsten is meegeboekt naar de BTW-schuldrekening.
  const totBtw   = geboekt.reduce((a,k)=>{
    const incl = parseFloat(k.totaalOmzetIncl||k.totaalOmzet||0);
    const excl = parseFloat(k.totaalOmzet||0);
    return a + parseFloat(k.omzetBtw||(incl-excl)||0);
  },0);

  const s = id => document.getElementById(id);
  if(s('kov-omzet'))   s('kov-omzet').textContent   = fmt(totOmzet);
  if(s('kov-contant')) s('kov-contant').textContent  = fmt(totCont);
  if(s('kov-wacht'))   s('kov-wacht').textContent    = wacht;
  if(s('kov-btw'))     s('kov-btw').textContent      = fmt(totBtw);

  const el = document.getElementById('kassa-overzicht-lijst');
  if(!el) return;

  if(!lijst.length){
    el.innerHTML='<div class="empty"><span class="icon">💰</span><p>Geen kassalijsten gevonden</p></div>';
    return;
  }

  el.innerHTML = lijst.map(k=>{
    const statusKleur = {ingediend:'#d97706',goedgekeurd:'#16a34a',afgewezen:'#dc2626'}[k.status]||'#64748b';
    const statusLabel = {ingediend:'⏳ Wacht goedkeuring',goedgekeurd:'✓ Goedgekeurd',afgewezen:'✕ Afgewezen'}[k.status]||k.status;

    // Wat de kassier daadwerkelijk heeft ingevoerd — de basis van de hele lijst.
    const begin     = parseFloat(k.beginsaldo||0);
    const eind      = parseFloat(k.eindsaldo||0);
    const omzetIncl = parseFloat(k.totaalOmzetIncl||k.totaalOmzet||0);
    const omzetExcl = parseFloat(k.totaalOmzet||0);
    const btwBedrag = parseFloat(k.omzetBtw||(omzetIncl-omzetExcl)||0);
    const btwTarief = k.btwTarief===null ? '?' : (k.btwTarief ?? DB.profiel?.btwStandaard ?? 21);
    // Kastelling: eind − begin hoort exact de omzet incl BTW te zijn. Wijkt dat af,
    // dan is de lijst met de hand aangepast. Oude lijsten uit de categorie-invoer
    // hebben helemaal geen eindsaldo — daar is er niets te vergelijken.
    const heeftTelling = k.eindsaldo !== undefined && k.eindsaldo !== null && k.eindsaldo !== '';
    const telVerschil  = (eind-begin) - omzetIncl;
    const telAfwijking = heeftTelling && Math.abs(telVerschil) > 0.01;

    // Contant/pin/uitgaven zijn in de huidige invoer altijd 0 — alleen tonen
    // als een (oudere) lijst ze echt gevuld heeft.
    const heeftKasDetails = (parseFloat(k.totContant||0)!==0)
      || (parseFloat(k.totPin||0)!==0) || (parseFloat(k.totUitgaven||0)!==0);
    const categorieen = (k.categorieen||[]).filter(c=>(parseFloat(c.contant)||0)+(parseFloat(c.pin)||0)>0);
    const uitgaven = k.uitgaven||[];

    return `<div class="card" style="margin-bottom:10px;">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:12px;">
        <div>
          <div style="font-size:15px;font-weight:600;">${k.datum}</div>
          <div style="font-size:12px;color:var(--text-mid);margin-top:2px;">
            Ingediend door: ${esc(k.ingevoerdDoor||'')} &nbsp;·&nbsp;
            ${new Date(k.ingevoerdOp).toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit'})}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span style="font-size:12px;font-weight:600;color:${statusKleur};">${statusLabel}</span>
          ${k.status==='ingediend'?`
            <button class="btn btn-primary btn-sm" onclick="keurKassaGoed('${k.id}')">✓ Goedkeuren</button>
            <button class="btn btn-danger btn-sm" onclick="wijsKassaAf('${k.id}')">✕ Afwijzen</button>`
          : k.status==='goedgekeurd'?`<button class="btn btn-secondary btn-sm" onclick="trekKassaGBTerug('${k.id}')">↩ Terugdraaien</button>`
          : ''}
          <button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="verwijderKassalijst('${k.id}')">🗑</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-bottom:12px;">
        <div><div style="font-size:10px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;">Beginsaldo kas</div><div style="font-size:14px;font-family:var(--mono);font-weight:600;margin-top:3px;">${heeftTelling?fmt(begin):'—'}</div></div>
        <div><div style="font-size:10px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;">Eindsaldo kas</div><div style="font-size:14px;font-family:var(--mono);font-weight:600;margin-top:3px;">${heeftTelling?fmt(eind):'—'}</div></div>
        <div><div style="font-size:10px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;">Omzet incl BTW</div><div style="font-size:14px;font-family:var(--mono);font-weight:600;color:#16a34a;margin-top:3px;">${fmt(omzetIncl)}</div></div>
        <div><div style="font-size:10px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;">Omzet excl BTW</div><div style="font-size:14px;font-family:var(--mono);font-weight:600;margin-top:3px;">${fmt(omzetExcl)}</div></div>
        <div><div style="font-size:10px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;">BTW ${btwTarief}%</div><div style="font-size:14px;font-family:var(--mono);font-weight:600;margin-top:3px;">${fmt(btwBedrag)}</div></div>
      </div>

      ${telAfwijking?`<div style="font-size:12px;color:#dc2626;background:rgba(220,38,38,.08);border-radius:6px;padding:6px 10px;margin-bottom:12px;">
        ⚠ Kastelling wijkt af: eindsaldo − beginsaldo = ${fmt(eind-begin)}, maar de geboekte omzet incl BTW is ${fmt(omzetIncl)} (verschil ${fmt(telVerschil)}).
      </div>`:''}

      <details>
        <summary style="cursor:pointer;font-size:12px;color:var(--text-dim);list-style:none;display:flex;align-items:center;gap:6px;user-select:none;">
          <span>▸</span> Details tonen
        </summary>
        <div style="margin-top:10px;display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div>
            <div style="font-size:11px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px;">Ingevoerd door kassier</div>
            ${heeftTelling?`
              <div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;">
                <span>Bedrag in kas bij opening</span><span class="mono">${fmt(begin)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;">
                <span>Geteld bedrag bij sluiting</span><span class="mono">${fmt(eind)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;border-top:1px solid var(--border);margin-top:3px;">
                <span>Toename kas (eind − begin)</span><span class="mono">${fmt(eind-begin)}</span>
              </div>`
            :`<div style="font-size:12px;color:var(--text-dim);padding:3px 0;">Geen kastelling vastgelegd (oude invoer).</div>`}
            ${heeftKasDetails?`
              <div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;">
                <span>Contant</span><span class="mono">${fmt(k.totContant||0)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;">
                <span>Pin/Kaart</span><span class="mono">${fmt(k.totPin||0)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;">
                <span>Uitgaven</span><span class="mono amount-neg">-${fmt(k.totUitgaven||0)}</span>
              </div>`:''}
            ${categorieen.length?`<div style="font-size:11px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;margin:10px 0 6px;">Omzet per categorie</div>
            ${categorieen.map(c=>`
              <div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;">
                <span>${esc(c.naam)}${c.aantal>0?` (${c.aantal}x)`:''}</span>
                <span class="mono">${fmt((parseFloat(c.contant)||0)+(parseFloat(c.pin)||0))}</span>
              </div>`).join('')}`:''}
          </div>
          <div>
            <div style="font-size:11px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px;">Boeking bij goedkeuren</div>
            <div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;">
              <span>Kas (1000)</span><span class="mono">+${fmt((parseFloat(k.totContant||0)>0?parseFloat(k.totContant):omzetIncl)-parseFloat(k.totUitgaven||0))}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;">
              <span>Omzet excl BTW</span><span class="mono">+${fmt(omzetExcl)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;">
              <span>BTW te betalen ${btwTarief}%</span><span class="mono">+${fmt(btwBedrag)}</span>
            </div>
            ${uitgaven.length?`<div style="font-size:11px;color:var(--text-dim);font-family:var(--mono);text-transform:uppercase;letter-spacing:.07em;margin:10px 0 6px;">Uitgaven</div>
            ${uitgaven.map(u=>`
              <div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;">
                <span>${esc(u.oms||'')}</span>
                <span class="mono amount-neg">-${fmt(u.bedrag)}</span>
              </div>`).join('')}`:''}
            ${k.notities?`<div style="font-size:11px;color:var(--text-dim);margin-top:8px;">📝 ${esc(k.notities)}</div>`:''}
          </div>
        </div>
      </details>
    </div>`;
  }).join('');
}

// ── Kassalijst → grootboek ──
// Boeken en terugdraaien lopen bewust door dezelfde bedragen- en rekeningkeuze,
// zodat goedkeuren + terugdraaien op ELKE geraakte rekening netto op 0 uitkomt
// (CLAUDE.md punt 21.4). Tot juli 2026 trok het terugdraaien het EXCL-bedrag van
// de kas af terwijl er INCL was geboekt, en bleef de BTW-rekening onaangeroerd.
// Dat liet bij elke terugdraai het BTW-bedrag als spookgeld staan op zowel Kas
// als BTW te betalen — even groot aan beide kanten van de balans, dus
// checkBalansEvenwicht() zag het nooit. Splits deze functies nooit weer.
function _kassaBedragen(k){
  // totaalOmzet is excl BTW, totaalOmzetIncl is incl BTW. Oudere lijsten zonder
  // btwTarief-veld: behandel totaalOmzet als incl voor backwards compat.
  const incl     = parseFloat(k.totaalOmzetIncl || k.totaalOmzet || 0);
  const excl     = parseFloat(k.totaalOmzet || 0);
  const btw      = parseFloat(k.omzetBtw || (incl - excl) || 0);
  const contant  = parseFloat(k.totContant || 0);
  const uitgaven = parseFloat(k.totUitgaven || 0);
  // Kas ontvangt het fysieke geld: incl BTW, tenzij de lijst een contant-telling heeft.
  const kasBedrag = contant > 0 ? contant : incl;
  return {
    tarief: (t => isNaN(t) ? 21 : t)(parseInt(k.btwTarief ?? DB.profiel?.btwStandaard ?? '21')),
    incl, excl, btw, contant, uitgaven, kasBedrag,
    kasMutatie: kasBedrag - uitgaven,
    verschil: kasBedrag - excl - btw,
  };
}

// maakBtwAan alleen bij het boeken zelf — bij terugdraaien mag er nooit een
// nieuwe rekening ontstaan, dan zou je op een lege rekening terugboeken.
function _kassaRekeningen(btwBedrag, maakBtwAan){
  if(!DB.grootboek) DB.grootboek = [];
  const kasRek = DB.grootboek.find(g=>g.nummer==='1000')
    || DB.grootboek.find(g=>g.naam.toLowerCase().includes('kas'));
  const omzetRek = DB.grootboek.find(g=>g.type==='omzet'&&g.naam.toLowerCase().includes('kap'))
    || DB.grootboek.find(g=>g.type==='omzet');
  let btwRek = DB.grootboek.find(g=>g.nummer==='2300')
    || DB.grootboek.find(g=>g.nummer==='1810')
    || DB.grootboek.find(g=>g.nummer==='1510') // ook als 1510 hernoemd is: geen dubbele 1510 aanmaken
    || DB.grootboek.find(g=>g.naam.toLowerCase().includes('btw te betalen'));
  if(!btwRek && maakBtwAan && btwBedrag > 0){
    // Aanmaken als standaardrekening 1510 uit DEFAULT_GB (type 'passiva'): een eigen
    // type zoals 'schuld' telt niet mee in de balans en blokkeert de save (CLAUDE.md #24).
    const std = DEFAULT_GB.find(s=>s.nummer==='1510');
    btwRek = { ...std, id:'gb_auto_1510', saldo:0 };
    DB.grootboek.push(btwRek);
  }
  const verschilRek = DB.grootboek.find(g=>g.naam.toLowerCase().includes('kassaverschil'))
    || DB.grootboek.find(g=>g.nummer==='8900');
  // Uitgaven uit de kas (zonder bon/BTW-splitsing) → Overige kosten.
  const kostenRek = DB.grootboek.find(g=>g.nummer==='8300')
    || DB.grootboek.find(g=>g.type==='kosten');
  return { kasRek, omzetRek, btwRek, verschilRek, kostenRek };
}

// mult = 1 boekt de kassalijst, mult = -1 draait exact dezelfde mutaties terug.
function _boekKassalijst(k, mult){
  const b = _kassaBedragen(k);
  const r = _kassaRekeningen(b.btw, mult > 0);
  const muteer = (g, bedrag)=>{ if(g) g.saldo = saldoPlus(g.saldo, mult*bedrag); };
  muteer(r.kasRek,   b.kasMutatie);   // debet kas — fysiek geld, dus incl BTW, min uitgaven
  muteer(r.omzetRek, b.excl);         // credit omzet — alleen excl BTW
  if(b.btw > 0) muteer(r.btwRek, b.btw);
  // Tegenboeking van de uitgaven (debet kosten) — zonder deze regel ging alleen de
  // kas omlaag en blokkeerde de balanscontrole elke lijst met uitgaven.
  if(b.uitgaven > 0) muteer(r.kostenRek, b.uitgaven);
  // Kasverschil: overschot = credit, tekort = debet. Teken via het rekeningtype
  // (#17) — 8900 is een kostenrekening, daar verlaagt een credit het saldo.
  if(Math.abs(b.verschil) > 0.01 && r.verschilRek){
    muteer(r.verschilRek, _memSaldoEffect(r.verschilRek, b.verschil > 0 ? 'credit' : 'debet', Math.abs(b.verschil)));
  }
  return Object.assign({}, b, r);
}

async function keurKassaGoed(id){
  let k = alleKassalijsten().find(k=>k.id===id);
  if(!k) return;
  if(k.btwTarief===null){ toast('Stel eerst het standaard BTW-tarief van dit bedrijf in (Bedrijven → bewerken).','warning',7000); return; }
  const v = _kassaBedragen(k);
  const ok = await bevestig(
    `Kassalijst van ${k.datum} goedkeuren?\n\nDit wordt geboekt:\n• Kas: +${fmt(v.kasMutatie)}\n• Omzet excl BTW: +${fmt(v.excl)}\n• BTW ${v.tarief}% te betalen: +${fmt(v.btw)}`,
    'Kassalijst goedkeuren', 'Goedkeuren'
  );
  if(!ok) return;
  // Kan intussen (ander scherm, dubbele klik) al goedgekeurd zijn — dan niet nog eens boeken.
  k = await neemKassalijstOver(id);
  if(!k) return;
  if(k.status!=='ingediend'){ toast('Deze kassalijst is intussen al verwerkt.','info'); return; }
  // Brak een eerdere save halverwege af, dan staat de boeking er al en alleen de status nog niet.
  if((DB.memoriaal||[]).some(m=>m.kassaId===id)){
    k.status = 'goedgekeurd';
    k.goedgekeurdOp = new Date().toISOString();
    if(!save()) return;
    renderKassaoverzicht();
    toast('Deze kassalijst was al geboekt. Alleen de status is hersteld.','info');
    return;
  }

  const g = _boekKassalijst(k, 1);
  const btwTarief = g.tarief;
  const kasOmzetExcl = g.excl;
  const kasOmzetBtw = g.btw;
  const kasBoekbedrag = g.kasBedrag;
  const boekverschil = g.verschil;
  const kasRek = g.kasRek, omzetRek = g.omzetRek, btwRek = g.btwRek;

  // Memoriaalboeking — volledig in evenwicht (debet = credit)
  if(!DB.memoriaal) DB.memoriaal = [];
  DB.memoriaal.push({
    id: uid(),
    datum: k.datum,
    type: 'kassalijst',
    kassaId: k.id,
    oms: `Kassalijst ${k.datum} — goedgekeurd`,
    relatie: '',
    debet: kasBoekbedrag,
    aangemaakt: new Date().toISOString(),
    regels: [
      {dc:'debet',  gbId:kasRek?.id||'',    oms:'Kas ontvangst kassa',  bedrag:kasBoekbedrag},
      {dc:'credit', gbId:omzetRek?.id||'',  oms:'Omzet kassa excl BTW', bedrag:kasOmzetExcl},
      ...(kasOmzetBtw > 0 ? [{
        dc:'credit', gbId:btwRek?.id||'', oms:`BTW ${btwTarief}% kassa`, bedrag:kasOmzetBtw
      }] : []),
      // Uitgaven betaald uit de kas: Debet kosten / Credit kas
      ...(g.uitgaven > 0 ? [
        {dc:'debet',  gbId:g.kostenRek?.id||'', oms:'Uitgaven uit kas', bedrag:g.uitgaven},
        {dc:'credit', gbId:kasRek?.id||'',      oms:'Uitgaven uit kas', bedrag:g.uitgaven},
      ] : []),
      ...(Math.abs(boekverschil) > 0.01 ? [{
        dc: boekverschil > 0 ? 'credit' : 'debet',
        // Dezelfde rekening als waar _boekKassalijst het verschil op zette —
        // niet opnieuw zoeken, anders wijst de memoriaalregel naar een andere rekening.
        gbId: g.verschilRek?.id||'',
        oms: 'Kassaverschil',
        bedrag: Math.abs(boekverschil)
      }] : []),
    ],
  });

  k.status = 'goedgekeurd';
  k.goedgekeurdOp = new Date().toISOString();
  // Bij een balansfout draait save() alles terug (melding + hertekenen) — dan geen succesmelding.
  if(!save()) return;
  renderKassaoverzicht();
  toast(`Kassalijst ${k.datum} goedgekeurd — ${fmt(k.totaalOmzet)} geboekt.`, 'success');
}

async function wijsKassaAf(id){
  let k = alleKassalijsten().find(k=>k.id===id);
  if(!k) return;
  const ok = await bevestig(`Kassalijst van ${k.datum} afwijzen?`, 'Afwijzen', 'Afwijzen');
  if(!ok) return;
  k = await neemKassalijstOver(id);
  if(!k) return;
  if(k.status!=='ingediend'){ toast('Deze kassalijst is intussen al verwerkt.','info'); return; }
  k.status = 'afgewezen';
  k.afgewezenOp = new Date().toISOString();
  if(!save()) return;
  renderKassaoverzicht();
  toast(`Kassalijst ${k.datum} afgewezen.`, 'info');
}

async function verwijderKassalijst(id){
  let k = alleKassalijsten().find(k=>k.id===id);
  if(!k) return;
  const wasGoedgekeurd = k.status === 'goedgekeurd';
  const bevestigTekst = wasGoedgekeurd
    ? `Kassalijst van ${k.datum} verwijderen?\n\nLet op: de grootboekboeking wordt ook teruggedraaid.`
    : `Kassalijst van ${k.datum} definitief verwijderen?`;
  const ok = await bevestig(bevestigTekst, 'Kassalijst verwijderen', 'Ja, verwijder deze kassalijst');
  if(!ok) return;
  if(!checkOnline()) return;
  // Eerst het losse document van de klant weg, anders komt de lijst als "ingediend" terug.
  const bedrijf = huidigBedrijf;
  try{ await fbAanroep(fb=>fb.verwijderKassaIngediend(bedrijf, id)); }
  catch(e){
    console.error('[verwijderKassalijst]', e);
    toast('Verwijderen mislukt. Controleer je internet en probeer het opnieuw.','error');
    return;
  }
  if(bedrijf !== huidigBedrijf) return;
  const inDB = DB.kassalijsten.find(x=>x.id===id); // opnieuw zoeken: DB kan intussen vernieuwd zijn
  if((inDB?.status==='goedgekeurd') !== wasGoedgekeurd){ toast('Deze kassalijst is intussen gewijzigd. Kijk hem opnieuw na.','warning'); return; }
  k = inDB || k;
  // Als goedgekeurd: draai grootboek eerst terug — exacte spiegel van het boeken.
  if(wasGoedgekeurd){
    _boekKassalijst(k, -1);
    // Verwijder ook de memoriaalboeking. Op kassaId, zodat een tweede kassalijst
    // op dezelfde datum blijft staan; de tekst-match is de fallback voor oude
    // boekingen van vóór het kassaId-veld.
    if(DB.memoriaal){
      const idx = DB.memoriaal.findIndex(m=>m.kassaId===k.id);
      if(idx !== -1) DB.memoriaal.splice(idx, 1);
      else DB.memoriaal = DB.memoriaal.filter(m=>!(!m.kassaId&&m.oms&&m.oms.includes(k.datum)&&m.oms.includes('Kassalijst')));
    }
  }
  DB.kassalijsten = DB.kassalijsten.filter(x=>x.id!==id);
  if(!save()) return; // balans blokkeerde: alles is al teruggezet en hertekend
  renderKassaoverzicht();
  toast(`Kassalijst ${k.datum} verwijderd${wasGoedgekeurd?' — boeking teruggedraaid':''}.`, 'info');
}

async function trekKassaGBTerug(id){
  if(!DB.kassalijsten) DB.kassalijsten = [];
  if(!DB.grootboek) DB.grootboek = [];
  let k = DB.kassalijsten.find(k=>k.id===id);
  if(!k) return;
  if(k.status!=='goedgekeurd'){ toast('Deze kassalijst is niet (meer) geboekt.','info'); return; }
  const v = _kassaBedragen(k);
  const ok = await bevestig(
    `Boeking van kassalijst ${k.datum} terugdraaien?\n\nDit wordt teruggeboekt:\n• Kas: -${fmt(v.kasMutatie)}\n• Omzet excl BTW: -${fmt(v.excl)}\n• BTW ${v.tarief}% te betalen: -${fmt(v.btw)}`,
    'Terugdraaien', 'Terugdraaien'
  );
  if(!ok) return;
  // Tijdens de vraag kan DB vernieuwd zijn: werk op de huidige lijst, niet op een oud object.
  k = DB.kassalijsten.find(k=>k.id===id);
  if(k?.status!=='goedgekeurd'){ toast('Deze kassalijst is niet (meer) geboekt.','info'); return; }

  // Exacte spiegel van keurKassaGoed — inclusief de BTW-rekening.
  _boekKassalijst(k, -1);

  // Verwijder ook de memoriaalboeking die bij goedkeuren werd aangemaakt,
  // zodat grootboek en memoriaal in sync blijven na het terugdraaien.
  // Zelfde match als verwijderKassalijst, incl. de fallback voor oude boekingen
  // zonder kassaId — anders telt de P&L de teruggedraaide omzet nog mee.
  if(DB.memoriaal){
    const idx = DB.memoriaal.findIndex(m=>m.kassaId===k.id);
    if(idx !== -1) DB.memoriaal.splice(idx, 1);
    else DB.memoriaal = DB.memoriaal.filter(m=>!(!m.kassaId&&m.oms&&m.oms.includes(k.datum)&&m.oms.includes('Kassalijst')));
  }
  k.status = 'ingediend';
  if(!save()) return;
  renderKassaoverzicht();
  toast(`Boeking teruggedraaid — kassalijst staat weer open.`, 'info');
}


const _lijst=getBedrijven();
if(!_lijst.includes(huidigBedrijf)){ _lijst.push(huidigBedrijf); saveBedrijven(_lijst); }
// Opstarten vóór het inloggen: alleen de lokale cache. Geen load() (die start de
// cloud-listener, en zonder login weigert Firestore) en niets tekenen (de pagina-HTML
// is er nog niet). Vroeger gooide renderDashboard hier, waardoor de rest van dit
// script — sessieherstel, visibilitychange, bijlage-listeners — nooit draaide.
// kiesBedrijfNaLogin() roept na het inloggen load() aan; daar start de sync.
laadBijOpstarten();

// Herstel bestaande sessie bij opstarten via onAuthStateChanged.
// Alleen de EERSTE melding telt (de herstelde sessie, of null). Latere meldingen
// komen van inloggen() zelf, die de bedrijfskiezer al toont — anders liep die dubbel.
(function _herstelSessie(){
  function afhandelen(){
    if(behandelMailLink()) return; // link uit een mail gaat voor
    try{
      let eersteMelding = true;
      firebase.auth().onAuthStateChanged(function(user){
        if(!eersteMelding) return;
        eersteMelding = false;
        if(user && user.email && typeof naInloggen === 'function'){
          var overlay = document.getElementById('login-overlay');
          if(overlay && overlay.style.display !== 'none'){
            // Eén bedrijf (de meeste kassiers) → meteen openen, anders de kiezer
            naInloggen(user.email.toLowerCase(), {enkelDirectOpenen:true});
          }
        }
      });
    }catch(e){ console.warn('onAuthStateChanged niet beschikbaar:', e); }
  }
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', afhandelen);
  } else {
    afhandelen();
  }
})();

// Herlaad kassier-modules wanneer de PWA naar de voorgrond komt.
// iOS/Android houdt een PWA in het geheugen als je wisselt van app. De Firestore-
// listener herstart dan, maar vuurt niet opnieuw als er ondertussen niets veranderd is.
// Resultaat: kassier ziet verouderde modules totdat hij opnieuw inlogt.
// Oplossing: bij elke foreground-switch verse kassiers ophalen en modules hertoepassen.
document.addEventListener('visibilitychange', async function(){
  if(document.visibilityState !== 'visible') return;
  if(typeof _loginRol === 'undefined' || _loginRol !== 'kassier') return;
  if(!_actieveKassier || !huidigBedrijf) return;
  try{
    const json = await fbAanroep(fb=>fb.laadAlles(huidigBedrijf));
    const d = JSON.parse(json||'{}');
    if(Array.isArray(d.kassiers)){
      // Cloud vervangt de lijst volledig — zelfde beleid als verwerkCloudData.
      // Mergen zou een elders verwijderde gebruiker hier in leven houden.
      DB.kassiers = typeof _dedupKassiers === 'function' ? _dedupKassiers(d.kassiers) : d.kassiers;
      try{ localStorage.setItem('ledger_kassiers_cache', JSON.stringify(DB.kassiers)); }catch(e){}
    }
  }catch(e){ console.warn('[visibilitychange] kassiers laden mislukt:', e); }
  verrijkActieveKassier();
  if(typeof mobBouwNav === 'function') mobBouwNav();
});

// Bijlage input event listeners — wacht op DOM
document.addEventListener('DOMContentLoaded', function(){
  const bi = document.getElementById('f-bijlage-input');
  if(bi) bi.addEventListener('change', function(){ voegBijlagesToe(this); });
  const bmi = document.getElementById('bijlagen-modal-input');
  if(bmi) bmi.addEventListener('change', function(){ voegBijlagenToeViaModal(this); });
});

