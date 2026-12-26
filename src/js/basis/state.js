// ===== STATE =====
let DB = { verkoop:[], inkoop:[], transacties:[], grootboek:[], regels:[], imports:[], btwNotities:{}, profiel:{}, kassalijsten:[], kassiers:[], uren:[], editId:null, editType:null, koppelId:null, csvRaw:[], csvHeaders:[], fVK:'', fsVK:'', fIK:'', fsIK:'', fT:'', fsT:'', huidigeBankId:null };

// Standaard rekeningschema (zzp). Bestaande nummers zijn bewust ongewijzigd
// zodat lopende boekingen kloppen. 'Accumuleerde afschrijvingen' staat als
// type 'passiva' maar wordt door renderBalans (via de naam 'accum'/'afschr')
// aan de ACTIVA-kant als contra-activa (min) getoond — dat is de bedoeling.
const DEFAULT_GB = [
  // --- Liquide middelen ---
  {id:'gb1',nummer:'1000',naam:'Kas',type:'activa',saldo:0},
  {id:'gb2',nummer:'1100',naam:'Bank – hoofdrekening',type:'activa',subtype:'bank',iban:'',saldo:0},
  {id:'gb19',nummer:'1200',naam:'Spaarrekening',type:'activa',saldo:0},
  // --- Vorderingen & BTW ---
  {id:'gb3',nummer:'1300',naam:'Debiteuren',type:'activa',saldo:0},
  {id:'gb12',nummer:'1500',naam:'BTW te vorderen (inkoop)',type:'activa',saldo:0},
  {id:'gb13',nummer:'1510',naam:'BTW te betalen (verkoop)',type:'passiva',saldo:0},
  // --- Vlottende / vaste activa ---
  {id:'gb4',nummer:'2000',naam:'Inventaris',type:'vlottende_activa',saldo:0},
  {id:'gb15',nummer:'2900',naam:'Accumuleerde afschrijvingen',type:'passiva',saldo:0},
  // --- Passiva (schulden) ---
  {id:'gb6',nummer:'2100',naam:'Crediteuren',type:'passiva',saldo:0},
  {id:'gb20',nummer:'2200',naam:'Te betalen belastingen',type:'passiva',saldo:0},
  // --- Eigen vermogen & privé ---
  {id:'gb5',nummer:'3000',naam:'Eigen vermogen',type:'eigen_vermogen',saldo:0},
  {id:'gb17',nummer:'3100',naam:'Privé-stortingen eigenaar',type:'eigen_vermogen',saldo:0},
  {id:'gb16',nummer:'3200',naam:'Privé-opnames eigenaar',type:'eigen_vermogen',saldo:0},
  // --- Omzet ---
  {id:'gb7',nummer:'4000',naam:'Omzet diensten',type:'omzet',saldo:0},
  {id:'gb8',nummer:'4100',naam:'Omzet producten',type:'omzet',saldo:0},
  {id:'gb21',nummer:'4200',naam:'Omzet uren/dagtarief',type:'omzet',saldo:0},
  // --- Kosten ---
  {id:'gb22',nummer:'8000',naam:'Inkoopwaarde omzet',type:'kosten',saldo:0},
  {id:'gb9',nummer:'8100',naam:'Personeelskosten',type:'kosten',saldo:0},
  {id:'gb10',nummer:'8200',naam:'Huisvestingskosten',type:'kosten',saldo:0},
  {id:'gb11',nummer:'8300',naam:'Overige kosten',type:'kosten',saldo:0},
  {id:'gb14',nummer:'8400',naam:'Afschrijvingskosten',type:'kosten',saldo:0},
  {id:'gb24',nummer:'8500',naam:'Verkoop- en marketingkosten',type:'kosten',saldo:0},
  {id:'gb25',nummer:'8600',naam:'Kantoor- en administratiekosten',type:'kosten',saldo:0},
  {id:'gb26',nummer:'8700',naam:'Verzekeringen',type:'kosten',saldo:0},
  {id:'gb27',nummer:'8800',naam:'Autokosten',type:'kosten',saldo:0},
  {id:'gb18',nummer:'8900',naam:'Betalingsverschillen',type:'kosten',saldo:0},
];

// Vult ontbrekende standaardrekeningen aan bij een bestaand bedrijf: voegt
// alleen toe wat qua nummer nog niet bestaat, bestaande rekeningen en saldi
// blijven ongemoeid. Geeft het aantal toegevoegde rekeningen terug.
function vulStandaardRekeningenAan(){
  if(!Array.isArray(DB.grootboek)) DB.grootboek = [];
  const bestaand = new Set(DB.grootboek.map(g=>String(g.nummer)));
  let toegevoegd = 0;
  DEFAULT_GB.forEach(std=>{
    if(!bestaand.has(String(std.nummer))){
      DB.grootboek.push({...std, id:'gb_std_'+std.nummer});
      bestaand.add(String(std.nummer));
      toegevoegd++;
    }
  });
  return toegevoegd;
}

// Labels bij de type-waarden — gedeeld door renderGB en de typevalidatie in slaGBOp.
const GB_TYPE_LABELS = {
  vaste_activa:'Vaste activa', vlottende_activa:'Vlottende activa', activa:'Activa',
  passiva:'Passiva', eigen_vermogen:'Eigen vermogen', omzet:'Omzet', kosten:'Kosten'
};

// Herstelt het `type` van standaardrekeningen dat in de bedrijfsdata is afgeweken.
// Boekingen zoeken rekeningen op NUMMER (find(g=>g.nummer==='1300')), maar
// checkBalansEvenwicht() en renderBalans groeperen op TYPE. Staat 1300 Debiteuren
// dus op 'passiva', dan belandt een volkomen correcte factuurboeking aan de
// credit-kant en blokkeert de balanscontrole elke volgende opslag — een fout die
// als codebug oogt terwijl alleen de data stuk is (zie CLAUDE.md #24).
// Draait bij elke load, vóór de eerste save: idempotent, raakt alleen nummers uit
// DEFAULT_GB, laat saldi, namen en zelf toegevoegde rekeningen ongemoeid.
// Net als vulStandaardRekeningenAan() alleen in-memory — save() zou hier nog
// blokkeren op het (nog niet herstelde) balansverschil; de correctie persisteert
// vanzelf bij de eerstvolgende reguliere save van de gebruiker.
function herstelGBTypes(){
  if(!Array.isArray(DB.grootboek)) return 0;
  const hersteld = [];
  DB.grootboek.forEach(g=>{
    const std = DEFAULT_GB.find(s=>String(s.nummer)===String(g.nummer));
    if(std && g.type !== std.type){
      hersteld.push(`${g.nummer} ${g.naam}: ${g.type||'(leeg)'} → ${std.type}`);
      g.type = std.type;
    }
  });
  if(hersteld.length){
    console.warn('[Grootboek] verkeerd rekeningtype hersteld:\n'+hersteld.join('\n'));
    toast(`${hersteld.length} grootboekrekening(en) hadden een verkeerd type — automatisch hersteld. Controleer de balans.`,'warning',7000);
  }
  return hersteld.length;
}

// ===== TOAST =====
function toast(msg, type='success', duur=3000){
  const icons={success:'✓',error:'✕',info:'ℹ',warning:'⚠'};
  const container=document.getElementById('toast-container');
  // Kan ontbreken als er al vóór DOMContentLoaded getoast wordt (bijv. herstelGBTypes
  // tijdens een vroege load) — dan alleen loggen i.p.v. crashen op appendChild.
  if(!container){ console.log('[toast]', type, msg); return; }
  const el=document.createElement('div');
  el.className=`toast ${type}`;
  el.innerHTML=`<span class="toast-icon">${icons[type]||'✓'}</span><span class="toast-msg">${msg}</span><button class="toast-close" onclick="this.closest('.toast').remove()">✕</button>`;
  container.appendChild(el);
  setTimeout(()=>{ el.classList.add('out'); setTimeout(()=>el.remove(),300); },duur);
}

// ===== CONFIRM =====
let _confirmResolve=null;
function bevestig(msg, titel='Bevestigen', btnLabel='Verwijderen'){
  return new Promise(resolve=>{
    _confirmResolve=resolve;
    document.getElementById('confirm-title').textContent=titel;
    document.getElementById('confirm-msg').textContent=msg;
    document.getElementById('confirm-yes').textContent=btnLabel;
    document.getElementById('confirm-overlay').classList.add('open');
  });
}
// Automatisch herladen bij terugkeren naar de app (bijv. wisselen tussen apparaten)
let _visibilityTimer = null;
// Centrale sync functie — herlaadt alles vanuit Firebase
async function volledigeSyncVanuitFirebase(){
  if(!USE_CLOUD || !_loginRol) return;
  toonSyncStatus('laden');
  // Sync bedrijvenlijst en profielnamen parallel aan data reload
  await Promise.all([
    syncBedrijvenVanuitFirebase(),
    laadBedrijfNamenUitFirebase(),
    new Promise(resolve=>{ loadCloud(); setTimeout(resolve, 2000); }),
  ]);
  // Herrender bedrijflijst zodat nieuwe namen zichtbaar zijn
  if(typeof renderBedrijfList === 'function') renderBedrijfList();
}

document.addEventListener('visibilitychange', ()=>{
  if(document.visibilityState === 'visible'){
    // Scherm is weer actief — herlaad alles inclusief bedrijvenlijst en namen
    clearTimeout(_visibilityTimer);
    _visibilityTimer = setTimeout(()=>{
      volledigeSyncVanuitFirebase();
    }, 1000);
  } else {
    // Naar de achtergrond (tab wissel / app naar achtergrond): schrijf openstaande
    // wijzigingen meteen weg i.p.v. de 800ms-debounce af te wachten, zodat een net
    // gemaakte bewerking niet verdampt als de PWA bevroren of afgesloten wordt.
    if(typeof flushSave === 'function') flushSave();
  }
});
// Laatste redmiddel bij het sluiten van het tabblad: probeer de wachtende save nog
// te starten (best-effort — kan niet garanderen dat de upload de sluiting overleeft).
window.addEventListener('beforeunload', ()=>{
  if(_pendingSaveData){ clearTimeout(_saveTimer); _kickSave(); }
});

// Automatisch herladen na 5 minuten inactiviteit
let _inactiviteitTimer = null;
function resetInactiviteitTimer(){
  clearTimeout(_inactiviteitTimer);
  _inactiviteitTimer = setTimeout(()=>{
    if(USE_CLOUD && _loginRol && document.visibilityState === 'visible'){
      volledigeSyncVanuitFirebase();
    }
  }, 5 * 60 * 1000); // 5 minuten
}
['click','keydown','touchstart'].forEach(evt=>{
  document.addEventListener(evt, resetInactiviteitTimer, {passive:true});
});

document.addEventListener('DOMContentLoaded',()=>{
  document.getElementById('confirm-yes').onclick=()=>{
    document.getElementById('confirm-overlay').classList.remove('open');
    if(_confirmResolve) _confirmResolve(true);
  };
  document.getElementById('confirm-no').onclick=()=>{
    document.getElementById('confirm-overlay').classList.remove('open');
    if(_confirmResolve) _confirmResolve(false);
  };
});

// ===== KEYBOARD SHORTCUTS =====
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    document.querySelectorAll('.modal-overlay.open').forEach(m=>m.classList.remove('open'));
    document.getElementById('confirm-overlay')?.classList.remove('open');
  }
});

