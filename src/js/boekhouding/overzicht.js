// ===== OVERZICHT VOOR DE KLANT-APP (fase 2, docs/app-roadmap.md) =====
// De klant-app rekent niets zelf uit: de desktop van de eigenaar zet de uitkomsten klaar in
// bedrijven/{b}/overzicht. Per jaar de cijfers en de verkoopfacturen ('facturen-{jaar}'), plus 'actueel' met de
// stand van nu. Ingediende uren en kassalijsten telt de server op ('ingaves', firebase/functions/ingaves.js). Alles komt uit
// dezelfde berekeningen als de rapporten (#32); reken hier nooit zelf omzet, kosten of BTW uit.
// Afgeleide gegevens: buiten save() en DB, en mislukken mag het opslaan nooit raken.

// Alle documenten, gebouwd uit de huidige DB: { actueel:{…}, '2026':{…}, … }
function bouwOverzicht(){
  _betalingenCache = new Map();
  try{ return _bouwOverzichtDocs(); }
  finally{ _betalingenCache = null; }
}

function _bouwOverzichtDocs(){
  const ditJaar = new Date().getFullYear();
  const jaren = new Set([ditJaar]);
  const tel = datum=>{ const p = _parseDatum(datum); if(p && p.jaar>=2000 && p.jaar<=ditJaar+1) jaren.add(p.jaar); };
  [...DB.verkoop, ...DB.inkoop].forEach(f=>{ tel(f.datum); tel(getBtwDatum(f)); });
  [...DB.transacties, ...(DB.memoriaal||[]), ...(DB.kassalijsten||[])].forEach(x=>tel(x.datum));

  const docs = {
    actueel: {
      jaren: [...jaren].sort(),
      openstaand: dashboardSaldi().debiteuren,
      // Of een factuur vervallen is hangt van vandaag af: dat bepaalt de app uit vervaldatum.
      openFacturen: DB.verkoop.filter(f=>f.status!=='betaald').map(f=>{
        const totaal = _bedragOpFactuur(f.totaalIncl ?? f.totaal);
        // Uit de betalingen zelf: f.restBedrag gaat verloren als een deelbetaalde factuur bewerkt wordt.
        const betaald = _getBetalingen(f).reduce((a,t)=>a+Math.abs(parseFloat(t.bedrag)||0), 0);
        return { id:f.id, nummer:f.nummer||'', klant:f.klant||'', datum:f.datum||'', vervaldatum:f.vervaldatum||'',
          status:f.status||'', totaal, open: rond(Math.max(0, totaal - betaald)) };
      }).sort((a,b)=>a.vervaldatum.localeCompare(b.vervaldatum)),
    }
  };

  jaren.forEach(jaar=>{
    const perKlant = {};
    const verkoop = DB.verkoop.filter(f=>_parseDatum(f.datum)?.jaar===jaar);
    docs['facturen-'+jaar] = _facturenVoorApp(verkoop);
    verkoop.forEach(f=>{
      const naam = f.klant||'Onbekend';
      perKlant[naam] = (perKlant[naam]||0) + (parseFloat(f.totaalExcl)||0);
    });
    docs[jaar] = {
      jaar,
      totaal: plVoorMaanden(jaar),
      maanden: plPerMaand(jaar),
      btwStelsel: isKasstelsel() ? 'kasstelsel' : 'factuurstelsel',
      btwKwartalen: [0,3,6,9].map(m=>{
        const r = berekenBtwPeriode(jaar, [m, m+1, m+2]);
        return { omzet21:rond(r.gs1a), btw21:rond(r.btw1a), omzet9:rond(r.gs1b), btw9:rond(r.btw1b), omzet0:rond(r.gs1d),
          voorbelasting:rond(r.btw5b), saldo:rond(r.btw1a + r.btw1b - r.btw5b) };
      }),
      topKlanten: Object.entries(perKlant).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([naam,omzet])=>({ naam, omzet:rond(omzet) })),
    };
  });
  return docs;
}

// Het bedrag zoals fmt() het op de factuur toont. rond() wijkt bij een halve cent soms een cent af.
function _bedragOpFactuur(n){ return Number(parseFloat(n||0).toFixed(2)); }

