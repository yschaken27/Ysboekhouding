// ===== ARCHIEF: een bedrijf downloaden, terugzetten en verwijderen =====
// Eén zip per bedrijf: facturen, bonnen, bijlagen, lijsten voor Excel en een reservekopie waarmee het bedrijf terug te
// zetten is. Bedragen komen uit dezelfde berekeningen als de rapporten (#32), hier wordt niets nieuw uitgerekend.
// Verwijderen kan pas als de eigenaar het zipbestand aanwijst en de inhoud gelijk is aan wat er in de cloud staat.
// De eigenaar is de enige die hier komt; alles wordt in de browser gemaakt.

const ARCHIEF_GEGEVENS = 'Reservekopie/gegevens.json';

// ---- Zipbestand (zonder compressie, dus zonder extra bibliotheek) ----
const _CRC_TABEL = Array.from({length:256}, (_,n)=>{
  for(let i=0; i<8; i++) n = n & 1 ? (n>>>1) ^ 0xEDB88320 : n>>>1;
  return n>>>0;
});
function _crc32(bytes){
  let c = 0xFFFFFFFF;
  for(let i=0; i<bytes.length; i++) c = _CRC_TABEL[(c ^ bytes[i]) & 255] ^ (c>>>8);
  return (c ^ 0xFFFFFFFF)>>>0;
}
const _bytes = async blob => new Uint8Array(await blob.arrayBuffer());

// bestanden: [{pad, inhoud}] met inhoud = tekst of Blob
async function maakZip(bestanden){
  const nu = new Date();
  const tijd = (nu.getHours()<<11) | (nu.getMinutes()<<5) | (nu.getSeconds()>>1);
  const dag = ((nu.getFullYear()-1980)<<9) | ((nu.getMonth()+1)<<5) | nu.getDate();
  const delen = [], register = [];
  let plek = 0, registerLengte = 0;
  for(const b of bestanden){
    const inhoud = new Blob([b.inhoud]);
    const naam = new TextEncoder().encode(b.pad);
    const crc = _crc32(await _bytes(inhoud));
    const velden = v=>{ // het stuk dat in de kop en in het register hetzelfde is
      [[20,2],[0x0800,2],[0,2],[tijd,2],[dag,2],[crc,4],[inhoud.size,4],[inhoud.size,4],[naam.length,2],[0,2]].reduce((p,[w,n])=>{
        n===2 ? v.setUint16(p, w, true) : v.setUint32(p, w, true); return p+n; }, 0);
    };
    const kop = new Uint8Array(30), reg = new Uint8Array(46);
    new DataView(kop.buffer).setUint32(0, 0x04034b50, true);
    velden(new DataView(kop.buffer, 4));
    const r = new DataView(reg.buffer);
    r.setUint32(0, 0x02014b50, true); r.setUint16(4, 20, true); r.setUint32(42, plek, true);
    velden(new DataView(reg.buffer, 6));
    delen.push(kop, naam, inhoud);
    register.push(reg, naam);
    plek += 30 + naam.length + inhoud.size;
    registerLengte += 46 + naam.length;
  }
  const eind = new Uint8Array(22), e = new DataView(eind.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, bestanden.length, true); e.setUint16(10, bestanden.length, true);
  e.setUint32(12, registerLengte, true); e.setUint32(16, plek, true);
  return new Blob([...delen, ...register, eind], {type:'application/zip'});
}

// Leest een zip van maakZip en controleert elk bestand. Geeft Map(pad → Blob); gooit een fout als er iets niet klopt.
async function leesZip(zip){
  const fout = ()=>new Error('Dit is geen compleet archief. Kies het zipbestand zoals je het gedownload hebt.');
  if(zip.size < 22) throw fout();
  const e = new DataView(await zip.slice(-22).arrayBuffer());
  if(e.getUint32(0, true) !== 0x06054b50) throw fout();
  const aantal = e.getUint16(10, true), start = e.getUint32(16, true);
  const reg = await _bytes(zip.slice(start, start + e.getUint32(12, true)));
  const v = new DataView(reg.buffer), uit = new Map();
  for(let i=0, p=0; i<aantal; i++){
    if(p+46 > reg.length || v.getUint32(p, true) !== 0x02014b50 || v.getUint16(p+10, true) !== 0) throw fout();
    const lengte = v.getUint32(p+24, true), naam = v.getUint16(p+28, true), plek = v.getUint32(p+42, true);
    const begin = plek + 30 + naam;
    const inhoud = zip.slice(begin, begin + lengte);
    if(_crc32(await _bytes(inhoud)) !== v.getUint32(p+16, true)) throw fout();
    uit.set(new TextDecoder().decode(reg.subarray(p+46, p+46+naam)), inhoud);
    p += 46 + naam + v.getUint16(p+30, true) + v.getUint16(p+32, true);
  }
  return uit;
}

// ---- Hulp ----
const _dataUrlNaarBlob = async url => (await fetch(url)).blob();
const _blobNaarDataUrl = blob => new Promise((ok, mis)=>{
  const r = new FileReader(); r.onload = ()=>ok(r.result); r.onerror = ()=>mis(r.error); r.readAsDataURL(blob);
});
const _EXTENSIE = {'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp','application/pdf':'.pdf'};

// Namen die Windows en Mac allebei slikken; dubbele namen krijgen een nummer.
function _padMaker(){
  const gebruikt = new Set();
  return (map, naam, ext='')=>{
    const schoon = s=>String(s||'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').replace(/\s+/g,' ').trim().slice(0,70).replace(/[. ]+$/,'') || 'zonder naam';
    for(let i=1;;i++){
      const pad = `${map}/${schoon(naam)}${i>1?` (${i})`:''}${ext}`;
      if(gebruikt.has(pad.toLowerCase())) continue;
      gebruikt.add(pad.toLowerCase());
      return pad;
    }
  };
}