// ===== AUTO FACTUURNUMMER =====
function nextFactuurNummer(type){
  // SF = salesfactuur (maakSalesFactuur in kassier.js), eigen reeks naast UF.
  const prefix={verkoop:'VK', uren:'UF', sales:'SF'}[type] || 'IK';
  const arr=type==='inkoop'?DB.inkoop:DB.verkoop;
  if(!arr.length) return `${prefix}-${new Date().getFullYear()}-001`;
  const nummers=arr
    .filter(f=>f.nummer?.startsWith(prefix+'-'))
    .map(f=>{ const m=f.nummer?.match(/(\d+)$/); return m?parseInt(m[1]):0; });
  const max=Math.max(...nummers,0);
  return `${prefix}-${new Date().getFullYear()}-${String(max+1).padStart(3,'0')}`;
}
let huidigBedrijf='Persoonlijk';

function getBedrijven(){
  // In-memory lijst is leidend — gevuld door syncBedrijvenVanuitFirebase bij initLogin
  if(window._bedrijvenLijst?.length) return window._bedrijvenLijst;
  // Fallback: localStorage cache
  try{ return JSON.parse(localStorage.getItem('ledger_bedrijven')||'["Persoonlijk"]'); }
  catch(e){ return ['Persoonlijk']; }
}

function saveBedrijven(lijst){
  window._bedrijvenLijst = lijst;
  localStorage.setItem('ledger_bedrijven',JSON.stringify(lijst));
}

// Profielnamen — in-memory map, gevuld vanuit Firebase bij initLogin
// localStorage alleen als snelle cache tussen sessies
window._bedrijfNamen = {};

function getBedrijfProfielNamen(){
  return window._bedrijfNamen;
}
function saveBedrijfProfielNaam(identifier, weergavenaam){
  window._bedrijfNamen[identifier] = weergavenaam;
  // Sla ook lokaal op als cache voor volgende sessie
  try{
    const cached = JSON.parse(localStorage.getItem('ledger_bedrijf_namen')||'{}');
    cached[identifier] = weergavenaam;
    localStorage.setItem('ledger_bedrijf_namen', JSON.stringify(cached));
  }catch(e){}
}
// Laad cache uit localStorage in geheugen bij opstarten
function laadProfielNamenCache(){
  try{
    const cached = JSON.parse(localStorage.getItem('ledger_bedrijf_namen')||'{}');
    Object.assign(window._bedrijfNamen, cached);
  }catch(e){}
}
// Geeft weergavenaam terug — altijd uit in-memory map (gevuld vanuit Firebase)
function getBedrijfWeergavenaam(identifier){
  return window._bedrijfNamen[identifier] || identifier;
}

function isLocalStorageBeschikbaar(){
  try{ localStorage.setItem('_test','1'); localStorage.removeItem('_test'); return true; }
  catch(e){ return false; }
}

function storageKey(){
  return 'ledger_'+huidigBedrijf.replace(/\s+/g,'_').toLowerCase();
}

// ============================================================
const USE_CLOUD = true;

// Firebase wrapper — wacht tot FB beschikbaar is
function fbAanroep(fn){
  return new Promise((resolve,reject)=>{
    function probeer(tries=0){
      if(window.FB){ fn(window.FB).then(resolve).catch(reject); }
      else if(tries<50){ setTimeout(()=>probeer(tries+1),100); }
      else { reject('Firebase niet beschikbaar'); }
    }
    probeer();
  });
}

// ============================================================
// OFFLINE CHECK — kassier acties vereisen internetverbinding
// ============================================================
function checkOnline(){
  if(!navigator.onLine){
    toast('Geen internetverbinding. Verbind met wifi of mobiele data en probeer opnieuw.','error');
    return false;
  }
  return true;
}

// ============================================================
// OFFLINE-BLOKKADE: de hele app vereist internet (cloud-only)
// Zonder verbinding verschijnt een scherm over alles heen,
// dat automatisch verdwijnt zodra de verbinding terug is.
// ============================================================
function toonOfflineBlokkade(){
  let el = document.getElementById('offline-blokkade');
  if(!el){
    el = document.createElement('div');
    el.id = 'offline-blokkade';
    el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(20,28,38,.96);display:flex;align-items:center;justify-content:center;padding:24px;backdrop-filter:blur(4px);';
    el.innerHTML = '<div style="max-width:360px;text-align:center;color:#fff;font-family:var(--sans,sans-serif);">'
      + '<div style="font-size:48px;margin-bottom:16px;">&#128246;</div>'
      + '<div style="font-size:20px;font-weight:600;margin-bottom:10px;">Geen internetverbinding</div>'
      + '<div style="font-size:15px;line-height:1.5;opacity:.85;">Deze app werkt alleen met internet. Verbind met wifi of mobiele data; zodra je weer online bent, gaat het scherm vanzelf verder.</div>'
      + '</div>';
    document.body.appendChild(el);
  }
  el.style.display = 'flex';
}

function verbergOfflineBlokkade(){
  const el = document.getElementById('offline-blokkade');
  if(el) el.style.display = 'none';
}

function updateOfflineBlokkade(){
  if(navigator.onLine) verbergOfflineBlokkade();
  else toonOfflineBlokkade();
}

window.addEventListener('online', updateOfflineBlokkade);
window.addEventListener('offline', updateOfflineBlokkade);
// Bij het laden meteen controleren
if(typeof document !== 'undefined'){
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', updateOfflineBlokkade);
  } else {
    updateOfflineBlokkade();
  }
}


// ============================================================
// SYNC STATUS
// ============================================================
// Cloud-save state — één bron van waarheid voor wat er nog weg moet en wat er loopt:
//   _pendingSaveData = de nieuwste, nog niet verzonden momentopname {bedrijf, data}.
//   _saveInFlight    = Promise van de lopende schrijfactie naar Firebase (of null).
// Zolang één van beide gezet is, bestaat er een onbevestigde eigen wijziging en mag
// de Firestore-listener de lokale data NIET overschrijven — anders kan een oude
// cloud-stand over verse invoer heen vallen ("data verdwijnt / komt terug").
let _pendingSaveData = null;
let _saveInFlight = null;
function _heeftOnbevestigdeSave(){ return !!(_pendingSaveData || _saveInFlight); }
// Generatie van de save-wachtrij. _kickSave legt hem vast bij het versturen; is hij bij
// de afloop veranderd, dan raakt die afloop _saveInFlight/_pendingSaveData niet meer.
let _saveEpoch = 0;
// Alleen voor "Toch uitloggen" met offline wijzigingen (uitloggen, auth.js). Een write die
// al aan Firestore is overgedragen kun je niet annuleren, maar zijn afloop mag de wachtrij
// van de volgende sessie niet meer vullen (.catch zette hem anders terug) of diens lopende
// write overschrijven (.then zette _saveInFlight op null) — dat brak de seriële save (#15).
function _gooiOnbevestigdeSaveWeg(){
  _saveEpoch++;
  clearTimeout(_saveTimer);
  _pendingSaveData = null;
  _saveInFlight = null;
  _bonnenGeboekt = [];
}

// ============================================================
// CONTROLE OP VERLOREN KASSIER-BOEKINGEN (alleen eigenaar)
// ============================================================
// Oudere versies van de app lieten een kassier via één Firestore-transactie recht in
// de cloud boeken (nu: betaalmeldingen.js). Deze controle mag weg zodra de rules dat weigeren. Jouw eigen save() schrijft data/verkoop en data/main met .set() zonder
// merge vanuit het geheugen van DIT toestel. Boekt een kassier precies terwijl jij
// een save open hebt staan, dan negeert verwerkCloudData() die snapshot (de gate
// hieronder) en overschrijft jouw save de boeking alsnog — de melding is dan weg
// zonder dat iemand het merkt.
//
// Herstellen kan niet automatisch: op dat moment is de cloudversie al verdwenen.
// Wat wél kan is het zichtbaar maken. Het logboek data/kassierboekingen staat
// buiten de zes documenten die save() overschrijft en blijft dus staan. Wijkt de
// laatste logregel van een factuur af van wat de factuur zelf laat zien, dan is
// er iets verloren gegaan en zeggen we dat — met factuurnummer, zodat je het in
// één klik kunt rechtzetten.
let _kassierCheckBezig = false;
let _kassierCheckLaatst = 0;
async function controleerKassierBoekingen(){
  if(_loginRol !== 'eigenaar' || !USE_CLOUD || !huidigBedrijf) return;
  if(_kassierCheckBezig) return;
  // Hoogstens één keer per halve minuut; dit draait na elke geslaagde save.
  if(Date.now() - _kassierCheckLaatst < 30000) return;
  _kassierCheckBezig = true;
  try {
    const json = await fbAanroep(fb=>fb.laadKassierBoekingen(huidigBedrijf));
    const items = (JSON.parse(json||'{}').items) || [];
    _kassierCheckLaatst = Date.now();

    // Alleen de laatste regel per factuur telt: een boeking die daarna is
    // teruggedraaid hoort niet meer terug te zien te zijn.
    const laatste = new Map();
    items.forEach(e=>{ if(e && e.factuurId) laatste.set(e.factuurId, e); });

    // Factuur en logregel worden in dezelfde transactie geschreven, maar hun
    // tijdstempels hoeven niet tot op de milliseconde gelijk te zijn (oudere
    // boekingen zetten new Date() twee keer apart). Vergelijken op exacte
    // gelijkheid meldt zo'n boeking ten onrechte als verloren. De marge dekt
    // alleen die milliseconden-drift in al weggeschreven logregels; hou hem klein,
    // anders kan een ECHT verloren boeking binnen het venster wegvallen als dezelfde
    // factuur snel heen en terug geboekt wordt.
    const zelfdeBoeking = (a,b)=>{
      if(!a || !b) return false;
      if(a === b) return true;
      const ta = new Date(a).getTime(), tb = new Date(b).getTime();
      return isFinite(ta) && isFinite(tb) && Math.abs(ta-tb) < 5000;
    };

    const grens = Date.now() - 7*24*60*60*1000; // ouder dan een week: laat rusten
    const kwijt = [];
    laatste.forEach(e=>{
      if(new Date(e.op).getTime() < grens) return;
      const f = (DB.verkoop||[]).find(x=>x && x.id===e.factuurId);
      if(!f) return; // factuur verwijderd — dat was een bewuste actie
      // Door jou teruggedraaid? Dan klopt het dat de melding weg is.
      if(zelfdeBoeking(f.kassierBoekingTeruggedraaid, e.op)) return;
      const opFactuur = f.betaaldDoorKassier?.op || null;
      if(e.richting > 0 && !zelfdeBoeking(opFactuur, e.op)) kwijt.push(e);
      if(e.richting < 0 && opFactuur) kwijt.push(e);
    });

    if(kwijt.length){
      const namen = kwijt.slice(0,3).map(e=>e.factuurNr||e.factuurId).join(', ');
      toast(
        `Let op: ${kwijt.length} betaalmelding${kwijt.length===1?'':'en'} van een medewerker `
        + `staat niet meer op de factuur (${namen}${kwijt.length>3?'…':''}). `
        + `Controleer die factu${kwijt.length===1?'ur':'ren'} en zet hem zo nodig zelf op betaald.`,
        'warning', 12000);
      console.warn('[kassierboekingen] niet terug te vinden op de factuur:', kwijt);
    }
  } catch(e){
    // Geen logboek of geen verbinding: stil laten gaan, dit is een controle.
    console.debug('[controleerKassierBoekingen]', e);
  } finally {
    _kassierCheckBezig = false;
  }
}