// Verkoopfacturen zoals ze op het factuurdocument staan (zelfde berekening), voor 'facturen-{jaar}'.
// Firestore kent geen lijst in een lijst: daarom is elke rij een object met cellen.
function _facturenVoorApp(verkoop){
  const p = DB.profiel || {};
  const afzender = Object.fromEntries(['straat','postcode','stad','kvk','btw','iban'].map(k=>[k, p[k]||'']));
  const facturen = verkoop.map(f=>{
    const { bedrijf, rijen, ...g } = verkoopFactuurGegevens(f);
    return { ...g, subtotaalExcl:_bedragOpFactuur(g.subtotaalExcl), totaalIncl:_bedragOpFactuur(g.totaalIncl),
      btwRegels:g.btwRegels.map(r=>({ ...r, bedrag:_bedragOpFactuur(r.bedrag) })), id:f.id, datum:f.datum||'', vervaldatum:f.vervaldatum||'', status:f.status||'', betaaldOp:f.betaaldOp||'',
      klantNaam:g.klantNaam||'', factuurNr:g.factuurNr||'', klantRegels:g.klantRegels.filter(r=>r.trim()), rijen:rijen.map(cellen=>({ cellen })) };
  }).sort((a,b)=>b.datum.localeCompare(a.datum));
  return { afzender:{ naam:p.naam||huidigBedrijf, ...afzender }, facturen };
}

let _overzichtGeschreven = {}; // '<bedrijf>/<document>' → laatst geschreven inhoud (JSON)
let _overzichtTimer = null;
let _overzichtKeten = Promise.resolve(); // writes na elkaar: een trage oude mag nooit over een nieuwe heen

// Schrijft alleen wat veranderd is. Alleen voor het open bedrijf en alleen als alles is opgeslagen:
// anders zou de klant cijfers zien die nog teruggedraaid kunnen worden.
function werkOverzichtBij(bedrijf){
  clearTimeout(_overzichtTimer);
  if(_loginRol!=='eigenaar' || bedrijf!==huidigBedrijf || _heeftOnbevestigdeSave() || !navigator.onLine) return;
  try{
    const docs = bouwOverzicht();
    // Een verdwenen jaar wordt in de cloud verwijderd; vergeet het hier ook, anders komt het niet meer terug.
    Object.keys(_overzichtGeschreven).forEach(s=>{
      if(s.startsWith(bedrijf+'/') && !docs[s.slice(bedrijf.length+1)]) delete _overzichtGeschreven[s];
    });
    const nieuw = Object.entries(docs)
      .map(([id,inhoud])=>[bedrijf+'/'+id, id, JSON.stringify(inhoud)])
      .filter(([,id,json])=>{
        // Firestore weigert documenten boven 1 MB, en dan mislukt ook de rest.
        const past = new Blob([json]).size < 900000;
        if(!past) console.warn('[overzicht] te groot, overgeslagen:', id);
        return past;
      })
      .filter(([sleutel,,json])=>_overzichtGeschreven[sleutel]!==json);
    if(!nieuw.length) return;
    nieuw.forEach(([sleutel,,json])=>{ _overzichtGeschreven[sleutel] = json; });
    const inhoud = JSON.stringify(Object.fromEntries(nieuw.map(([,id,json])=>[id, JSON.parse(json)])));
    _overzichtKeten = _overzichtKeten
      .then(()=>fbAanroep(fb=>fb.schrijfOverzicht(bedrijf, inhoud)))
      .catch(e=>{
        console.warn('[overzicht] niet bijgewerkt, volgende keer opnieuw', e);
        nieuw.forEach(([sleutel])=>{ delete _overzichtGeschreven[sleutel]; });
      });
  }catch(e){ console.warn('[overzicht] niet bijgewerkt', e); }
}

// Na clouddata: die komt in losse stukken binnen (zes documenten), dus even wachten tot het rustig is.
// Zonder profiel ontbreekt data/main (bv. net verwijderd op een ander apparaat): dan geen overzicht,
// en ook een al gepland overzicht vervalt.
function planOverzicht(bedrijf, profiel){
  clearTimeout(_overzichtTimer);
  if(_loginRol==='eigenaar' && Object.keys(profiel||{}).length) _overzichtTimer = setTimeout(()=>werkOverzichtBij(bedrijf), 1000);
}