// Lijst voor Excel. Getallen met komma; tekst die op een formule lijkt mag er nooit een worden (klanten typen dit).
function _csv(kolommen, rijen){
  const cel = c=>{
    if(typeof c === 'number') return fmtRaw(c);
    const t = String(c ?? '');
    return '"' + (/^[=+\-@\t\r]/.test(t) ? "'"+t : t).replace(/"/g,'""') + '"';
  };
  return '\ufeff' + [kolommen, ...rijen].map(r=>r.map(cel).join(';')).join('\r\n');
}
const _getal = x => parseFloat(x)||0;

// Vaste volgorde van velden, zodat twee keer dezelfde gegevens ook dezelfde tekst geven.
function _vast(x){
  if(Array.isArray(x)) return x.map(_vast);
  if(x && typeof x === 'object') return Object.fromEntries(Object.keys(x).sort().map(k=>[k, _vast(x[k])]));
  return x;
}
// Wat er in de cloud staat, zonder de gebruikerslijst (daar staan ook andere klanten in) en zonder de bonbestanden zelf.
function _administratie(ruw){
  const uit = JSON.parse(JSON.stringify(ruw));
  if(uit.data.main) delete uit.data.main.kassiers;
  Object.values(uit.uploads).forEach(b=>{ delete b.bestandData; delete b.bestandPad; });
  return uit;
}
const _zelfde = (a, b) => JSON.stringify(_vast(_administratie(a))) === JSON.stringify(_vast(_administratie(b)));
// Staat alles wat (nog) in de cloud staat precies zo in het archief? Documenten die al weg zijn door een half gelukte
// verwijdering mogen ontbreken; iets nieuws of iets wat veranderd is niet.
function _allesInArchief(archief, ruw){
  const cloud = _administratie(ruw);
  return Object.entries(cloud).every(([map, docs])=>Object.entries(docs).every(([id, d])=>
    archief[map]?.[id] && JSON.stringify(_vast(archief[map][id]))===JSON.stringify(_vast(d))));
}
const _haalRuw = async naam => JSON.parse(await fbAanroep(fb=>fb.haalBedrijfRuw(naam)));
const _isLeeg = ruw => !Object.keys(ruw.uploads).length && !Object.keys(ruw.kassa_ingediend).length
  && !(ruw.data.main?.memoriaal||[]).length && !(ruw.data.main?.vasteActiva||[]).length
  && ['verkoop','inkoop','transacties','kassalijsten','uren'].every(d=>!(ruw.data[d]?.items||[]).length);

// ---- Inhoud van het archief, uit de open administratie (DB) ----
function _archiefLijsten(docs){
  _betalingenCache = new Map(); // zoals bouwOverzicht: anders zoekt elke factuur door alle bankregels
  try{ return _bouwArchiefLijsten(docs); }
  finally{ _betalingenCache = null; }
}
function _bouwArchiefLijsten(docs){
  const rek = g => g ? `${g.nummer} ${g.naam}` : '';
  const gb = id => rek(DB.grootboek.find(x=>x.id===id));
  const betaaldOp = f => [...new Set(_getBetalingen(f).map(t=>t.datum))].join(', ') || f.betaaldOp || '';
  const facturen = lijst => _csv(['Nummer','Naam','Adres','KvK','BTW-nummer','Factuurdatum','Vervaldatum','Status','Betaald op','Excl. BTW','BTW','Incl. BTW','Notities'],
    lijst.map(f=>[f.nummer, f.klant, f.adres, f.kvk, f.btwnr, f.datum, f.vervaldatum, f.status, betaaldOp(f), _getal(f.totaalExcl), _getal(f.btwBedrag), _getal(f.totaalIncl), f.notities]));
  // Rekening en bedrag zoals geboekt (_factuurBoekRegels); BTW-tarief zoals in de aangifte (berekenBtwPeriode).
  const regels = [['Verkoop',DB.verkoop,'omzet'],['Inkoop',DB.inkoop,'kosten']].flatMap(([soort, lijst, type])=>lijst.flatMap(f=>
    _factuurBoekRegels(f, type).map(({gbId, excl, r})=>[soort, f.nummer, f.klant,
      r ? r.omschrijving : (f.regels||[]).map(x=>x.omschrijving).join(', '), r ? _getal(r.aantal) : '', r ? _getal(r.prijs) : '',
      String(r ? parseInt(r.btw||f.btwTarief||21) : _factuurBtwPct(f)), excl, gb(gbId)])));
  // Een gesplitste bankregel krijgt een rij per deel; het hele bedrag staat dan alleen op de eerste.
  const bank = DB.transacties.flatMap(t=>_bankGbDelen(t).map((d,i)=>{
    const opGrootboek = t.gekoppeldType==='grootboek';
    return [t.datum, t.omschrijving, t.detail, i ? '' : _getal(t.bedrag), t.status, typeof t.gekoppeldAan==='string'?t.gekoppeldAan:'',
      opGrootboek ? rek(_bankGbRekening(d, t)) : '', opGrootboek ? _getal(d.bedrag) : '', opGrootboek ? String(_getal(d.btwTarief)) : '', gb(t.bankGbId||t.importBankId)];
  }));
  const uren = (DB.uren||[]).filter(u=>!isSalesIngave(u)), sales = (DB.uren||[]).filter(isSalesIngave);
  const jaren = docs.actueel.jaren.filter(j=>docs[j]);
  return {
    'Bedrijfsgegevens': _csv(['Gegeven','Waarde'], Object.entries(DB.profiel||{}).filter(([,w])=>w!=='' && ['string','number','boolean'].includes(typeof w)).map(([k,w])=>[k, String(w)])),
    'Verkoopfacturen': facturen(DB.verkoop),
    'Inkoopfacturen': facturen(DB.inkoop),
    'Factuurregels': _csv(['Soort','Factuur','Naam','Omschrijving','Aantal','Prijs','BTW %','Bedrag excl. BTW','Grootboek'], regels),
    'Bank': _csv(['Datum','Omschrijving','Details','Bedrag','Status','Gekoppeld aan','Rekening','Deel incl. BTW','BTW %','Bankrekening'], bank),
    'Grootboek saldi': _csv(['Nummer','Rekening','Soort','Saldo','Afschrift datum','Afschrift saldo'], DB.grootboek.map(g=>
      [g.nummer, g.naam, g.type, _getal(g.saldo), g.afschrift?.datum, g.afschrift ? _getal(g.afschrift.saldo) : ''])),
    'Grootboekkaarten': _csv(['Rekening','Datum','Boeking','Omschrijving','Bedrag','Saldo'], DB.grootboek.flatMap(g=>
      bouwGrootboekkaart(g.id).posten.map(p=>[rek(g), p.datum, p.bron, p.oms, p.effect, p.saldo]))),
    'Memoriaal': _csv(['Datum','Boeking','Soort','Relatie','Rekening','Omschrijving','Debet of credit','Bedrag'], (DB.memoriaal||[]).flatMap(m=>
      (m.regels||[]).map(r=>[m.datum, m.oms, m.type, m.relatie, gb(r.gbId), r.oms, r.dc, _getal(r.bedrag)]))),
    'Uren': _csv(['Datum','Gebruiker','Opdrachtgever','Aantal','Eenheid','Soort uren','Tarief','Bedrag excl. BTW','Notitie','Status'], uren.map(u=>
      [u.datum, u.wie, u.opdrachtgever, _getal(u.uren), u.eenheid||'uur', u.tariefLabel, _getal(u.tariefBedrag), _getal(u.bedrag), u.notitie, u.status])),
    'Sales': _csv(['Maand','Gebruiker','Opdrachtgever','Bedrag excl. BTW','Notitie','Status'], sales.map(u=>
      [u.maand, u.wie, u.opdrachtgever, _getal(u.bedrag), u.notitie, u.status])),
    'Kassa': _csv(['Datum','Ingevoerd door','Beginsaldo','Eindsaldo','Omzet excl. BTW','BTW %','BTW','Omzet incl. BTW','Contant geteld','Uitgaven','Kasverschil','Notities','Status'], alleKassalijsten().map(k=>{
      const b = _kassaBedragen(k);
      return [k.datum, k.ingevoerdDoor, _getal(k.beginsaldo), _getal(k.eindsaldo), b.excl, String(b.tarief), b.btw, b.incl, b.contant, b.uitgaven, b.verschil, k.notities, k.status];
    })),
    'BTW per kwartaal': _csv(['Jaar','Kwartaal','Omzet 21%','BTW 21%','Omzet 9%','BTW 9%','Omzet 0%','Voorbelasting','Te betalen'], jaren.flatMap(j=>
      docs[j].btwKwartalen.map((k,i)=>[String(j), 'Q'+(i+1), k.omzet21, k.btw21, k.omzet9, k.btw9, k.omzet0, k.voorbelasting, k.saldo]))),
    'Vaste activa': _csv(['Naam','Aanschafdatum','Aanschafwaarde','Restwaarde','Maanden','Methode','Rekening','Kostenrekening','Afschrijvingsrekening','Factuur'], (DB.vasteActiva||[]).map(a=>
      [a.naam, a.aanschafdatum, _getal(a.aanschafwaarde), _getal(a.restwaarde), String(a.duurMaanden||''), a.methode, gb(a.gbActivaId), gb(a.gbKostenId), gb(a.gbAccumId), a.factuurNummer])),
    'Afschrijvingen': _csv(['Naam','Maand','Begin','Afschrijving','Boekwaarde','Geboekt'], (DB.vasteActiva||[]).flatMap(a=>
      berekenSchema(a).map(m=>[a.naam, m.maandKey, m.opening, m.afschr, m.sluiting, m.verwerkt?'ja':'nee']))),
    'Klanten en leveranciers': _csv(['Naam','Adres','KvK','BTW-nummer'], getRelaties().map(r=>[r.naam, r.adres, r.kvk, r.btwnr])),
  };
}

function _archiefJaaroverzicht(jaar, d){
  const pl = berekenPLVoorPeriode('', String(jaar));
  const rij = (naam, bedrag, dik)=>`<tr${dik?' class="dik"':''}><td>${esc(naam)}</td><td>${fmt(bedrag)}</td></tr>`;
  const rekeningen = map=>Object.entries(map).map(([id, bedrag])=>{
    const g = DB.grootboek.find(x=>x.id===id);
    return [g ? `${g.nummer} ${g.naam}` : 'Zonder rekening', bedrag];
  }).filter(r=>Math.abs(r[1])>0.004).sort((a,b)=>a[0].localeCompare(b[0])).map(r=>rij(...r)).join('');
  const p = DB.profiel||{};
  const naam = [p.naam||huidigBedrijf, p.straat, [p.postcode, p.stad].filter(Boolean).join(' '), p.kvk&&'KvK '+p.kvk, p.btw&&'BTW '+p.btw].filter(Boolean).map(esc).join('<br>');
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Jaaroverzicht ${jaar}</title><style>
body{font:14px/1.5 system-ui,sans-serif;color:#1a2b45;max-width:720px;margin:32px auto;padding:0 20px}h1{font-size:22px;margin:0}h2{font-size:16px;margin:28px 0 6px}
table{width:100%;border-collapse:collapse}td,th{padding:6px 0;border-bottom:1px solid #dde3ec;text-align:right;font-variant-numeric:tabular-nums}td:first-child,th:first-child{text-align:left}.dik td{font-weight:700}
</style></head><body><h1>Jaaroverzicht ${jaar}</h1><p>${naam}</p>
<h2>Omzet</h2><table>${rekeningen(pl.omzetPerRek)}${rij('Totaal omzet', d.totaal.omzet, true)}</table>
<h2>Kosten</h2><table>${rekeningen(pl.kostenPerRek)}${rij('Totaal kosten', d.totaal.kosten, true)}</table>
<h2>Resultaat</h2><table>${rij('Omzet min kosten', d.totaal.resultaat, true)}</table>
<h2>BTW per kwartaal (${esc(d.btwStelsel)})</h2><table><tr><th>Kwartaal</th><th>BTW over omzet</th><th>Voorbelasting</th><th>Te betalen</th></tr>
${d.btwKwartalen.map((k,i)=>`<tr><td>Q${i+1}</td><td>${fmt(rond(k.btw21+k.btw9))}</td><td>${fmt(k.voorbelasting)}</td><td>${fmt(k.saldo)}</td></tr>`).join('')}</table>
</body></html>`;
}

// Bouwt het archief van het open bedrijf. Geeft {zip, ontbreekt:[tekst]}.
async function _bouwArchief(voortgang){
  const bedrijf = huidigBedrijf;
  const nogHier = ()=>{ if(bedrijf!==huidigBedrijf) throw new Error('Je bent van bedrijf gewisseld. Maak het archief opnieuw.'); };
  await flushSave();
  if(_heeftOnbevestigdeSave()) throw new Error('Er staan nog wijzigingen die niet zijn opgeslagen. Probeer het zo opnieuw.');
  const ruw = await _haalRuw(bedrijf);
  nogHier();
  // De lijsten komen uit het scherm, de reservekopie uit de cloud: die moeten over hetzelfde gaan.
  const ids = lijst => (lijst||[]).map(x=>[x.id, x.totaalIncl??x.bedrag??'', x.status??''].join('|')).join();
  const main = ruw.data.main||{};
  if(['verkoop','inkoop','transacties','kassalijsten','uren'].some(d=>ids(ruw.data[d]?.items)!==ids(DB[d]))
    || ids(main.memoriaal)!==ids(DB.memoriaal) || ids(main.vasteActiva)!==ids(DB.vasteActiva)
    || (main.grootboek||[]).some(g=>DB.grootboek.find(x=>x.id===g.id)?.saldo!==g.saldo)){
    throw new Error('Het bedrijf is nog niet helemaal geladen. Wacht even en probeer het opnieuw.');
  }

  const pad = _padMaker(), bestanden = [], ontbreekt = [];
  const erbij = (p, inhoud)=>{ bestanden.push({pad:p, inhoud}); return p; };
  const overzicht = bouwOverzicht();
  const jaarVan = f => _parseDatum(f.datum)?.jaar || 'Zonder datum';
  Object.entries(_archiefLijsten(overzicht)).forEach(([naam, csv])=>erbij(pad('Lijsten', naam, '.csv'), csv));
  overzicht.actueel.jaren.forEach(j=>erbij(pad('Jaaroverzichten', 'Jaaroverzicht '+j, '.html'), _archiefJaaroverzicht(j, overzicht[j])));
  DB.verkoop.forEach(f=>erbij(pad('Verkoopfacturen/'+jaarVan(f), `${f.nummer||''} ${f.klant||''}`, '.html'), bouwVerkoopFactuurDocument(f)));
  const facturen = [...DB.verkoop, ...DB.inkoop].filter(f=>(f.bijlagenMeta||[]).length)
    .map(f=>({ id:f.id, nummer:f.nummer||'', klant:f.klant||'', jaar:jaarVan(f), meta:f.bijlagenMeta }));
  const afwijkend = balansAudit();
  const totalen = overzicht.actueel.jaren.map(j=>`${j}: omzet ${fmt(overzicht[j].totaal.omzet)}, kosten ${fmt(overzicht[j].totaal.kosten)}, resultaat ${fmt(overzicht[j].totaal.resultaat)}`);
  const tellingen = `${DB.verkoop.length} verkoopfacturen, ${DB.inkoop.length} inkoopfacturen, ${DB.transacties.length} bankregels, ${alleKassalijsten().length} kassalijsten, ${(DB.uren||[]).length} uren en sales`;
  const naam = DB.profiel?.naam || bedrijf;
  const gebruikers = (DB.kassiers||[]).filter(k=>(k.bedrijven||[]).includes(bedrijf)).map(k=>({naam:k.naam||'', email:k.email||'', modules:k.modules||[]}));

  // Vanaf hier alleen nog bestanden; DB wordt niet meer gelezen.
  const bonnen = {}, bijlagen = {};
  const bonIds = Object.keys(ruw.uploads);
  for(let i=0; i<bonIds.length; i++){
    const bon = ruw.uploads[bonIds[i]];
    voortgang(`bon ${i+1} van ${bonIds.length}`);
    const haal = ()=>fbAanroep(fb=>fb.haalBon(bedrijf, bonIds[i]));
    const bestand = await haal().catch(haal).catch(e=>{ console.error('[archief] bon', e); return ''; }); // één keer opnieuw bij een hapering
    if(!checkOnline()) throw new Error('Het internet viel weg.');
    if(!bestand.startsWith('data:')){ ontbreekt.push(`Bon "${bon.naam||bonIds[i]}"`); continue; }
    const blob = await _dataUrlNaarBlob(bestand);
    const ext = _EXTENSIE[blob.type]||'';
    bonnen[bonIds[i]] = { pad:erbij(pad('Bonnen', `${String(bon.uploadedAt||'').slice(0,10)} ${String(bon.naam||'bon').replace(/\.[a-z0-9]{2,5}$/i,'')}`, ext), blob), type:blob.type };
  }
  for(const f of facturen){
    for(let i=0; i<f.meta.length; i++){
      const m = f.meta[i];
      const data = await idbHaal(bijlageIdbId(f.id, i)+'_data').catch(()=>null);
      const blob = data ? await _dataUrlNaarBlob(data) : m.driveUrl ? await fbAanroep(fb=>fb.haalBijlage(bedrijf, f.id, m.naam)).catch(()=>null) : null;
      if(!blob){ ontbreekt.push(`Bijlage "${m.naam}" bij factuur ${f.nummer}`); continue; }
      const punt = String(m.naam||'').lastIndexOf('.');
      const [kort, ext] = punt>0 ? [m.naam.slice(0,punt), m.naam.slice(punt)] : [m.naam, ''];
      bijlagen[bijlageIdbId(f.id, i)] = { pad:erbij(pad('Bijlagen/'+f.jaar, `${f.nummer} ${kort}`, ext.replace(/[^.a-z0-9]/gi,'')), blob), meta:m };
    }
  }

  // Bestanden in de cloud die bij geen factuur meer horen gaan bij het verwijderen ook weg: dus mee in het archief.
  const bekend = new Set(facturen.flatMap(f=>f.meta.map(m=>f.id+'/'+m.naam)));
  for(const los of await fbAanroep(fb=>fb.lijstBijlagen(bedrijf))){
    if(bekend.has(los.factuurId+'/'+los.naam)) continue;
    const blob = await fbAanroep(fb=>fb.haalBijlage(bedrijf, los.factuurId, los.naam)).catch(()=>null);
    if(blob) erbij(pad('Bijlagen/Van verwijderde facturen', los.naam), blob);
    else ontbreekt.push(`Losse bijlage "${los.naam}"`);
  }

  const gemaaktOp = new Date().toISOString();
  erbij(ARCHIEF_GEGEVENS, JSON.stringify({ versie:1, bedrijf, naam, gemaaktOp, gebruikers, administratie:_administratie(ruw), bonnen, bijlagen, ontbreekt }));
  erbij('Lees mij.txt', '\ufeff' + [
    `Archief van ${naam}`, `Gemaakt op ${new Date(gemaaktOp).toLocaleString('nl-NL')}`, '',
    'Verkoopfacturen, Bonnen, Bijlagen: open een bestand om het te bekijken of te printen.',
    'Jaaroverzichten: omzet, kosten en BTW per jaar.',
    'Lijsten: alle boekingen, te openen met Excel.',
    'Reservekopie: hiermee zet je het bedrijf terug in YS Boekhouding. Verander niets aan het zipbestand.', '',
    `Inhoud: ${tellingen}, ${Object.keys(bonnen).length} bonnen, ${Object.keys(bijlagen).length} bijlagen.`, ...totalen, '',
    ...(ontbreekt.length ? ['LET OP, deze bestanden ontbreken:', ...ontbreekt.map(x=>'- '+x), ''] : []),
    ...(afwijkend.length ? ['LET OP, deze rekeningen sluiten niet aan op de boekingen:', ...afwijkend.map(a=>`- ${a.nummer} ${a.naam}: ${fmt(a.verschil)}`), ''] : []),
    'Bewaar dit bestand op twee plekken. De Belastingdienst vraagt om een administratie minstens 7 jaar te bewaren.',
  ].join('\r\n'));
  const zip = await maakZip(bestanden);
  // Meteen teruglezen en nog eens met de cloud vergelijken: pas dan is het een archief.
  if(!_zelfde((await _controleerArchief(zip, bedrijf)).administratie, ruw)) throw new Error('Het archief klopt niet. Probeer het opnieuw.');
  return { zip, ontbreekt };
}

// Leest een archief en vergelijkt het met de cloud. Gooit een fout met uitleg als het niet klopt; geeft anders de gegevens.
async function _leesArchief(zip){
  const bestanden = await leesZip(zip);
  const json = bestanden.get(ARCHIEF_GEGEVENS);
  const a = json && JSON.parse(await json.text());
  if(a?.versie!==1) throw new Error('Dit zipbestand is geen archief van YS Boekhouding.');
  if([...Object.values(a.bonnen), ...Object.values(a.bijlagen)].some(b=>!bestanden.has(b.pad))) throw new Error('In dit archief ontbreken bestanden.');
  return { ...a, bestanden };
}
async function _controleerArchief(zip, naam){
  const a = await _leesArchief(zip);
  if(a.bedrijf!==naam) throw new Error(`Dit is het archief van "${a.naam}", niet van "${getBedrijfWeergavenaam(naam)}".`);
  if(!_allesInArchief(a.administratie, await _haalRuw(naam))) throw new Error('Er is iets veranderd sinds dit archief is gemaakt. Open het bedrijf en maak een nieuw archief.');
  return a;
}

// ---- Knop "Archief" bij het open bedrijf ----
let _archiefBezig = false;
async function downloadArchief(){
  if(_archiefBezig || _loginRol!=='eigenaar' || !checkOnline()) return;
  _archiefBezig = true;
  const meld = t=>{ const el = document.getElementById('archief-knop'); if(el){ el.disabled = !!t; el.textContent = t ? 'Bezig: '+t : 'Archief downloaden'; } };
  try{
    meld('gegevens');
    const naam = DB.profiel?.naam || huidigBedrijf;
    const { zip, ontbreekt } = await _bouwArchief(meld);
    const url = URL.createObjectURL(zip);
    const a = document.createElement('a');
    a.href = url; a.download = `Archief ${naam.replace(/[\\/:*?"<>|]/g,'-')} ${today()}.zip`; a.click();
    setTimeout(()=>URL.revokeObjectURL(url), 60000);
    if(ontbreekt.length) toast(`Archief gedownload, maar ${ontbreekt.length} bestand(en) ontbreken. Welke dat zijn staat in "Lees mij".`,'warning',10000);
    else toast('Archief gedownload en gecontroleerd. Bewaar het op twee plekken.','success',7000);
  }catch(e){
    console.error('[archief]', e);
    toast('Archief maken mislukt. '+esc(e.message||''),'error',9000);
  }finally{ _archiefBezig = false; meld(''); }
}

// ---- Terugzetten ----
async function zetArchiefTerug(input){
  const bestand = input.files[0];
  input.value = '';
  if(!bestand || _archiefBezig || !checkOnline()) return;
  _archiefBezig = true;
  let begonnen = '';
  try{
    toast('Archief wordt gecontroleerd…','info');
    const a = await _leesArchief(bestand);
    const bestaat = getBedrijven().some(b=>b.toLowerCase()===a.bedrijf.toLowerCase());
    if(bestaat) throw new Error(`"${a.naam}" staat al in je lijst.`);
    if(!await bevestig(`"${a.naam}" terugzetten uit het archief van ${new Date(a.gemaaktOp).toLocaleDateString('nl-NL')}?\n\nDe gebruikers krijgen niet vanzelf weer toegang. Die voeg je zelf opnieuw toe.`,'Archief terugzetten','Terugzetten')) return;
    toast('Bezig met terugzetten. Laat dit scherm open.','info',8000);
    const adm = a.administratie;
    if((await _haalRuw(a.bedrijf)).data.main) throw new Error(`"${a.naam}" staat nog in de cloud.`);
    begonnen = a.bedrijf;
    for(const [id, b] of Object.entries(a.bonnen)){
      adm.uploads[id].bestandPad = `${a.bedrijf}/bonnen/${id}`;
      await fbAanroep(fb=>fb.zetBonTerug(a.bedrijf, id, a.bestanden.get(b.pad).slice(0, undefined, b.type)));
    }
    for(const [id, b] of Object.entries(a.bijlagen)){
      await idbSla(id, b.meta);
      await idbSla(id+'_data', await _blobNaarDataUrl(a.bestanden.get(b.pad).slice(0, undefined, b.meta.type||'')));
    }
    await fbAanroep(fb=>fb.zetBedrijfTerug(a.bedrijf, JSON.stringify(adm), JSON.stringify(DB.kassiers||[])));
    if(!_zelfde(adm, await _haalRuw(a.bedrijf))) throw new Error('De teruggezette gegevens zijn niet gelijk aan het archief.');
    saveBedrijven([...getBedrijven(), a.bedrijf]);
    saveBedrijfProfielNaam(a.bedrijf, a.naam);
    renderBedrijfList();
    toast(`"${esc(a.naam)}" staat weer in je lijst.`,'success',6000);
  }catch(e){
    console.error('[archief terugzetten]', e);
    // Half teruggezet is erger dan niet: ruim op wat dit terugzetten heeft neergezet.
    let rest = '';
    if(begonnen){
      const res = await fbAanroep(fb=>fb.verwijderBedrijfCloud(begonnen)).then(JSON.parse).catch(x=>{ console.error('[archief opruimen]', x); return {}; });
      if(!res.ok) rest = ` Er staat nog een deel in de cloud: ververs de pagina, verwijder "${begonnen}" met dit archief en probeer het opnieuw.`;
    }
    toast('Terugzetten mislukt. '+esc((e.message||'')+rest),'error',12000);
  }finally{ _archiefBezig = false; }
}

// ---- Bedrijf verwijderen (modal-bedrijf-weg) ----
let _weg = null; // { naam, leeg, archief, logins, toegang }
let _wegBezig = false;
// Voor _wisselBedrijfKern: tijdens het verwijderen mag er geen ander bedrijf open.
function bedrijfWegBezig(){
  if(_wegBezig) toast('Er wordt een bedrijf verwijderd. Wacht tot dat klaar is.','warning');
  return _wegBezig;
}

async function verwijderBedrijf(naam){
  if(bedrijfWegBezig()) return;
  if(naam===huidigBedrijf){ toast('Wissel eerst naar een ander bedrijf voor je dit verwijdert.','warning'); return; }
  if(_loginRol!=='eigenaar' || !checkOnline()) return;
  // Een save die nog onderweg is (bv. van dit bedrijf, van vóór de wissel) zou het na het verwijderen opnieuw
  // aanmaken: eerst alles wegschrijven. Ook een overzicht dat nog in de rij staat; begrensd, zonder netwerk blijft het hangen.
  await flushSave();
  if(_heeftOnbevestigdeSave()){ toast('Er staan nog wijzigingen die niet zijn opgeslagen. Probeer het zo opnieuw.','warning'); return; }
  await Promise.race([_overzichtKeten, new Promise(r=>setTimeout(r, 8000))]);
  let ruw;
  try{ ruw = await _haalRuw(naam); }
  catch(e){ console.error('[verwijderBedrijf]', e); toast('Bedrijf ophalen mislukt. Probeer het opnieuw.','error'); return; }
  if(naam===huidigBedrijf) return; // intussen geopend
  // Gebruikers die alleen dit bedrijf hebben: hun login gaat mee.
  const logins = (DB.kassiers||[]).filter(k=>k.email && k.email.toLowerCase()!==window._HOOFD_EIGENAAR && (k.bedrijven||[]).includes(naam) && !k.bedrijven.some(b=>b!==naam && getBedrijven().includes(b)));
  _weg = { naam, leeg:_isLeeg(ruw), archief:null, logins };
  const weergave = getBedrijfWeergavenaam(naam);
  document.getElementById('weg-titel').textContent = `"${weergave}" verwijderen`;
  document.getElementById('weg-archief').style.display = _weg.leeg ? 'none' : '';
  document.getElementById('weg-leeg').style.display = _weg.leeg ? '' : 'none';
  document.getElementById('weg-bestand').value = '';
  document.getElementById('weg-status').textContent = '';
  _toonWegOntbreekt();
  document.getElementById('weg-logins').textContent = logins.length
    ? `Deze login wordt ook verwijderd: ${logins.map(k=>`${k.naam} (${k.email})`).join(', ')}.` : 'Er wordt geen login van een klant verwijderd.';
  document.getElementById('weg-naam-label').textContent = `Typ "${weergave}" om te bevestigen`;
  document.getElementById('weg-naam').value = '';
  werkWegKnopBij();
  openModal('modal-bedrijf-weg');
}

// Zitten er bestanden niet in het archief, dan moet de eigenaar dat apart aanvinken.
function _toonWegOntbreekt(){
  document.getElementById('weg-ontbreekt').style.display = _weg.archief?.ontbreekt.length ? '' : 'none';
  document.getElementById('weg-ontbreekt-ok').checked = false;
}
function werkWegKnopBij(){
  const klopt = !!_weg && document.getElementById('weg-naam').value.trim()===getBedrijfWeergavenaam(_weg.naam).trim();
  const compleet = !!_weg?.leeg || (!!_weg?.archief && (!_weg.archief.ontbreekt.length || document.getElementById('weg-ontbreekt-ok').checked));
  document.getElementById('weg-knop').disabled = _wegBezig || !klopt || !compleet;
}

async function kiesWegArchief(input){
  const weg = _weg, status = document.getElementById('weg-status');
  if(_wegBezig) return;
  weg.archief = null;
  _toonWegOntbreekt();
  werkWegKnopBij();
  if(!input.files[0]){ status.textContent = ''; return; }
  status.textContent = 'Archief wordt gecontroleerd…';
  let tekst;
  try{
    const a = await _controleerArchief(input.files[0], weg.naam);
    if(weg!==_weg || _wegBezig) return;
    weg.archief = a;
    _toonWegOntbreekt();
    tekst = '✓ Het archief is compleet en gelijk aan de cloud.'
      + (a.ontbreekt.length ? ` Let op: ${a.ontbreekt.length} bestand(en) zitten er niet in: ${a.ontbreekt.join(', ')}.` : '');
  }catch(e){ console.error('[archief controleren]', e); tekst = '✕ '+(e.message||'Controleren mislukt. Probeer het opnieuw.'); }
  if(weg!==_weg) return;
  status.textContent = tekst;
  werkWegKnopBij();
}

async function voerBedrijfWegUit(){
  const weg = _weg, naam = weg?.naam, weergave = getBedrijfWeergavenaam(naam);
  if(!naam || _wegBezig || naam===huidigBedrijf || !checkOnline()) return;
  const knop = document.getElementById('weg-knop');
  _wegBezig = true;
  knop.disabled = true; knop.textContent = 'Bezig…';
  let nietsWeg = true; // zolang dat zo is, krijgt de klant bij een fout zijn toegang terug
  try{
    // Eerst de toegang dicht, zodat de klant niets meer kan insturen terwijl het bedrijf verdwijnt. Dan nog één keer
    // kijken of er sinds de controle niets is bijgekomen (bv. uren van de klant).
    weg.toegang = weg.toegang || await fbAanroep(fb=>fb.getGastenlijst(naam));
    await fbAanroep(fb=>fb.setGastenlijst(naam, '[]'));
    const ruw = await _haalRuw(naam);
    if(weg.leeg ? !_isLeeg(ruw) : !_allesInArchief(weg.archief.administratie, ruw)){
      weg.archief = null;
      _toonWegOntbreekt();
      throw new Error('Er is net iets veranderd bij dit bedrijf. Maak eerst een nieuw archief.');
    }
    // Eerst de cloud; pas als die helemaal gelukt is lokaal weghalen. Mislukt er iets, dan
    // blijft het bedrijf in de lijst zodat verwijderen opnieuw geprobeerd kan worden.
    nietsWeg = false;
    const res = JSON.parse(await fbAanroep(fb=>fb.verwijderBedrijfCloud(naam)) || '{}');
    if(!res.ok){
      const mislukt = res.mislukt||[];
      nietsWeg = !!res.nietsWeg;
      throw new Error(`Niet alles is verwijderd: ${mislukt.slice(0,5).join(', ')}${mislukt.length>5?` en nog ${mislukt.length-5}`:''}. Bewaar het archief goed en probeer het opnieuw.`);
    }
    await _ruimBedrijfLokaalOp(naam, weg.archief);
    const open = [];
    for(const k of weg.logins){
      try{ await fbAanroep(fb=>fb.verwijderKlantLogin(k.email)); }
      catch(e){ console.error('[verwijderKlantLogin]', e); open.push(k); }
    }
    // Uit de gebruikerslijst. Pas ná saveBedrijven: slaKassiersOpCloud schrijft naar alle bedrijven in de lijst en zou
    // het verwijderde bedrijf anders opnieuw aanmaken. Een login die bleef staan houdt zijn regel, dan kan het opnieuw.
    const klaar = weg.logins.filter(k=>!open.includes(k)).map(k=>k.id);
    const hadGebruikers = !!(DB.kassiers||[]).length;
    DB.kassiers = (DB.kassiers||[]).filter(k=>!klaar.includes(k.id))
      .map(k=>(k.bedrijven||[]).includes(naam) ? {...k, bedrijven:k.bedrijven.filter(b=>b!==naam)} : k);
    const lijstOk = !hadGebruikers || await slaKassiersOpCloud(); // was de lijst al leeg, dan nooit over een gevulde heen
    _verwijderdeAccounts.filter(m=>!(m.bedrijven||[]).some(b=>getBedrijven().includes(b))).forEach(m=>
      fbAanroep(fb=>fb.wisVerwijderdAccount(m.email)).catch(e=>console.warn('Melding opruimen mislukt:', e)));
    closeModal('modal-bedrijf-weg');
    _weg = null;
    renderBedrijfList();
    if(open.length) toast(`"${esc(weergave)}" is verwijderd, maar de login van ${esc(open.map(k=>k.naam).join(', '))} nog niet. Verwijder die bij Gebruikers.`,'warning',10000);
    else if(!lijstOk) toast(`"${esc(weergave)}" is verwijderd, maar de gebruikerslijst is niet bijgewerkt. Verwijder de klant nog bij Gebruikers.`,'warning',10000);
    else toast(`"${esc(weergave)}" is volledig verwijderd.`,'success',6000);
  }catch(e){
    console.error('[bedrijf verwijderen]', e);
    const open = nietsWeg && (!weg.toegang || await fbAanroep(fb=>fb.setGastenlijst(naam, weg.toegang)).then(()=>true, x=>{ console.error('[toegang terugzetten]', x); return false; }));
    document.getElementById('weg-status').textContent = '✕ '+(e.message||'Verwijderen mislukt. Probeer het opnieuw.')
      + (open ? '' : ' De klant kan nu niet bij dit bedrijf.');
  }finally{
    _wegBezig = false;
    knop.textContent = 'Definitief verwijderen';
    werkWegKnopBij();
  }
}

// Wat er op deze computer van het bedrijf staat: de kopie van de administratie, en de bijlagen die in het archief zitten.
async function _ruimBedrijfLokaalOp(naam, archief){
  localStorage.removeItem('ledger_'+naam.replace(/\s+/g,'_').toLowerCase());
  saveBedrijven(getBedrijven().filter(b=>b!==naam));
  try{
    for(const id of Object.keys(archief?.bijlagen||{})){ await idbVerwijder(id); await idbVerwijder(id+'_data'); }
  }catch(e){ console.warn('Bijlagen op deze computer opruimen mislukt:', e); }
}

// ---- Melding: een klant heeft zelf zijn account verwijderd (Cloud Function verwijderMijnAccount) ----
let _verwijderdeAccounts = [];
function luisterVerwijderdeAccounts(){
  if(_loginRol!=='eigenaar') return ()=>{};
  return window.FB.luisterVerwijderdeAccounts(lijst=>{ _verwijderdeAccounts = lijst; renderVerwijderdeAccounts(); });
}
function renderVerwijderdeAccounts(){
  const kaart = document.getElementById('dash-accounts-weg');
  if(!kaart) return;
  kaart.style.display = _verwijderdeAccounts.length ? '' : 'none';
  document.getElementById('dash-accounts-weg-lijst').innerHTML = _verwijderdeAccounts.map((m,i)=>`
    <div class="betaalmelding">
      <div>
        <strong>${esc(m.naam||m.email)}</strong>
        <div class="betaalmelding-sub">Heeft op ${esc(new Date(m.op).toLocaleDateString('nl-NL'))} het account verwijderd. De boekhouding van ${esc((m.bedrijven||[]).map(getBedrijfWeergavenaam).join(', '))} staat er nog.</div>
      </div>
      <div class="betaalmelding-knoppen">
        <button class="btn btn-secondary btn-sm" onclick="sluitVerwijderdAccount(${i})">Gezien</button>
        <button class="btn btn-primary btn-sm" onclick="openBedrijfModal()">Naar bedrijven</button>
      </div>
    </div>`).join('');
}
async function sluitVerwijderdAccount(i){
  const m = _verwijderdeAccounts[i];
  if(!m || !checkOnline()) return;
  try{
    // Een save die onderweg was toen de klant zijn account verwijderde, kan zijn naam hebben teruggezet. Is hij intussen
    // opnieuw toegevoegd, dan heeft hij weer toegang en blijft hij staan.
    await flushSave();
    if(_heeftOnbevestigdeSave()) throw new Error('Er staat nog een opslag open.');
    const toegang = JSON.parse(await fbAanroep(fb=>fb.getBedrijvenVoorKassier(m.email)));
    const over = (DB.kassiers||[]).filter(k=>String(k.email||'').toLowerCase()!==m.email);
    if(!toegang.exists && (DB.kassiers||[]).length){ // altijd naar elk bedrijf: hij kan in één ander bedrijf zijn teruggekomen
      DB.kassiers = over;
      if(!await slaKassiersOpCloud()) return; // de melding blijft staan
    }
    await fbAanroep(fb=>fb.wisVerwijderdAccount(m.email));
  }catch(e){ console.error('[sluitVerwijderdAccount]', e); toast('Dat lukte niet. Probeer het opnieuw.','error'); }
}