function toonSyncStatus(status){
  let el = document.getElementById('sync-status');
  if(!el){
    el = document.createElement('div');
    el.id = 'sync-status';
    el.style.cssText = 'position:fixed;bottom:20px;right:20px;padding:8px 14px;border-radius:8px;font-size:12px;font-family:var(--mono);z-index:8000;transition:all .3s;pointer-events:none;display:flex;align-items:center;gap:8px;font-weight:500;box-shadow:0 2px 8px rgba(30,42,59,.12);';
    document.body.appendChild(el);
  }
  const stijlen = {
    opslaan:    'background:#fff;border:1px solid var(--border);color:var(--text-mid);',
    opgeslagen: 'background:#dcfce7;border:1px solid #86efac;color:#15803d;',
    laden:      'background:#dbeafe;border:1px solid #93c5fd;color:#1d4ed8;',
    fout:       'background:#fee2e2;border:1px solid #fca5a5;color:#dc2626;',
    lokaal:     'background:#f1f5f9;border:1px solid var(--border);color:var(--text-mid);',
  };
  const iconen = {
    opslaan:    '↑',
    opgeslagen: '✓',
    laden:      '↓',
    fout:       '✕',
    lokaal:     '◉',
  };
  const tekst = {
    opslaan:    'Opslaan...',
    opgeslagen: 'Opgeslagen in de cloud',
    laden:      'Data laden...',
    fout:       'Sync mislukt',
    lokaal:     'Lokaal opgeslagen',
  };
  el.style.cssText += stijlen[status]||stijlen.lokaal;
  el.style.opacity = '1';
  el.innerHTML = `<span>${iconen[status]||'◉'}</span><span>${tekst[status]||status}</span>`;

  // Ook topbar sync indicator updaten
  const topEl = document.getElementById('sync-status-top');
  if(topEl){
    topEl.textContent = tekst[status]||'';
    topEl.style.color = status==='opgeslagen'?'rgba(255,255,255,.9)':status==='fout'?'#fca5a5':'rgba(255,255,255,.6)';
  }

  // Verberg na 3 seconden bij succes, bij fout blijft hij staan
  clearTimeout(window._syncHideTimer);
  if(status==='opgeslagen'){
    window._syncHideTimer = setTimeout(()=>{
      el.style.opacity='0';
    }, 3000);
  } else if(status==='lokaal'){
    window._syncHideTimer = setTimeout(()=>{
      el.style.opacity='0';
    }, 2000);
  }
}


// ============================================================
// SAVE — lokaal + cloud
// ============================================================
// Rekent de balans door ZONDER melding of blokkade. Gedeeld door
// checkBalansEvenwicht() (die waarschuwt en tegenhoudt) en door simulaties die
// vooraf willen weten of een handeling de balans zou sluiten — zo'n simulatie
// mag natuurlijk geen alert oproepen.
function _balansVerschil(grootboek){
  const som = types => (grootboek||DB.grootboek||[])
    .filter(g=>types.includes(g.type))
    .reduce((a,g)=>a+parseFloat(g.saldo||0),0);
  const totActiva = som(['vaste_activa','vlottende_activa','activa']);
  const passivaPlusEV = som(['passiva']) + som(['eigen_vermogen']) + som(['omzet']) - som(['kosten']);
  // Op 6 decimalen afronden vóór elke vergelijking met de halve-cent-grens: een
  // restje van precies € 0,005 viel door float-ruis (miljardsten van een cent) de
  // ene keer net onder de grens ("klopt") en na een handeling net erboven, waarna
  // elke save() bleef blokkeren met "€ 0,01" (dec 2026, #34).
  return { totActiva, passivaPlusEV, verschil: Math.round(Math.abs(totActiva - passivaPlusEV)*1e6)/1e6 };
}

// Grens voor "oud afrondingsrestje": alleen centen-ruis die al in de laatst
// bewaarde stand zat. Alles daarboven (verkeerd rekeningtype, eenzijdige boeking)
// blijft gewoon blokkeren, ook als het er al stond.
const AFRONDINGSRESTJE_MAX = 0.05;

// True als `verschil` al in de laatst bewaarde stand zat (localStorage — ook cloud-
// snapshots komen daar terecht, zie verwerkCloudData) en deze handeling het niet
// groter maakt. Types eerst rechtzetten zoals herstelGBTypes() bij het laden doet,
// anders telt een oude verkeerde type-stand als "bestaand verschil".
// Op het GETEKENDE verschil, zodat een handeling die +4 cent omdraait naar −4 cent
// (een nieuwe fout die op het oude restje meelift) niet doorglipt.
function _isOudAfrondingsrestje(huidig){
  const verschil = Math.round(Math.abs(huidig.totActiva - huidig.passivaPlusEV)*1e6)/1e6;
  if(verschil > AFRONDINGSRESTJE_MAX) return false;
  try{
    const r = localStorage.getItem(storageKey());
    if(!r) return false;
    const gb = (JSON.parse(r).grootboek||[]).map(g=>{
      const std = DEFAULT_GB.find(s=>String(s.nummer)===String(g.nummer));
      return std ? {...g, type:std.type} : g;
    });
    const e = _balansVerschil(gb);
    const r6 = n => Math.round(n*1e6)/1e6;
    const eerderGetekend = r6(e.totActiva - e.passivaPlusEV);
    const nuGetekend = r6(huidig.totActiva - huidig.passivaPlusEV);
    // Elk bestaand restje telt, ook een halve cent of minder: zo'n restje dat door
    // ruis net over de grens gaat, is niet door deze handeling ontstaan.
    return e.verschil > 0 && e.verschil <= AFRONDINGSRESTJE_MAX
      && Math.sign(eerderGetekend) === Math.sign(nuGetekend)
      && verschil <= e.verschil + 0.0005;
  }catch(e){ return false; }
}

// Wat heeft de handeling die nu geblokkeerd wordt per rekening veranderd? Vergelijkt
// DB.grootboek met de laatst bewaarde stand (localStorage, dezelfde stand waar
// herstelNaLaatsteGoedeStand() naar terugzet). Alleen voor de balansmelding: zo ziet
// de gebruiker zonder console op welke rekening een bedrag aan de verkeerde kant
// belandde. Geeft {regels:[tekst], eerder:{verschil, getekend}|null}.
function _balansMutaties(){
  try{
    const r = localStorage.getItem(storageKey());
    if(!r) return { regels:[], eerder:null };
    const oud = JSON.parse(r).grootboek || [];
    const oudPerId = {};
    const sleutel = g => g.id || ('nr:'+g.nummer);
    oud.forEach(g=>{ oudPerId[sleutel(g)] = parseFloat(g.saldo)||0; });
    const mut = [];
    (DB.grootboek||[]).forEach(g=>{
      const delta = (parseFloat(g.saldo)||0) - (oudPerId[sleutel(g)]||0);
      delete oudPerId[sleutel(g)];
      if(Math.abs(delta) >= 0.005) mut.push({ g, delta });
    });
    // Rekeningen die in de bewaarde stand stonden maar nu weg zijn
    Object.keys(oudPerId).forEach(id=>{
      const delta = -oudPerId[id];
      if(Math.abs(delta) >= 0.005){
        const g = oud.find(x=>sleutel(x)===id) || {};
        mut.push({ g:{...g, naam:(g.naam||'')+' (verwijderd)'}, delta });
      }
    });
    mut.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
    const regels = mut.slice(0,12).map(m=>
      `${m.delta>0?'+':'−'} ${fmt(Math.abs(m.delta))}   ${m.g.nummer||''} ${m.g.naam||''} (${m.g.type||'geen type'})`);
    if(mut.length > 12) regels.push(`… en nog ${mut.length-12} rekening(en)`);
    const gb = oud.map(g=>{
      const std = DEFAULT_GB.find(s=>String(s.nummer)===String(g.nummer));
      return std ? {...g, type:std.type} : g;
    });
    const e = _balansVerschil(gb);
    return { regels, eerder:{ verschil:e.verschil, getekend:e.totActiva - e.passivaPlusEV } };
  }catch(e){ return { regels:[], eerder:null }; }
}

function checkBalansEvenwicht(){
  // Balans moet altijd kloppen: Activa = Passiva + Eigen Vermogen + (Omzet - Kosten)
  // Geen enkele afwijking is acceptabel — bij verschil wordt opslaan geblokkeerd
  if(DB.grootboek.length < 5) return true; // te weinig rekeningen voor zinvolle check
  const { totActiva, passivaPlusEV, verschil } = _balansVerschil();
  // Halve cent marge tegen afrondingsruis van kommagetallen — alleen een ÉCHTE
  // afwijking (≥ 1 cent) blokkeert, zodat er geen valse balansfouten ontstaan.
  if(verschil > 0.005 && _isOudAfrondingsrestje({totActiva, passivaPlusEV})){
    // Het verschil stond er al vóór deze handeling en deze handeling maakt het niet
    // groter. Dan niet blokkeren: anders kan door één oude cent niets meer opgeslagen
    // worden, ook niet iets dat het grootboek niet raakt (een opdrachtgever). Wel
    // één keer per sessie melden waar het opgeruimd kan worden.
    console.warn('Bestaand afrondingsverschil in de balans (niet door deze handeling):', verschil);
    if(!window._afrondingsrestjeGemeld){
      window._afrondingsrestjeGemeld = true;
      toast(`Opgeslagen. Let op: de balans had al een oud afrondingsverschil van ${fmt(verschil)}. Ruim dat op via Grootboek → kaart van Debiteuren of Bank → regel "Niet-toegewezen / correctie".`,'warning',12000);
    }
    return true;
  }
  if(verschil > 0.005){
    // De melding noemt niet alleen WAT er mis is maar ook waar je moet kijken.
    // Vuistregel uit #24: staat een bedrag aan de verkeerde kant van de balans, dan
    // telt het dubbel door — verschil ÷ 2 is dus het (netto) misgeplaatste bedrag.
    // Géén rekening bij naam noemen op basis van dat halve bedrag: in het
    // gedocumenteerde geval (1300 van € 90,75 en 1510 van € 15,75 verwisseld, verschil
    // € 150) is de helft € 75 en dat is het saldo van de omzetrekening, die juist
    // goed staat. Zo'n gok stuurt de gebruiker naar de verkeerde rekening.
    // Wat wél betrouwbaar is: standaardnummers worden bewaakt door herstelGBTypes()
    // en slaGBOp(), dus een verkeerd type kan alleen nog op een EIGEN nummer staan.
    const helft = verschil / 2;
    const eigenNummers = (DB.grootboek||[])
      .filter(g => !DEFAULT_GB.some(s => String(s.nummer) === String(g.nummer)))
      .map(g => `${g.nummer} ${g.naam} — nu type "${g.type}", saldo ${fmt(g.saldo||0)}`);

    // Per rekening wat deze handeling veranderde, en of het verschil er al stond.
    const mutaties = _balansMutaties();
    const eerderTekst = mutaties.eerder
      ? (mutaties.eerder.verschil > 0
          // 3 decimalen: een halve cent toont fmt() als € 0,01 of € 0,00 en dat misleidt
          ? `Verschil dat er vóór deze handeling al stond: € ${mutaties.eerder.verschil.toFixed(3).replace('.',',')}`
          : `Vóór deze handeling klopte de balans.`)
      : '';
    const mutatieTekst = mutaties.regels.length
      ? `DEZE HANDELING VERANDERDE\n${mutaties.regels.join('\n')}`
      : `Deze handeling veranderde geen enkel rekeningsaldo.`;

    const msg = `Niet opgeslagen — de balans klopt niet.

Activa:                    ${fmt(totActiva)}
Passiva + EV + resultaat:  ${fmt(passivaPlusEV)}
Verschil:                  ${fmt(verschil)}
${eerderTekst}

Je laatste handeling is teruggedraaid, er is niets kwijtgeraakt.

${mutatieTekst}

WAT JE KUNT DOEN
Meestal is niet de boeking fout, maar het type van een grootboekrekening: dan komt een correcte boeking aan de verkeerde kant van de balans terecht. Zo'n bedrag telt dubbel door, dus het gaat om ${fmt(helft)} — de helft van het verschil, of het verschil tussen twee bedragen die allebei verkeerd staan.

Standaardrekeningen worden automatisch goedgezet, dus kijk bij Grootboek naar rekeningen met een eigen nummer.${
  eigenNummers.length
    ? `\n\nDat zijn er ${eigenNummers.length}:\n• ${eigenNummers.join('\n• ')}`
    : `\n\nJe hebt geen eigen nummers, dus controleer de laatste handeling zelf — en open het Grootboek om te zien welke rekening eruit springt.`
}`;
    alert(msg);
    console.error('BALANS FOUT:', {totActiva, passivaPlusEV, verschil, helft, eigenNummers, mutaties});
    return false;
  }
  return true;
}

