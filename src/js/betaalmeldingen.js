// ===== BETAALMELDINGEN =====
// Een klant meldt in de kassier-app dat een factuur betaald is (Cloud Function meldBetaling).
// Dat boekt niets: de eigenaar bevestigt op het dashboard en pas dan loopt de boeking, via
// zetFactuurBetaald(). Eén document per factuur in bedrijven/{b}/betaalmeldingen, buiten
// save() en buiten DB. Staat de factuur op betaald (bevestigd of via de bank gekoppeld),
// dan is de melding afgehandeld.
let _betaalmeldingen = [];

// Start de live-verbinding; geeft de stopfunctie terug (aangeroepen vanuit loadCloud).
function luisterBetaalmeldingen(bedrijf){
  _betaalmeldingen = [];
  const stop = window.FB.luisterBetaalmeldingen(bedrijf, lijst=>{
    _betaalmeldingen = lijst;
    if(_loginRol === 'kassier'){
      if(document.getElementById('mob-page-facturen')?.classList.contains('active')) _renderMobFacturenIntern();
    } else {
      renderBetaalmeldingen();
      renderFacturen('verkoop');
    }
  });
  return ()=>{ stop(); _betaalmeldingen = []; };
}

function _betaalmeldingVan(factuurId){
  return _betaalmeldingen.find(m=>m.factuurId===factuurId) || null;
}

// ---- Eigenaar: lijst op het dashboard ----
function renderBetaalmeldingen(){
  const kaart = document.getElementById('dash-betaalmeldingen');
  if(!kaart) return;
  const open = _betaalmeldingen
    .map(m=>({ m, f:DB.verkoop.find(f=>f.id===m.factuurId) }))
    .filter(({m,f})=>m.status==='open' && f && f.status!=='betaald')
    .sort((a,b)=>a.m.op.localeCompare(b.m.op));
  kaart.style.display = open.length ? '' : 'none';
  document.getElementById('dash-betaalmeldingen-lijst').innerHTML = open.map(({m,f})=>`
    <div class="betaalmelding">
      <div>
        <strong>${esc(f.nummer||'')}</strong> ${esc(f.klant||'')}
        <div class="betaalmelding-sub">Gemeld door ${esc(m.doorNaam)} op ${esc(_mobKorteDatum(m.datum))}</div>
      </div>
      <strong class="mono nowrap">${fmt(f.totaalIncl||0)}</strong>
      <div class="betaalmelding-knoppen">
        <button class="btn btn-secondary btn-sm" onclick="wijsBetaalmeldingAf('${f.id}')">Afwijzen</button>
        <button class="btn btn-primary btn-sm" onclick="bevestigBetaalmelding('${f.id}')">Bevestigen</button>
      </div>
    </div>`).join('');
}

// Vraag om bevestiging en kijk daarna in de cloud of de melding er nog staat: de klant kan
// hem net ingetrokken hebben, of de eigenaar heeft intussen van bedrijf gewisseld.
async function _vraagBetaalmelding(factuurId, tekst, titel, knop){
  if(!checkOnline()) return null;
  const f = DB.verkoop.find(x=>x.id===factuurId);
  if(!f) return null;
  const bedrijf = huidigBedrijf;
  if(!await bevestig(tekst(f), titel, knop)) return null;
  const m = await fbAanroep(fb=>fb.haalBetaalmelding(bedrijf, factuurId));
  if(bedrijf !== huidigBedrijf) return null;
  if(!m || m.status !== 'open'){ toast('Deze melding is intussen ingetrokken of verwerkt.','warning'); return null; }
  return { m, bedrijf };
}

