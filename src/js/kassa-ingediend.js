// ===== INGEDIENDE KASSALIJSTEN =====
// Een klant dient in via de Cloud Function dienKassalijstIn. Die bewaart elke lijst als eigen
// document in bedrijven/{b}/kassa_ingediend, buiten save() en buiten DB, zodat een save van de
// eigenaar hem nooit overschrijft. Pas bij goedkeuren of afwijzen neemt de eigenaar de lijst over
// in DB.kassalijsten. Het losse document blijft daarna nog een week als reserve staan.
// Schermen die ook ingediende lijsten tonen gebruiken alleKassalijsten(); rapporten en de
// BTW-aangifte lezen DB.kassalijsten, want daar staat alles wat geboekt is.
let _kassaIngediend = [];
let _kassaIngediendBedrijf = null; // van welk bedrijf die lijst is

// Start de live-verbinding; geeft de stopfunctie terug (aangeroepen vanuit loadCloud).
function luisterKassaIngediend(bedrijf){
  // Bij herstarten voor hetzelfde bedrijf de lijst houden: anders klopt het beginsaldo even niet.
  if(bedrijf !== _kassaIngediendBedrijf) _kassaIngediend = [];
  _kassaIngediendBedrijf = bedrijf;
  return window.FB.luisterKassaIngediend(bedrijf, lijst=>{
    _kassaIngediend = lijst;
    if(_loginRol !== 'kassier'){ renderKassaoverzicht(); return; }
    renderMobDashboard();
    renderMobOverzichten();
    verversMobKassa();
  });
}

// Ruwe invoer → volledige kassalijst. De BTW volgt uit het tarief van het bedrijf; is dat niet
// ingesteld, dan blijft btwTarief null en weigert keurKassaGoed().
function _kassalijstUitInzending(m){
  const pct = parseInt(DB.profiel?.btwStandaard);
  const tarief = isNaN(pct) ? null : pct;
  const incl = rond(m.eindsaldo - m.beginsaldo);
  const excl = rond(incl / (1 + (tarief||0)/100));
  return { ...m, status:'ingediend', totaalOmzet:excl, totaalOmzetIncl:incl, omzetBtw:rond(incl-excl), btwTarief:tarief };
}

function alleKassalijsten(){
  const verwerkt = DB.kassalijsten || [];
  if(_kassaIngediendBedrijf !== huidigBedrijf) return [...verwerkt];
  const ids = new Set(verwerkt.map(k=>k.id));
  return [...verwerkt, ..._kassaIngediend.filter(m=>!ids.has(m.id)).map(_kassalijstUitInzending)];
}

// ---- Eigenaar ----
// Haalt de lijst in DB.kassalijsten. Kijkt eerst in de cloud of hij er nog staat: de klant kan
// hem net ingetrokken hebben. De aanroeper wijzigt de status en doet meteen daarna save().
async function neemKassalijstOver(id){
  const inDB = ()=>(DB.kassalijsten||[]).find(k=>k.id===id);
  if(inDB()) return inDB();
  if(!checkOnline()) return null;
  const bedrijf = huidigBedrijf;
  let m;
  try{ m = await fbAanroep(fb=>fb.haalKassaIngediend(bedrijf, id)); }
  catch(e){
    console.error('[neemKassalijstOver]', e);
    toast('Kassalijst ophalen mislukt. Controleer je internet en probeer het opnieuw.','error');
    return null;
  }
  if(bedrijf !== huidigBedrijf) return null;
  if(inDB()) return inDB();
  if(!m){ toast('Deze kassalijst is intussen ingetrokken of verwerkt.','warning'); return null; }
  const k = _kassalijstUitInzending(m);
  DB.kassalijsten.push(k);
  return k;
}

// Na een bevestigde save (_kickSave). Pas een week na het verwerken: overschrijft een verouderd tweede
// tabblad de administratie, dan komt de lijst vanzelf terug als "ingediend".
function ruimKassaIngediendOp(bedrijf){
  if(_loginRol !== 'eigenaar' || bedrijf !== huidigBedrijf) return;
  const grens = Date.now() - 7*24*60*60*1000;
  _kassaIngediend
    .filter(m=>(DB.kassalijsten||[]).some(k=>k.id===m.id && Date.parse(k.goedgekeurdOp||k.afgewezenOp) < grens))
    .forEach(m=>fbAanroep(fb=>fb.verwijderKassaIngediend(bedrijf, m.id))
      .catch(e=>console.warn('Ingediende kassalijst opruimen mislukt:', e)));
}

// ---- Klant ----
let _kassaDientIn = false; // één tegelijk: de server doet er even over
// Geeft true als de lijst echt op de server staat; pas dan mag het formulier leeg.
async function dienKassalijstIn(lijst){
  if(_kassaDientIn || !checkOnline()) return false;
  _kassaDientIn = true;
  toonSyncStatus('opslaan');
  try{
    await fbAanroep(fb=>fb.dienKassalijstIn(huidigBedrijf, lijst));
    toonSyncStatus('opgeslagen');
    toast('Kassalijst van '+lijst.datum+' ingediend. ✓','success');
    return true;
  }catch(e){
    console.warn('[dienKassalijstIn]', e);
    toonSyncStatus('fout');
    toast('Niet ingediend: '+(e.message||'probeer het opnieuw.'),'error',7000);
    return false;
  }finally{ _kassaDientIn = false; }
}

async function mobTrekKassalijstIn(id){
  if(!checkOnline()) return;
  const bedrijf = huidigBedrijf;
  if(!await bevestig('Deze kassalijst intrekken? Daarna kun je hem opnieuw invullen.','Kassalijst intrekken','Intrekken')) return;
  try{
    await fbAanroep(fb=>fb.trekKassalijstIn(bedrijf, id));
    toast('Kassalijst ingetrokken.','success');
  }catch(e){
    console.warn('[trekKassalijstIn]', e);
    toast(e.message || 'Intrekken mislukt. Probeer het opnieuw.','error',7000);
  }
  document.getElementById('mob-detail-overlay')?.classList.remove('open');
}