// Draait de laatste (balansverstorende) handeling volledig terug naar de laatst
// opgeslagen, kloppende stand uit localStorage. Zo kan een scheve balans nooit
// blijven staan of bewaard worden — de stap gaat gewoon niet door.
// Schermtoestand die per ongeluk mee in de localStorage-blob staat (save() schrijft
// JSON.stringify(DB) in zijn geheel). Bij terugzetten of opstarten NOOIT overnemen:
// herstelNaLaatsteGoedeStand() zette editId/editType terug naar de factuur die bij de
// laatste geslaagde save open stond, terwijl het factuurvenster open bleef. De volgende
// klik op Opslaan schreef een nieuwe verkoopfactuur dan over een oude inkoopfactuur
// heen (dec 2026, CLAUDE.md #35). huidigeBankId hoort er bewust niet bij: dat is een
// bewaarde keuze per toestel.
const UI_TOESTAND_VELDEN = ['editId','editType','koppelId','csvRaw','csvHeaders','fVK','fsVK','fIK','fsIK','fT','fsT'];
function _zonderUiToestand(p){
  const kopie = {...p};
  UI_TOESTAND_VELDEN.forEach(k=>delete kopie[k]);
  return kopie;
}

function herstelNaLaatsteGoedeStand(){
  const r = localStorage.getItem(storageKey());
  if(r){
    try{
      const p = _zonderUiToestand(JSON.parse(r));
      // Houd de live/globale kassiers vast (zelfde reden als in loadLokaal).
      const _liveKassiers = (DB.kassiers||[]).length ? DB.kassiers : null;
      DB = {...DB, ...p};
      if(_liveKassiers) DB.kassiers = _liveKassiers;
      // De snapshot uit localStorage kan van vóór de type-correctie zijn; zonder
      // dit zou een recovery de verkeerde rekeningtypes terugzetten en blijft de
      // balans scheef staan waar we hem juist herstellen (CLAUDE.md #24).
      if(typeof herstelGBTypes==='function') herstelGBTypes();
    }catch(e){ console.error('Herstel na balansfout mislukt:', e); }
  }
  // Herteken het huidige scherm zodat de herstelde, kloppende stand direct zichtbaar is.
  const actievePagina = document.querySelector('.page.active')?.id?.replace('page-','');
  if(actievePagina && typeof showPage==='function') showPage(actievePagina);
  else if(typeof renderDashboard==='function') renderDashboard();
}

function save(){
  // Balans moet kloppen. Zo niet: draai de laatste handeling volledig terug en sla
  // niets op — een scheve balans mag nooit blijven staan of bewaard worden.
  // Geeft true terug als er echt is opgeslagen, false als de handeling is
  // teruggedraaid. Aanroepers die "gelukt!" melden moeten dit controleren —
  // anders zie je een succesmelding terwijl er niets bewaard is.
  if(!checkBalansEvenwicht()){ herstelNaLaatsteGoedeStand(); return false; }
  localStorage.setItem(storageKey(), JSON.stringify(DB));
  if(USE_CLOUD) saveCloud();
  else toonSyncStatus('lokaal');
  return true;
}

let _saveTimer = null;

// Bouw de momentopname die naar de cloud gaat. imports MOET mee: slaAllesOp()
// overschrijft het hele document, dus zonder imports zou de afschriftgeschiedenis
// bij elke save gewist worden.
// uren staat er bewust NIET in: data/uren wordt alleen via de transactionele
// losse writes (voegUrenToe, updateUrenStatus, updateUrenItem, verwijderUrenItem)
// geschreven. Een vastgepinde DB.uren-kopie hier overschreef een ingave die een
// kassier indiende terwijl deze save nog onbevestigd was (CLAUDE.md #22).
function _bouwSaveData(){
  return JSON.stringify({
    verkoop:DB.verkoop, inkoop:DB.inkoop, transacties:DB.transacties,
    grootboek:DB.grootboek, regels:DB.regels, memoriaal:DB.memoriaal||[],
    vasteActiva:DB.vasteActiva||[], profiel:DB.profiel||{},
    kassalijsten:DB.kassalijsten||[], kassiers:DB.kassiers||[],
    imports:DB.imports||[],
    btwNotities:DB.btwNotities||{},
  });
}

function saveCloud(){
  // Pin bedrijf én data NU vast (niet pas bij het afvuren over 800ms). Zo schrijft
  // een vertraagde save altijd de juiste data naar het juiste bedrijf — ook als je
  // ondertussen van bedrijf wisselt.
  _pendingSaveData = { bedrijf: huidigBedrijf, data: _bouwSaveData() };
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(()=>{ _kickSave(); }, 800);
}

// Verstuurt de wachtende momentopname naar Firebase. Serieel: zolang er een
// schrijfactie loopt wordt er niet parallel geschreven; een nieuwere wachtende
// versie gaat er direct achteraan. Geeft de lopende Promise terug (of resolved).
function _kickSave(){
  if(_saveInFlight) return _saveInFlight;
  if(!_pendingSaveData) return Promise.resolve();
  // Zonder internet: laat de wachtende data staan (blijft ook in localStorage) en
  // probeer later opnieuw. Niets wordt weggegooid.
  if(!checkOnline()){ toonSyncStatus('fout'); return Promise.resolve(); }
  const { bedrijf, data } = _pendingSaveData;
  _pendingSaveData = null;
  const epoch = _saveEpoch; // zie _gooiOnbevestigdeSaveWeg
  toonSyncStatus('opslaan');
  _saveInFlight = fbAanroep(fb=>fb.slaAllesOp(bedrijf, data))
    .then(()=>{
      if(epoch !== _saveEpoch) return; // weggegooid bij uitloggen: wachtrij niet meer aanraken
      toonSyncStatus('opgeslagen');
      _saveInFlight = null;
      // Alleen als alles weggeschreven is: DB kan al verder zijn dan deze save.
      if(!_pendingSaveData){ meldBonnenVerwerkt(bedrijf); ruimBetaalmeldingenOp(bedrijf); ruimKassaIngediendOp(bedrijf); werkOverzichtBij(bedrijf); }
      // Kwam er tijdens het schrijven een nieuwere wijziging binnen? Direct wegschrijven.
      if(_pendingSaveData && navigator.onLine) _kickSave();
      // Deze save kan een kassier-boeking overschreven hebben die tijdens de
      // listener-gate binnenkwam. Pas als alles weggeschreven is controleren.
      else if(typeof controleerKassierBoekingen === 'function') controleerKassierBoekingen();
    })
    .catch(err=>{
      if(epoch !== _saveEpoch){ console.warn('Weggegooide save (uitgelogd) mislukt:', err); return; }
      _saveInFlight = null;
      // Schrijven mislukt: zet de data terug in de wachtrij zodat niets verloren gaat
      // (tenzij er intussen al een nieuwere versie klaarstaat). GEEN automatische retry
      // hier — dat zou bij een aanhoudende fout gaan rondtollen. De volgende save() of
      // flushSave() (bij wisselen) pikt de wachtende data weer op.
      if(!_pendingSaveData) _pendingSaveData = { bedrijf, data };
      toonSyncStatus('fout');
      toast('Opslaan mislukt — controleer je internetverbinding en probeer opnieuw.','error');
      console.error('Save fout:', err);
    });
  return _saveInFlight;
}

// Schrijf alles wat nog openstaat weg en WACHT tot het klaar is. Wordt aangeroepen
// vóór het wisselen van bedrijf en bij het naar de achtergrond gaan, zodat een net
// gemaakte bewerking gegarandeerd in de cloud staat voordat er iets herladen of
// gewisseld wordt. Zonder deze garantie kon een oude cloud-stand verse invoer
// overschrijven ("data verdwijnt / komt later terug").
// Begrensd (standaard 8 s): valt de verbinding weg terwijl een write onderweg is, dan lost
// die Firestore-promise pas op als het netwerk terug is, en bleven wisselen en uitloggen
// hangen. Na de grens geeft _heeftOnbevestigdeSave() nog true — de aanroeper beslist.
async function flushSave(maxMs = 8000){
  clearTimeout(_saveTimer);
  const deadline = Date.now() + maxMs;
  const wacht = p => Promise.race([
    Promise.resolve(p).catch(()=>{}),
    new Promise(r=>setTimeout(r, Math.max(0, deadline - Date.now())))
  ]);
  let pogingen = 0;
  while(_heeftOnbevestigdeSave() && navigator.onLine && pogingen++ < 3 && Date.now() < deadline){
    if(_saveInFlight) await wacht(_saveInFlight);
    if(_pendingSaveData) await wacht(_kickSave());
  }
}

// ============================================================
// LOAD — cloud eerst, localStorage als fallback
// ============================================================
function load(){
  // Laad profielnamen cache uit localStorage in geheugen voor snelle weergave
  laadProfielNamenCache();
  const el=document.getElementById('sidebar-bedrijf-naam');
  if(el) el.textContent=getBedrijfWeergavenaam(huidigBedrijf);
  if(USE_CLOUD) loadCloud();
  else loadLokaal();
}

// Bij het openen van de app, vóór het inloggen (kassier.js): alleen de lokale cache,
// zodat DB en de bedrijfsnamen gevuld zijn. Bewust geen loadCloud(): zonder login
// weigert Firestore, en de pagina-HTML (laadAllePaginas) is er nog niet om te tekenen.
// De sync start in kiesBedrijfNaLogin() via load().
function laadBijOpstarten(){
  laadProfielNamenCache();
  const el=document.getElementById('sidebar-bedrijf-naam');
  if(el) el.textContent=getBedrijfWeergavenaam(huidigBedrijf);
  loadLokaal(true);
}

function loadLokaal(bijOpstarten){
  // WAARSCHUWING: loadLokaal wordt alleen aangeroepen als USE_CLOUD=false of als Firebase faalt
  // Bij USE_CLOUD=true is Firebase altijd leidend — localStorage is alleen cache.
  // Uitzondering: laadBijOpstarten() vult vóór het inloggen bewust alleen de cache.
  if(USE_CLOUD && !bijOpstarten) console.warn('[Data] loadLokaal aangeroepen terwijl USE_CLOUD=true — Firebase had prioriteit moeten hebben');
  const r=localStorage.getItem(storageKey());
  if(r){ try{
    const p=_zonderUiToestand(JSON.parse(r)); // geen oude bewerk-toestand overnemen (#35)
    // Kassiers: houd de in-memory lijst als die al gevuld is — die komt van de
    // live Firestore-listener en is dus verser dan de localStorage-blob. Zo kan
    // een save() in het herlaad-venster geen stale (bijv. elders verwijderde)
    // gebruikers terugschrijven naar Firebase. Bij koude start is DB.kassiers
    // leeg en laadt de blob gewoon als offline-fallback.
    const _liveKassiers = (DB.kassiers||[]).length ? DB.kassiers : null;
    DB={...DB,...p};
    if(_liveKassiers) DB.kassiers = _liveKassiers;
  }catch(e){ console.error('localStorage data corrupt:',e); toast('Lokale data kon niet worden geladen — data mogelijk corrupt.','error'); } }
  else {
    // Geen cache voor dit bedrijf: alle per-bedrijf data leeg, anders bleef die van het
    // vorige bedrijf staan tot de eerste snapshot, en een save() in dat venster schreef
    // ze naar dit bedrijf. (Profiel en kassiers: kiesBedrijfNaLogin leegt het profiel bij een
    // ander bedrijf en zet beide vers uit de cloud; _wisselBedrijfKern leegt DB al volledig.)
    DB.verkoop=[]; DB.inkoop=[]; DB.transacties=[]; DB.regels=[]; DB.imports=[]; DB.btwNotities={};
    DB.memoriaal=[]; DB.vasteActiva=[]; DB.kassalijsten=[]; DB.uren=[];
    DB.grootboek=JSON.parse(JSON.stringify(DEFAULT_GB));
  }
  // Ontbrekende standaardrekeningen aanvullen (bestaande, incomplete lokale set).
  if(typeof vulStandaardRekeningenAan==='function') vulStandaardRekeningenAan();
  // …en een afgeweken rekeningtype terugzetten, anders staat het saldo aan de
  // verkeerde kant van de balans en blokkeert save() (CLAUDE.md #24).
  if(typeof herstelGBTypes==='function') herstelGBTypes();
  toonSyncStatus('lokaal');
}