async function bevestigBetaalmelding(factuurId){
  try{
    const res = await _vraagBetaalmelding(factuurId, f=>
      `Staat ${fmt(f.totaalIncl)} van ${f.klant||'de klant'} (factuur ${f.nummer||''}) op de bank? `
      + 'De factuur gaat op betaald en het bedrag wordt geboekt van Debiteuren naar de bank. '
      + 'Heb je de bankregel al geïmporteerd? Kies dan Annuleren en koppel de factuur bij Bank.',
      'Betaling bevestigen', 'Ja, boeken');
    if(res) zetFactuurBetaald('verkoop', factuurId, res.m.datum);
  }catch(e){
    console.error('[bevestigBetaalmelding]', e);
    toast('Bevestigen mislukt. Controleer je internet en probeer het opnieuw.','error');
  }
}

async function wijsBetaalmeldingAf(factuurId){
  try{
    const res = await _vraagBetaalmelding(factuurId, f=>
      `Betaalmelding voor factuur ${f.nummer||''} afwijzen? De factuur blijft open staan en de klant ziet dat het geld niet binnen is.`,
      'Melding afwijzen', 'Afwijzen');
    if(!res) return;
    await fbAanroep(fb=>fb.wijsBetaalmeldingAf(res.bedrijf, factuurId));
    toast('Melding afgewezen. De factuur blijft open staan.','info');
  }catch(e){
    console.error('[wijsBetaalmeldingAf]', e);
    toast('Afwijzen mislukt. Controleer je internet en probeer het opnieuw.','error');
  }
}

// Na een bevestigde save van de eigenaar (_kickSave): meldingen weghalen waarvan de factuur nu
// betaald is. Pas dan, want een geblokkeerde of mislukte save mag de melding niet kosten; en
// zonder opruimen zou de melding terugkomen als de betaling later wordt teruggedraaid.
function ruimBetaalmeldingenOp(bedrijf){
  if(_loginRol !== 'eigenaar' || bedrijf !== huidigBedrijf) return;
  _betaalmeldingen
    .filter(m=>DB.verkoop.some(f=>f.id===m.factuurId && f.status==='betaald'))
    .forEach(m=>fbAanroep(fb=>fb.verwijderBetaalmelding(bedrijf, m.factuurId))
      .catch(e=>console.warn('Betaalmelding opruimen mislukt:', e)));
}

// ---- Klant: melden en intrekken vanaf de telefoon ----
async function _mobBetaalmelding(factuurId, {vraag, titel, knop, actie, klaar}){
  if(!checkOnline()) return;
  const f = (DB.verkoop||[]).find(x=>x.id===factuurId);
  if(!f){ toast('Factuur niet gevonden. Ververs de lijst.','error'); return; }
  const bedrijf = huidigBedrijf;
  if(!await bevestig(vraag(f), titel, knop)) return;
  try{
    await fbAanroep(fb=>fb[actie](bedrijf, factuurId));
    toast(klaar, 'success', 5000);
  }catch(e){
    console.warn('['+actie+']', e);
    toast(e.message || 'Dat is niet gelukt. Probeer het opnieuw.','error',7000);
  }
  // Ook na een weigering vers ophalen: die komt meestal doordat dit scherm achterloopt.
  if(bedrijf === huidigBedrijf) renderMobFacturen();
}

function mobMeldBetaling(id){
  return _mobBetaalmelding(id, {
    vraag: f=>`Is factuur ${f.nummer||''} van ${f.klant||'onbekend'} (${fmt(f.totaalIncl||0)}) betaald? Je boekhouder controleert de betaling en zet de factuur daarna op betaald.`,
    titel: 'Betaling melden', knop: 'Ja, melden',
    actie: 'meldBetaling', klaar: 'Betaling gemeld. Je boekhouder controleert hem.',
  });
}

function mobTrekBetalingIn(id){
  return _mobBetaalmelding(id, {
    vraag: f=>`Melding voor factuur ${f.nummer||''} intrekken?`,
    titel: 'Melding intrekken', knop: 'Intrekken',
    actie: 'trekBetaalmeldingIn', klaar: 'Melding ingetrokken.',
  });
}