let _stopCloudListeners = ()=>{};
function loadCloud(){
  toonSyncStatus('laden');
  loadLokaal();
  renderDashboard(); renderGB(); renderImports();

  function verwerkCloudData(jsonStr){
    try {
      const d = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
      // Zolang onze eigen wijziging nog niet bevestigd naar Firebase is geschreven,
      // NEGEREN we inkomende snapshots. Anders kan een oudere cloud-stand (van vóór
      // onze nog-lopende schrijfactie) verse invoer overschrijven — dat is precies
      // de "data verdwijnt / komt later terug"-bug. Zodra de save bevestigd is
      // (_pendingSaveData én _saveInFlight beide leeg) laten we de cloud weer leidend zijn.
      if(_heeftOnbevestigdeSave()){ toonSyncStatus('opslaan'); return; }

      // Firebase is de enige bron van waarheid. Geen merge: de cloud overschrijft
      // altijd de lokale data. Eigen invoer (kassalijsten, uren) wordt los van save()
      // direct naar Firebase geschreven, dus die zit hier al in de clouddata.
      if(d.verkoop      !== undefined) DB.verkoop      = d.verkoop      || [];
      if(d.inkoop       !== undefined) DB.inkoop       = d.inkoop       || [];
      if(d.transacties  !== undefined) DB.transacties  = d.transacties  || [];
      if(d.regels       !== undefined) DB.regels       = d.regels       || [];
      if(d.memoriaal    !== undefined) DB.memoriaal    = d.memoriaal    || [];
      if(d.vasteActiva  !== undefined) DB.vasteActiva  = d.vasteActiva  || [];
      if(d.kassalijsten !== undefined) DB.kassalijsten = d.kassalijsten || [];
      if(d.uren         !== undefined) DB.uren         = d.uren         || [];
      // imports MOET hier mee. Ontbrak dit, dan bleef DB.imports leeg op een tweede
      // apparaat → geen import-regels in beeld, dus ook geen "Verwijder import"-knop,
      // terwijl de transacties zelf wél binnenkwamen. Erger: _bouwSaveData() stuurt
      // imports altijd mee en slaAllesOp() overschrijft het hele document, dus de
      // eerstvolgende save() vanaf dat apparaat wiste de importgeschiedenis in de cloud.
      if(d.imports      !== undefined) DB.imports      = d.imports      || [];
      // btwNotities is een object (sleutel: btw_notities_<jaar>_<periode>), geen array.
      // Werd voorheen alleen in localStorage bewaard: notities waren apparaat-lokaal
      // en verdwenen bij een andere browser of gewiste cache, zonder melding.
      if(d.btwNotities  !== undefined) DB.btwNotities  = d.btwNotities  || {};
      // Kassiers: cloud vervangt de lokale lijst VOLLEDIG — geen merge.
      // Elke gebruikerswijziging schrijft de complete lijst naar alle bedrijven
      // (slaKassiersOpCloud), dus dit document bevat altijd de hele waarheid.
      // De oude merge (alleen toevoegen/bijwerken) hield een elders verwijderde
      // gebruiker lokaal in leven, waarna een save() vanaf dit apparaat hem
      // weer terugschreef naar Firebase — de "verwijderd account komt terug"-bug.
      if(d.kassiers !== undefined){
        DB.kassiers = d.kassiers || [];
        if(typeof _dedupKassiers === 'function') DB.kassiers = _dedupKassiers(DB.kassiers);
        try{ localStorage.setItem('ledger_kassiers_cache', JSON.stringify(DB.kassiers)); }catch(e){}
        // Update instellingen-UI als die open is
        if(typeof renderGebruikersBeheer === 'function') renderGebruikersBeheer();
      }
      if(d.grootboek    !== undefined) DB.grootboek    = d.grootboek    || [];
      // Vul ontbrekende standaardrekeningen aan zodat bestaande bedrijven het
      // volledige schema krijgen zonder handmatig toevoegen. Bestaande saldi
      // blijven ongemoeid. Alleen in-memory: NIET zelf save() aanroepen, want
      // save() blokkeert (met alert) bij een balansverschil — een bestaand
      // bedrijf mag daar niet op vastlopen. De rekeningen worden elke load
      // opnieuw aangevuld (idempotent) en persisteren vanzelf bij de eerstvolgende
      // reguliere, kloppende save() van de gebruiker.
      if(typeof vulStandaardRekeningenAan==='function') vulStandaardRekeningenAan();
      // Hetzelfde geldt voor een afgeweken `type` op een standaardnummer: dat zet
      // het saldo aan de verkeerde kant van de balans en blokkeert daarna elke
      // save(). Herstellen vóór de localStorage-cache hieronder, zodat de
      // gerepareerde stand ook offline meegaat (CLAUDE.md #24).
      if(typeof herstelGBTypes==='function') herstelGBTypes();

      // Profiel: cloud wint altijd (eigenaar beheert dit)
      if(d.profiel && Object.keys(d.profiel).length) DB.profiel=d.profiel;

      localStorage.setItem(storageKey(), JSON.stringify(DB));
      toonSyncStatus('opgeslagen');
      planOverzicht(huidigBedrijf, d.profiel);
      renderDashboard(); renderGB(); renderImports();
      // Uren-zichtbaarheid bijwerken nu de bedrijfsinstelling (profiel) geladen is
      if(_loginRol === 'kassier'){
        verrijkActieveKassier();
        if(typeof mobBouwNav === 'function') mobBouwNav();
        if(typeof renderMobDashboard === 'function') renderMobDashboard();
        // Herlaad actieve tab zodat opdrachtgever-dropdown en uren-lijst bijgewerkt worden
        // als de eigenaar profiel-data (bijv. opdrachtgevers) heeft aangepast.
        const actiefeMobTab = document.querySelector('.mob-page.active')?.id?.replace('mob-page-','');
        if(actiefeMobTab === 'uren' && typeof initMobUren === 'function') initMobUren();
        if(actiefeMobTab === 'kassa') verversMobKassa();
        if(actiefeMobTab === 'facturen' && typeof renderMobFacturen === 'function') renderMobFacturen();
      } else {
        const urenNav = document.getElementById('nav-item-urenoverzicht');
        if(urenNav) urenNav.style.display = isUrenAan() ? '' : 'none';
        updateSalesNav();
      }
      const actievePagina = document.querySelector('.page.active')?.id?.replace('page-','');
      if(actievePagina && actievePagina!=='dashboard') showPage(actievePagina);
    } catch(e){
      toonSyncStatus('fout');
      toast('Cloud laden mislukt — lokale data wordt gebruikt.','warning');
      console.error('Load fout:', e);
    }
  }

  _stopCloudListeners();
  if(!window.FB){ toonSyncStatus('fout'); return; }
  const stopMeldingen = luisterBetaalmeldingen(huidigBedrijf);
  const stopKassa = luisterKassaIngediend(huidigBedrijf);
  const stopAlles = window.FB.luisterAlles(
    huidigBedrijf,
    verwerkCloudData,
    err=>{ toonSyncStatus('fout'); toast('Cloud laden mislukt.','warning'); console.error('Load fout:', err); }
  );
  _stopCloudListeners = ()=>{ stopAlles(); stopMeldingen(); stopKassa(); };
  laadGebruikersInDB();
}
async function laadGebruikersInDB(){
  // fb.laadGebruikers() bestaat niet in firebase-config.js — deze functie is dode code.
  // Kassiers worden geladen via kiesBedrijfNaLogin() (verse bedrijfsdata) en
  // daarna live bijgehouden door verwerkCloudData() (cloud vervangt volledig).
}

// ============================================================
// BEDRIJVEN — cloud + lokaal
// ============================================================
// Gedeelde kern van een bedrijfswissel. ELK pad dat midden in een sessie huidigBedrijf
// wijzigt MOET door _verlaatHuidigBedrijf() — anders wordt de flushSave-garantie uit punt 15
// omzeild en kan een net gemaakte wijziging verloren gaan of in het verkeerde bedrijf
// belanden. Eigenaar: _wisselBedrijfKern(); kassier-app: kiesBedrijfNaLogin() (auth.js).
// Eerste helft van elke bedrijfswissel, ook die vanuit de kassier-app (kiesBedrijfNaLogin):
// opslaan afronden, listeners stoppen, DB leeg. Geeft {kassiers} terug, of null als er nog
// onopgeslagen wijzigingen zijn — dan NIET wisselen (DB en huidigBedrijf onaangeroerd).
async function _verlaatHuidigBedrijf(){
  // Schrijf eerst alle nog niet verzonden wijzigingen van het HUIDIGE bedrijf weg en
  // wacht daarop. Pas daarna legen we DB en wisselen we. Zonder dit kon een net
  // gemaakte bewerking (bijv. verwerkte bankregels) verloren gaan bij het wisselen.
  await flushSave();
  // Niet weggeschreven (offline, of de write hangt): NIET wisselen. Een save() in het nieuwe
  // bedrijf zou de wachtende data van dit bedrijf vervangen, en een mislukte write van dit
  // bedrijf kan dan niet meer terug in de wachtrij (.catch in _kickSave) — beide = verlies.
  if(_heeftOnbevestigdeSave()){
    toonSyncStatus('fout');
    toast('Er staan nog wijzigingen die niet in de cloud zijn opgeslagen. Wisselen kan zodra je weer online bent.','warning');
    return null;
  }
  _stopCloudListeners();
  _stopCloudListeners = ()=>{};
  _overzichtGeschreven = {};
  // Kassiers zijn globaal — de aanroeper zet ze terug, zodat loadLokaal() (per-bedrijf
  // cache) ze niet wist. verwerkCloudData() vervangt ze zodra de cloud-lijst binnen is.
  const kassiers = DB.kassiers ? [...DB.kassiers] : [];
  DB={ verkoop:[], inkoop:[], transacties:[], grootboek:[], regels:[], imports:[],
       btwNotities:{}, profiel:{}, memoriaal:[], vasteActiva:[], kassalijsten:[], kassiers:[], uren:[],
       editId:null, editType:null, koppelId:null,
       csvRaw:[], csvHeaders:[], fVK:'', fsVK:'', fIK:'', fsIK:'', fT:'', fsT:'', huidigeBankId:null };
  return { kassiers };
}

async function _wisselBedrijfKern(naam){
  const verlaten = await _verlaatHuidigBedrijf(); // altijd eerst (#15)
  if(!verlaten) return false;
  huidigBedrijf=naam;
  localStorage.setItem('ledger_actief_bedrijf', naam);
  // Alleen voor de sortering van de bedrijvenlijst — lokaal, buiten de cloud-save.
  // Staat hier ná de flushSave() hierboven; die volgorde mag nooit wijzigen (#15).
  _markeerBedrijfGeopend(naam);
  load(); // loadLokaal() kan DB.kassiers overschrijven met stale per-bedrijf data
  DB.kassiers = verlaten.kassiers; // herstel globale kassiers (verwerkCloudData vervangt ze zodra de cloud vuurt)
  const el=document.getElementById('sidebar-bedrijf-naam');
  if(el) el.textContent=getBedrijfWeergavenaam(naam);
}

async function wisselBedrijf(naam){
  // finally: gaat er iets mis in de kern, dan is huidigBedrijf mogelijk al gewisseld.
  // De modal moet dan alsnog dicht en we moeten naar het dashboard — anders blijft de
  // gebruiker in een openstaande modal boven de data van een ánder bedrijf hangen,
  // terwijl de fout in een unhandled rejection verdwijnt (aanroeper is een onclick).
  try{
    await _wisselBedrijfKern(naam);
  } finally {
    closeModal('modal-bedrijf');
    showPage('dashboard');
    renderGB(); renderRegels();
  }
}

async function voegBedrijfToe(){
  const naam=document.getElementById('nieuw-bedrijf-naam').value.trim();
  if(!naam){toast('Vul een bedrijfsnaam in.','error');return;}
  const lijst=getBedrijven();
  if(lijst.includes(naam)){toast('Dit bedrijf bestaat al.','warning');return;}

  // Identifier = naam (uniek, gebruikt als Firebase sleutel)
  lijst.push(naam);
  saveBedrijven(lijst);
  // Sla ook weergavenaam op in lokale map
  saveBedrijfProfielNaam(naam, naam);

  document.getElementById('nieuw-bedrijf-naam').value='';
  renderBedrijfList();

  // Cloud: maak bedrijf aan in Firebase — verwijder lokaal als dat mislukt
  try{
    await fbAanroep(fb=>fb.maakBedrijf(naam));
    // Schrijf de huidige gebruikerslijst ook naar het nieuwe bedrijf. Sinds de
    // cloud-lijst de lokale lijst volledig vervangt (geen merge) zou een leeg
    // kassiers-veld hier anders de lijst wissen zodra iemand dit bedrijf opent.
    if(typeof slaKassiersOpCloud === 'function' && (DB.kassiers||[]).length){
      try{ await slaKassiersOpCloud(); }catch(e){}
    }
    toast(`Bedrijf "${naam}" aangemaakt.`,'success');
  }catch(e){
    // Rollback: verwijder lokaal want Firebase aanmaken faalde
    const terugLijst = getBedrijven().filter(b=>b!==naam);
    saveBedrijven(terugLijst);
    renderBedrijfList();
    toast(`Bedrijf aanmaken mislukt — controleer je verbinding.`,'error');
  }
}

// ============================================================
// BIJLAGEN — Google Drive upload
// ============================================================
async function slaaBijlagenOp(factuurId){
  if(!USE_CLOUD){
    // Lokale modus: gebruik IndexedDB zoals voorheen
    return _slaaBijlagenIDB(factuurId);
  }
  // Cloud modus: zonder internet kan er niets geüpload worden
  if(!checkOnline()) return [];
  // Cloud modus: upload naar Google Drive
  const meta = [];
  for(let i=0; i<_bijlagenBuffer.length; i++){
    const b = _bijlagenBuffer[i];
    if(!b.isNew && b.driveId){ meta.push(b); continue; } // Al geupload
    try {
      const uploadResult = await fbAanroep(fb=>fb.uploadBijlage(huidigBedrijf, JSON.stringify({naam:b.naam,type:b.type,data:b.data,factuurId})))
        .then(r=>{ try{ const j=JSON.parse(r||'{}'); return j.ok?j.result:null; }catch(e){ return null; } })
        .catch(()=>null);
      if(uploadResult){
        meta.push({naam:b.naam, type:b.type, datum:b.datum, ...uploadResult});
      } else {
        toast(`Upload mislukt: ${b.naam}`,'error');
      }
    } catch(e){
      toast(`Upload fout: ${b.naam}`,'error');
    }
  }
  return meta;
}

// Lokale IndexedDB fallback voor bijlagen
async function _slaaBijlagenIDB(factuurId){
  const db = await openIDB();
  const alleKeys = await new Promise(res=>{
    const tx = db.transaction(IDB_STORE,'readonly');
    const req = tx.objectStore(IDB_STORE).getAllKeys();
    req.onsuccess = ()=>res(req.result);
  });
  const oudeKeys = alleKeys.filter(k=>k.startsWith(`factuur_${factuurId}_`));
  for(const k of oudeKeys) await idbVerwijder(k);
  for(let i=0; i<_bijlagenBuffer.length; i++){
    const b = _bijlagenBuffer[i];
    await idbSla(bijlageIdbId(factuurId, i), {naam:b.naam, type:b.type, datum:b.datum});
    await idbSla(bijlageIdbId(factuurId, i)+'_data', b.data);
  }
  return _bijlagenBuffer.map(b=>({naam:b.naam, type:b.type, datum:b.datum}));
}

async function verwijderBedrijf(naam){
  if(naam===huidigBedrijf){toast('Wissel eerst naar een ander bedrijf voor je dit verwijdert.','warning');return;}
  const ok=await bevestig(`Bedrijf "${naam}" en alle data permanent verwijderen?\n\nDit verwijdert ook alle data in Firebase.`,'Bedrijf verwijderen','Ja, verwijder dit bedrijf');
  if(!ok) return;
  if(!checkOnline()) return;
  // Een save die nog onderweg is (bv. van dit bedrijf, van vóór de wissel) zou het na het
  // verwijderen opnieuw aanmaken — eerst alles wegschrijven.
  await flushSave();
  if(_heeftOnbevestigdeSave()){
    toast('Er staan nog wijzigingen die niet zijn opgeslagen. Probeer het zo opnieuw.','warning');
    return;
  }
  // Ook een overzicht dat nog in de rij staat zou na het verwijderen terugkomen. Begrensd: zonder netwerk blijft het hangen.
  await Promise.race([_overzichtKeten, new Promise(r=>setTimeout(r, 8000))]);
  // Eerst de cloud; pas als die helemaal gelukt is lokaal weghalen. Mislukt er iets, dan
  // blijft het bedrijf in de lijst zodat verwijderen opnieuw geprobeerd kan worden.
  let res;
  try{
    res = JSON.parse(await fbAanroep(fb=>fb.verwijderBedrijfCloud(naam)) || '{}');
  }catch(e){
    console.error('Firebase verwijder fout:', e);
    toast(`Bedrijf "${naam}" niet verwijderd — de cloud gaf een fout. Probeer het opnieuw.`,'error');
    return;
  }
  if(!res.ok){
    const mislukt = res.mislukt||[];
    const tekst = mislukt.slice(0,5).join(', ') + (mislukt.length>5 ? ` en nog ${mislukt.length-5}` : '');
    toast(`Bedrijf "${naam}" niet volledig verwijderd. Mislukt: ${tekst}. Probeer het opnieuw.`,'error');
    return;
  }
  localStorage.removeItem('ledger_'+naam.replace(/\s+/g,'_').toLowerCase());
  saveBedrijven(getBedrijven().filter(b=>b!==naam));
  // Ook uit de bedrijvenlijst per gebruiker (gebruikersbeheer). Pas ná saveBedrijven:
  // slaKassiersOpCloud schrijft naar alle bedrijven in de lijst en zou het verwijderde
  // bedrijf anders opnieuw aanmaken.
  const metBedrijf = (DB.kassiers||[]).filter(k=>Array.isArray(k.bedrijven) && k.bedrijven.includes(naam));
  if(metBedrijf.length){
    metBedrijf.forEach(k=>{ k.bedrijven = k.bedrijven.filter(b=>b!==naam); });
    await slaKassiersOpCloud();
  }
  toast(`Bedrijf "${naam}" volledig verwijderd.`,'info');
  renderBedrijfList();
}

function switchBedrijfTab(tab){
  // Het opdrachtgever-register heeft sinds okt 2026 een eigen modal
  // (⚙ Opdrachtgevers); hier zijn alleen deze twee tabs over.
  ['lijst','profiel'].forEach(t=>{
    const tabEl = document.getElementById('bedrijf-tab-'+t);
    const wrapEl = document.getElementById('bedrijf-wrap-'+t);
    if(tabEl) tabEl.classList.toggle('active',t===tab);
    if(wrapEl) wrapEl.style.display=t===tab?'':'none';
  });
  if(tab==='profiel') laadBedrijfProfiel();
}

function laadBedrijfProfiel(){
  const p=DB.profiel||{};
  document.getElementById('bp-naam').value=p.naam||huidigBedrijf;
  document.getElementById('bp-kvk').value=p.kvk||'';
  document.getElementById('bp-btw').value=p.btw||'';
  document.getElementById('bp-iban').value=p.iban||'';
  document.getElementById('bp-tel').value=p.tel||'';
  document.getElementById('bp-email').value=p.email||'';
  document.getElementById('bp-straat').value=p.straat||'';
  document.getElementById('bp-postcode').value=p.postcode||'';
  document.getElementById('bp-stad').value=p.stad||'';
  document.getElementById('bp-website').value=p.website||'';
  document.getElementById('bp-rechtsvorm').value=p.rechtsvorm||'';
  document.getElementById('bp-boekjaar').value=p.boekjaar||'1';
  document.getElementById('bp-btw-standaard').value=p.btwStandaard||'21';
  document.getElementById('bp-btw-stelsel').value=p.btwStelsel||'factuurstelsel';
  document.getElementById('bp-uren-aan').checked = !!p.urenAan;
  document.getElementById('bp-uren-zonder-btw').checked = !!p.urenZonderBtw;
  document.getElementById('bp-notities').value=p.notities||'';
}

function slaBedrijfProfielOp(){
  const _oudProfiel = DB.profiel || {};
  DB.profiel={
    naam:document.getElementById('bp-naam').value.trim(),
    kvk:document.getElementById('bp-kvk').value.trim(),
    btw:document.getElementById('bp-btw').value.trim(),
    iban:document.getElementById('bp-iban').value.trim(),
    tel:document.getElementById('bp-tel').value.trim(),
    email:document.getElementById('bp-email').value.trim(),
    straat:document.getElementById('bp-straat').value.trim(),
    postcode:document.getElementById('bp-postcode').value.trim(),
    stad:document.getElementById('bp-stad').value.trim(),
    website:document.getElementById('bp-website').value.trim(),
    rechtsvorm:document.getElementById('bp-rechtsvorm').value,
    boekjaar:document.getElementById('bp-boekjaar').value,
    btwStandaard:document.getElementById('bp-btw-standaard').value,
    btwStelsel:document.getElementById('bp-btw-stelsel').value,
    urenAan:document.getElementById('bp-uren-aan').checked,
    urenZonderBtw:document.getElementById('bp-uren-zonder-btw').checked,
    notities:document.getElementById('bp-notities').value.trim(),
    opdrachtgevers: DB.profiel?.opdrachtgevers || [],
  };
  // Alleen meenemen als de lijst al bestaat: zolang hij er niet is, bouwt
  // getRelaties() hem op uit de facturen (facturen.js).
  if(Array.isArray(_oudProfiel.relaties)) DB.profiel.relaties = _oudProfiel.relaties;
  if(!save()) return;
  // Sla weergavenaam op in profielnamen map zodat bedrijflijst het toont
  if(DB.profiel.naam){
    saveBedrijfProfielNaam(huidigBedrijf, DB.profiel.naam);
    const el=document.getElementById('sidebar-bedrijf-naam');
    if(el) el.textContent=DB.profiel.naam;
  }
  renderBedrijfList();
  closeModal('modal-bedrijf');toast('Profiel opgeslagen.');
}

// ===== BEDRIJVENLIJST =====
// "Laatst geopend" is bewust PUUR LOKAAL (localStorage): het is apparaat-eigen
// en mag nooit de cloud-save raken, dus geen veld in DB/profiel en daarmee ook
// geen uitbreiding van de lees-/schrijfset uit #22.
const _BEDRIJF_LAATST_KEY = 'ledger_bedrijf_laatst';

function _bedrijfLaatstMap(){
  try{ return JSON.parse(localStorage.getItem(_BEDRIJF_LAATST_KEY)||'{}') || {}; }
  catch(e){ return {}; }
}
function _markeerBedrijfGeopend(naam){
  try{
    const m = _bedrijfLaatstMap();
    m[naam] = new Date().toISOString();
    localStorage.setItem(_BEDRIJF_LAATST_KEY, JSON.stringify(m));
  }catch(e){ /* private mode / vol: niet erg, het is alleen sortering */ }
}

// "gisteren", "3 dagen geleden" — alleen voor weergave, nooit voor berekeningen.
function _bedrijfLaatstTekst(iso){
  if(!iso) return 'Nog niet geopend op dit apparaat';
  const dagen = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if(!isFinite(dagen) || dagen < 0) return 'Laatst geopend: onbekend';
  if(dagen === 0)  return 'Vandaag geopend';
  if(dagen === 1)  return 'Gisteren geopend';
  if(dagen < 7)    return `Laatst geopend: ${dagen} dagen geleden`;
  if(dagen < 14)   return 'Laatst geopend: vorige week';
  if(dagen < 31)   return `Laatst geopend: ${Math.floor(dagen/7)} weken geleden`;
  if(dagen < 365)  return `Laatst geopend: ${Math.max(1,Math.round(dagen/30))} maanden geleden`;
  return 'Laatst geopend: meer dan een jaar geleden';
}

// Max twee letters uit de weergavenaam, voor de avatar op de kaart.
function _bedrijfInitialen(naam){
  const woorden = String(naam||'?').trim().split(/\s+/).filter(Boolean);
  if(!woorden.length) return '?';
  if(woorden.length === 1) return woorden[0].slice(0,2).toUpperCase();
  return (woorden[0][0] + woorden[1][0]).toUpperCase();
}

let _bedrijfZoek = '';
function filterBedrijfList(term){
  _bedrijfZoek = String(term||'');
  renderBedrijfList(true);
}

// behoudZoek=true laat het zoekveld staan (anders springt de focus weg tijdens typen)
function renderBedrijfList(behoudZoek){
  const lijst=getBedrijven();
  const el=document.getElementById('bedrijf-list');
  if(!el) return;
  if(!behoudZoek) _bedrijfZoek = '';

  const laatst = _bedrijfLaatstMap();
  const zoek = _bedrijfZoek.trim().toLowerCase();

  // Actief bovenaan, daarna het meest recent geopend, dan alfabetisch.
  const gesorteerd = [...lijst].sort((a,b)=>{
    if(a===huidigBedrijf) return -1;
    if(b===huidigBedrijf) return 1;
    const la = laatst[a] || '', lb = laatst[b] || '';
    if(la !== lb) return lb.localeCompare(la);
    return getBedrijfWeergavenaam(a).localeCompare(getBedrijfWeergavenaam(b),'nl');
  });

  const zichtbaar = zoek
    ? gesorteerd.filter(b => (getBedrijfWeergavenaam(b)+' '+b).toLowerCase().includes(zoek))
    : gesorteerd;

  // Zoekveld pas vanaf 6 bedrijven — daaronder is het ruis.
  const toonZoek = lijst.length >= 6;
  const kop = `
    <div class="list-kop">
      <span class="list-telling">${lijst.length} ${lijst.length===1?'bedrijf':'bedrijven'}</span>
      ${toonZoek?`<input type="text" class="list-zoek" id="bedrijf-zoek" placeholder="Zoeken…"
         value="${esc(_bedrijfZoek)}" oninput="filterBedrijfList(this.value)">`:''}
    </div>`;

  const kaarten = zichtbaar.map(b=>{
    const weergave = getBedrijfWeergavenaam(b);
    const isActief = b===huidigBedrijf;
    // Twee lagen escaping, in deze volgorde: eerst backslash en apostrof voor de
    // JS-string, daarna esc() voor het HTML-attribuut. Zonder die tweede laag
    // sluit een dubbele aanhalingsteken in de bedrijfsnaam het onclick-attribuut
    // af en werkt de handler niet meer. De browser decodeert de entiteiten vóór
    // het uitvoeren, dus de backslash uit stap 1 blijft staan.
    const veilig   = esc(b.replace(/\\/g,'\\\\').replace(/'/g,"\\'"));
    const magWeg   = lijst.length>1 && !isActief;
    return `
    <div class="entity-card${isActief?' is-actief':''}"
         ${isActief?'':`onclick="wisselBedrijf('${veilig}')" title="Open ${esc(weergave)}"`}>
      <div class="entity-avatar">${esc(_bedrijfInitialen(weergave))}</div>
      <div class="entity-body">
        <div class="entity-naam">${esc(weergave)}${isActief?'<span class="badge badge-blue">Actief</span>':''}</div>
        ${weergave!==b?`<div class="entity-sub">${esc(b)}</div>`:''}
        <div class="entity-meta">${isActief?'Je werkt nu in deze administratie':esc(_bedrijfLaatstTekst(laatst[b]))}</div>
      </div>
      <div class="entity-acties">
        ${magWeg?`<button class="entity-del" title="Bedrijf verwijderen"
           onclick="event.stopPropagation();verwijderBedrijf('${veilig}')">🗑</button>`:''}
        ${isActief?'':'<span class="entity-chevron">›</span>'}
      </div>
    </div>`;
  }).join('');

  const leeg = zoek && !zichtbaar.length
    ? `<div class="entity-leeg">Geen bedrijf gevonden voor "${esc(_bedrijfZoek)}".</div>` : '';

  // Scrollen pas vanaf zes kaarten, zodat "nieuw bedrijf" altijd in beeld blijft.
  const scrollKlasse = zichtbaar.length > 5 ? ' entity-scroll' : '';
  el.innerHTML = kop + `<div class="entity-list${scrollKlasse}">${kaarten}${leeg}</div>`;
}

function openBedrijfModal(){
  renderBedrijfList();
  switchBedrijfTab('lijst');
  openModal('modal-bedrijf');
}

// ===== OPDRACHTGEVER-REGISTER (⚙ Opdrachtgevers-modal) =====
let _cpOpdrachtgevers = [];

function openOpdrachtgeversModal(){
  _cpOpdrachtgevers = JSON.parse(JSON.stringify(DB.profiel?.opdrachtgevers || [])).map(o=>{
    if(!Array.isArray(o.tarieven)){
      const t = parseFloat(o.tarief);
      o.tarieven = t > 0 ? [{naam:'Standaard', bedrag:t}] : [{naam:'', bedrag:null}];
    }
    return o;
  });
  _tekenOpdrachtgeversModal();
  openModal('modal-opdrachtgevers');
}

function _tekenOpdrachtgeversModal(){
  const el = document.getElementById('opm-lijst');
  if(!el) return;
  if(!_cpOpdrachtgevers.length){
    el.innerHTML = '<div style="font-size:12px;color:var(--text-dim);padding:8px 0;">Nog geen opdrachtgevers toegevoegd.</div>';
    return;
  }
  el.innerHTML = _cpOpdrachtgevers.map((o,i)=>`
    <div style="background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:12px;">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">
        <input type="text" value="${esc(o.naam||'')}" placeholder="Naam opdrachtgever"
          oninput="_cpOpdrachtgevers[${i}].naam=this.value"
          style="flex:1;font-size:13px;font-weight:600;padding:7px 9px;">
        <button type="button" onclick="verwijderOpdrachtgeverModal(${i})" title="Verwijderen"
          style="background:none;border:none;color:var(--danger);cursor:pointer;font-size:16px;">🗑</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        <input type="text" value="${esc(o.straat||'')}" placeholder="Straatnaam + huisnummer"
          oninput="_cpOpdrachtgevers[${i}].straat=this.value"
          style="font-size:12px;padding:6px 8px;">
        <div style="display:flex;gap:6px;">
          <input type="text" value="${esc(o.postcode||'')}" placeholder="Postcode"
            oninput="_cpOpdrachtgevers[${i}].postcode=this.value"
            style="width:110px;font-size:12px;padding:6px 8px;">
          <input type="text" value="${esc(o.stad||'')}" placeholder="Stad / Gemeente"
            oninput="_cpOpdrachtgevers[${i}].stad=this.value"
            style="flex:1;font-size:12px;padding:6px 8px;">
        </div>
        <div style="display:flex;gap:6px;">
          <input type="text" value="${esc(o.btwNummer||'')}" placeholder="BTW-nummer (optioneel)"
            oninput="_cpOpdrachtgevers[${i}].btwNummer=this.value"
            style="flex:1;font-size:12px;padding:6px 8px;">
          <input type="email" value="${esc(o.email||'')}" placeholder="E-mailadres"
            oninput="_cpOpdrachtgevers[${i}].email=this.value"
            style="flex:1;font-size:12px;padding:6px 8px;">
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <span style="font-size:11px;color:var(--text-dim);">Factureren per</span>
          <select onchange="_cpOpdrachtgevers[${i}].eenheid=this.value;_tekenOpdrachtgeversModal()"
            style="font-size:12px;padding:5px 7px;">
            <option value="uur" ${o.eenheid!=='dag'?'selected':''}>uur</option>
            <option value="dag" ${o.eenheid==='dag'?'selected':''}>dag</option>
          </select>
        </div>
        <label style="display:flex;gap:6px;align-items:center;font-size:11px;color:var(--text-dim);cursor:pointer;">
          <input type="checkbox" ${o.flexibelTarief?'checked':''}
            onchange="_cpOpdrachtgevers[${i}].flexibelTarief=this.checked">
          Flexibel tarief — kassier mag zelf het tarief invullen
        </label>
        <label style="display:flex;gap:6px;align-items:center;font-size:11px;color:var(--text-dim);cursor:pointer;">
          <input type="checkbox" ${o.regelPerDienst?'checked':''}
            onchange="_cpOpdrachtgevers[${i}].regelPerDienst=this.checked">
          Aparte factuurregel per dienst — notitie van de kassier komt op de factuur
        </label>
        <div style="margin-top:6px;">
          <div style="font-size:11px;color:var(--text-dim);margin-bottom:4px;">Tarieven</div>
          ${(o.tarieven||[]).map((t,ti)=>`
            <div style="display:flex;gap:6px;align-items:center;margin-bottom:4px;">
              <input type="text" value="${esc(t.naam||'')}" placeholder="Omschrijving (bijv. Dag)"
                oninput="_cpOpdrachtgevers[${i}].tarieven[${ti}].naam=this.value"
                style="flex:1;font-size:12px;padding:5px 7px;">
              <input type="text" inputmode="decimal" value="${t.bedrag!=null?String(t.bedrag).replace('.',','):''}" placeholder="${eenheidInfo(o.eenheid).perInput}"
                oninput="_cpOpdrachtgevers[${i}].tarieven[${ti}].bedrag=parseDecimaalInvoer(this.value)||null"
                style="width:80px;font-size:12px;padding:5px 7px;">
              <button type="button" onclick="_opmVerwijderTarief(${i},${ti})"
                style="background:none;border:none;color:var(--danger);cursor:pointer;font-size:14px;padding:0 4px;">✕</button>
            </div>`).join('')}
          <button type="button" onclick="_opmVoegTariefToe(${i})"
            style="font-size:11px;color:var(--accent);background:none;border:none;cursor:pointer;padding:2px 0;">+ Tarief toevoegen</button>
        </div>
      </div>
    </div>`).join('');
}

function _opmVoegTariefToe(i){
  if(!Array.isArray(_cpOpdrachtgevers[i].tarieven)) _cpOpdrachtgevers[i].tarieven=[];
  _cpOpdrachtgevers[i].tarieven.push({naam:'',bedrag:null});
  _tekenOpdrachtgeversModal();
}
function _opmVerwijderTarief(i,ti){
  _cpOpdrachtgevers[i].tarieven.splice(ti,1);
  _tekenOpdrachtgeversModal();
}

function voegOpdrachtgeverModalToe(){
  _cpOpdrachtgevers.push({ naam:'', straat:'', postcode:'', stad:'', btwNummer:'', email:'', eenheid:'uur', flexibelTarief:false, regelPerDienst:false, tarieven:[{naam:'', bedrag:null}] });
  _tekenOpdrachtgeversModal();
}

function verwijderOpdrachtgeverModal(i){
  _cpOpdrachtgevers.splice(i,1);
  _tekenOpdrachtgeversModal();
}

function slaOpdrachtgeversModalOp(){
  const schoon = _cpOpdrachtgevers
    .map(o=>({
      naam: (o.naam||'').trim(),
      straat: (o.straat||'').trim(),
      postcode: (o.postcode||'').trim(),
      stad: (o.stad||'').trim(),
      btwNummer: (o.btwNummer||'').trim(),
      email: (o.email||'').trim(),
      eenheid: o.eenheid === 'dag' ? 'dag' : 'uur',
      flexibelTarief: !!o.flexibelTarief,
      regelPerDienst: !!o.regelPerDienst,
      tarieven: (o.tarieven||[]).map(t=>({naam:(t.naam||'').trim(), bedrag:parseFloat(t.bedrag)||0})).filter(t=>t.bedrag>0||t.naam),
    }))
    .filter(o=>o.naam);
  if(!DB.profiel) DB.profiel={};
  DB.profiel.opdrachtgevers = schoon;
  if(!save()) return;
  closeModal('modal-opdrachtgevers');
  toast('Opdrachtgevers opgeslagen.');
}

function uid(){ return 'id_'+Date.now()+'_'+Math.random().toString(36).slice(2,6); }

// ===== KASSTELSEL HELPERS =====
function isKasstelsel(){
  return (DB.profiel?.btwStelsel||'factuurstelsel') === 'kasstelsel';
}

// ===== UREN-MODULE (bedrijfsinstelling) =====
// Staat uren-registratie aan voor het huidige bedrijf?
function isUrenAan(){
  return !!(DB.profiel?.urenAan);
}

// Facturatie-eenheid per opdrachtgever: 'uur' (standaard) of 'dag'.
// Geeft de labels terug die overal in de UI en op de factuur gebruikt worden,
// zodat "uren" en "dagen" consistent door de hele app lopen.
function eenheidInfo(eenheid){
  return eenheid === 'dag'
    ? { eenheid:'dag', kort:'dag', meervoud:'dagen', per:'/dag', perInput:'€/dag', tariefLabel:'Dagtarief', gewerkt:'Gewerkte dagen' }
    : { eenheid:'uur', kort:'u',   meervoud:'uren',  per:'/u',   perInput:'€/u',   tariefLabel:'Uurtarief', gewerkt:'Gewerkte uren' };
}
// Aantal + eenheid als leesbare tekst: "3 dagen", "1 dag", "3 u".
// Alleen 'dag' krijgt een meervoud; uren houden de korte notatie "u", zoals in
// de rest van de app en op de factuur.
function eenheidAantalTekst(aantal, eenheid){
  const info  = eenheidInfo(eenheid);
  const n     = Math.round((Number(aantal)||0)*100)/100;
  const getal = String(n).replace('.',',');
  // Enkelvoud t/m 1 ("0,5 dag", "1 dag"), daarboven meervoud ("1,5 dagen", "3 dagen").
  const woord = info.eenheid === 'dag' ? (Math.abs(n) <= 1 ? 'dag' : 'dagen') : info.kort;
  return getal + ' ' + woord;
}
// Zoekt de eenheid van een opdrachtgever op naam op (fallback 'uur').
function eenheidVanOpdrachtgever(naam){
  const o = (DB.profiel?.opdrachtgevers||[]).find(x=>x.naam===naam);
  return (o && o.eenheid === 'dag') ? 'dag' : 'uur';
}

// Zoek alle gekoppelde banktransacties voor een factuur
// Alleen gevuld tijdens bouwOverzicht(): dat vraagt dezelfde betalingen tientallen keren op.
let _betalingenCache = null;
function _getBetalingen(factuur){
  if(!factuur) return [];
  if(!_betalingenCache) return _zoekBetalingen(factuur);
  if(!_betalingenCache.has(factuur)) _betalingenCache.set(factuur, _zoekBetalingen(factuur));
  return _betalingenCache.get(factuur);
}
function _zoekBetalingen(factuur){
  const nr = String(factuur.nummer||'').trim();
  // Tekstmatch op het factuurnummer moet op woordgrenzen, niet op deeltekst.
  // `includes('1')` raakte élke omschrijving met een 1 erin, en `includes('2026-1')`
  // ook factuur 2026-12. Zo'n valse treffer laat zetFactuurBetaald() denken dat er
  // al een bankbetaling hangt, waarna hij stilletjes stopt en de factuur nooit
  // afgeboekt wordt op debiteuren.
  const nrRe = nr
    ? new RegExp('(^|[^0-9A-Za-z])' + nr.replace(/[.*+?^${}()|[\]\\]/g,'\\$&') + '([^0-9A-Za-z]|$)')
    : null;
  return DB.transacties.filter(t=>{
    if(t.status!=='gekoppeld') return false;
    // Een expliciete koppeling is de waarheid: staat er een factuurId op, dan telt
    // alleen die. Anders zou een transactie van factuur A ook bij factuur B opduiken.
    if(t.factuurId) return t.factuurId===factuur.id;
    // Alleen tekstmatchen op transacties die überhaupt aan een factuur hangen.
    // Een koppeling aan een grootboekrekening ("Betaling huur, termijn 1") mag
    // nooit als betaling van factuur 1 gelden. Ontbreekt gekoppeldType helemaal,
    // dan is het oude data van vóór dat veld en matchen we alsnog — liever een
    // dubbele betaling voorkomen dan hem missen.
    const soort = t.gekoppeldType;
    if(soort && soort!=='verkoop' && soort!=='inkoop') return false;
    return !!nrRe && !!t.gekoppeldAan && nrRe.test(t.gekoppeldAan);
  });
}

// Berekent hoeveel van het factuurtotaal betaald is (ratio 0-1)
// Altijd 1 bij factuurstelsel
function _getBetaaldRatio(factuur){
  if(!isKasstelsel()) return 1;
  const totaalIncl = Math.abs(parseFloat(factuur.totaalIncl)||0); // ook een creditnota telt mee zodra hij verrekend is
  if(!totaalIncl) return 0;
  const betalingen = _getBetalingen(factuur);
  // Handmatig op betaald gezet zonder bankkoppeling: telt volledig mee
  if(!betalingen.length) return factuur.status==='betaald' ? 1 : 0;
  const betaald = betalingen.reduce((a,t)=>a+Math.abs(parseFloat(t.bedrag)||0),0);
  return Math.min(betaald / totaalIncl, 1);
}

// Geeft de relevante datum terug voor BTW aangifte:
// - Factuurstelsel: altijd factuurdatum
// - Kasstelsel: datum van eerste betaling, null als nog niet betaald
// - Kasstelsel fallback: als factuur status=betaald maar geen transactie gevonden,
//   gebruik factuurdatum zodat handmatig betaalde facturen niet wegvallen
function getBtwDatum(factuur){
  if(!isKasstelsel()) return factuur.datum;
  const betalingen = _getBetalingen(factuur);
  if(betalingen.length > 0){
    // Gebruik de vroegste betaaldatum. Vergelijken als datum, niet als tekst: bank-CSV's geven ook DD-MM-YYYY.
    const alsGetal = s=>{ const p=_parseDatum(s); return p ? p.jaar*10000+p.maand*100+p.dag : Infinity; };
    return betalingen
      .map(t=>t.datum)
      .filter(Boolean)
      .sort((a,b)=>alsGetal(a)-alsGetal(b))[0] || null;
  }
  // Fallback: factuur handmatig op betaald gezet zonder bankkoppeling —
  // gebruik de vastgelegde betaaldatum, met factuurdatum als laatste redmiddel
  if(factuur.status === 'betaald') return factuur.betaaldOp || factuur.datum;
  return null; // onbetaald, telt niet mee
}

function today(){ return new Date().toISOString().split('T')[0]; }
function fmt(n){ return '€ '+parseFloat(n||0).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,'.'); }
function fmtRaw(n){ return parseFloat(n||0).toFixed(2).replace('.',','); }
// Consistente afronding op 2 decimalen — voorkomt floating point fouten
function rond(n){ return Math.round((parseFloat(n)||0)*100)/100; }
// Nieuw saldo = oud saldo + de AFGERONDE mutatie. Nooit het hele saldo afronden
// (`rond(saldo + x)`): factuurboekingen zetten bewust halve centen op een rekening
// (#30, bv. 8,5 × € 22,35), en dan rondt `rond(saldo + x)` die ene rekening een halve
// cent op of af terwijl de tegenrekening in dezelfde boeking niets verschuift — de
// balans liep zo per boeking een halve cent scheef, tot save() alles blokkeerde.
// Krijgen beide kanten dezelfde afgeronde mutatie, dan blijft de balans exact.
// De mutatie wordt SYMMETRISCH afgerond (halve cent weg van nul): Math.round rondt
// −0,5 naar boven, dus rond(−229,865) = −229,86 terwijl rond(229,865) = 229,87 — dan
// krijgen debet- en creditkant van dezelfde boeking tóch een cent verschil.
// De afronding op 6 decimalen haalt alleen float-ruis weg; halve centen blijven staan.
function saldoPlus(saldo, delta){
  const d = parseFloat(delta)||0;
  const mutatie = Math.sign(d) * Math.round(Math.abs(d)*100 + 1e-9)/100;
  return Math.round(((parseFloat(saldo)||0) + mutatie)*1e6)/1e6;
}
// Veilige optelling die floating point fouten voorkomt
function telOp(...bedragen){ return rond(bedragen.reduce((a,b)=>a+(parseFloat(b)||0),0)); }
// XSS escaping — gebruik altijd voor gebruikersinvoer in innerHTML
function esc(s){ return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
function badge(s){
  const m={concept:'badge-gray',verstuurd:'badge-orange',betaald:'badge-green',verlopen:'badge-red',
           gedeeltelijk:'badge-blue',ontvangen:'badge-blue','te betalen':'badge-orange',
           ingediend:'badge-orange',goedgekeurd:'badge-green',afgewezen:'badge-red'};
  return `<span class="badge ${m[s]||'badge-gray'}">${s}</span>`;
}
// Vervaldatum voorbij? Vergelijkt de dag-string met vandaag (lokale tijd), zodat een
// factuur die vandaag vervalt nog niet verlopen is (#31: dag-strings mogen op <).
function vervaldatumVerstreken(f){
  if(!f || !f.vervaldatum) return false;
  const vandaag = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD, lokale tijd
  return String(f.vervaldatum).slice(0,10) < vandaag;
}
// Statusbadge van een verkoopfactuur: een openstaande factuur over de vervaldatum heet
// overal "verlopen" (dashboard én facturenlijst). Alleen weergave: f.status blijft staan.
function badgeFactuur(f){
  const open = f.status==='verstuurd' || f.status==='gedeeltelijk';
  return badge(open && vervaldatumVerstreken(f) ? 'verlopen' : (f.status||''));
}
function openModal(id){ document.getElementById(id).classList.add('open'); }
function closeModal(id){ document.getElementById(id).classList.remove('open'); }

