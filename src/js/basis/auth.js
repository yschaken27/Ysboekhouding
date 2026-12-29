// ===== LOGIN SYSTEEM =====
// PIN standaard '1234' voor kassier — eigenaar heeft geen PIN nodig
// Rol en actieve gebruiker worden gezet bij login via email + wachtwoord.
let _loginRol = null; // 'eigenaar' of 'kassier'
let _actieveKassier = null;
let _toegankelijkeRol = null;
// De bedrijven uit de laatste bedrijfskiezer — de kassier-app toont alleen een
// wisselknop als dit er meer dan één zijn (mobToonBedrijfInHeader, activa.js).
let _kiezerBedrijven = [];
// Telt sessies: uitloggen() hoogt hem op. Een kiesBedrijfNaLogin die tijdens zijn awaits
// een uitlog meemaakte, stopt daarop — anders opende hij de app zonder sessie (als eigenaar).
let _sessieNr = 0;

// Dedupliceert een kassier-array op e-mailadres (laatste entry wint bij duplicaat-id).
// Voorkomt dat dezelfde persoon met twee verschillende `id`s in de lijst belandt
// als gevolg van een race-condition bij het parallel laden van meerdere bedrijven.
function _dedupKassiers(lijst){
  const map = {};
  (lijst||[]).forEach(k=>{
    const sleutel = String(k.email||k.id||'').toLowerCase();
    if(!sleutel) return;
    // Bewaar de entry met de meeste modules/bedrijven als er al één bestaat
    if(!map[sleutel]) map[sleutel] = k;
    else {
      const bestaand = map[sleutel];
      const nieuwer = (k.bedrijven||[]).length >= (bestaand.bedrijven||[]).length;
      if(nieuwer) map[sleutel] = k;
    }
  });
  return Object.values(map);
}

// Vul _actieveKassier aan met de volledige gegevens uit DB.kassiers
// (modules, bedrijven). Wordt herkend op e-mailadres.
// DB.kassiers laadt async, dus deze functie wordt op meerdere momenten aangeroepen.
function verrijkActieveKassier(){
  if(_loginRol !== 'kassier' || !_actieveKassier) return false;
  // Gebruik altijd .email als primaire sleutel — na de eerste verrijking is .naam
  // de weergavenaam (bijv. "Jan"), niet het e-mailadres. Zonder .email fallback
  // mislukt elke volgende verrijking en worden module-updates nooit doorgevoerd.
  const email = String(_actieveKassier.email || _actieveKassier.naam || '').toLowerCase();
  const k = (DB.kassiers||[]).find(x=>String(x.email||'').toLowerCase()===email);
  if(!k) return false;
  _actieveKassier = {
    naam: k.naam || _actieveKassier.naam,
    email: k.email || email,
    bedrijven: k.bedrijven || _actieveKassier.bedrijven || [],
    modules: k.modules || ['dashboard','kassa','uploads'],
  };
  return true;
}

async function laadKassiersVoorLogin(){
  // Laad kassiers van ALLE bekende bedrijven — in een VERSE lijst, los van wat
  // er nog in DB.kassiers zit (localStorage). Firebase is de waarheid: een
  // gebruiker die op een ander apparaat verwijderd is staat in geen enkel
  // bedrijfsdocument meer en mag hier dus niet uit oude lokale data herleven.
  // Fallback naar lokale cache alleen als Firebase onbereikbaar is.
  const bedrijven = getBedrijven();
  let firebaseGelukt = false;
  const versLijst = [];
  const promises = bedrijven.map(b=>
    fbAanroep(fb=>fb.laadAlles(b)).then(json=>{
      try{
        const d = JSON.parse(json||'{}');
        // Geslaagde ophaling = Firebase bereikbaar, ook als de lijst leeg is.
        // (Een lege lijst betekent: alle kassiers van dit bedrijf zijn verwijderd.)
        firebaseGelukt = true;
        if(Array.isArray(d.kassiers)){
          // Kassiers van meerdere bedrijven samenvoegen, per id.
          d.kassiers.forEach(k=>{
            const idx = versLijst.findIndex(x=>x.id===k.id);
            if(idx === -1) versLijst.push(k);
            else versLijst[idx] = k;
          });
        }
        if(Array.isArray(d.kassalijsten)){
          if(!DB.kassalijsten) DB.kassalijsten = [];
          d.kassalijsten.forEach(kl=>{
            const idx = DB.kassalijsten.findIndex(x=>x.id===kl.id);
            if(idx === -1) DB.kassalijsten.push(kl);
            else DB.kassalijsten[idx] = kl;
          });
        }
      }catch(e){}
    }).catch(()=>{})
  );
  await Promise.all(promises);
  if(firebaseGelukt){
    // Firebase wint: vervang de hele lijst (dedup op e-mail tegen dubbele ids).
    // Cache ook bijwerken als de lijst leeg is — leeg is dan de waarheid.
    DB.kassiers = _dedupKassiers(versLijst);
    try{ localStorage.setItem('ledger_kassiers_cache', JSON.stringify(DB.kassiers)); }catch(e){}
  }
  // Fallback: lokale cache ALLEEN als Firebase onbereikbaar was.
  // Niet als Firebase met succes een lege lijst gaf — dan is leeg de waarheid.
  if(!firebaseGelukt && !(DB.kassiers||[]).length){
    try{
      const cached = JSON.parse(localStorage.getItem('ledger_kassiers_cache')||'[]');
      if(cached.length){
        DB.kassiers = cached;
        console.log('[Login] Firebase offline — kassiers uit lokale cache geladen:', cached.length);
      }
    }catch(e){}
  }
}

// Laad profielnamen van alle bedrijven uit Firebase en cache ze lokaal
// Zodat kassier op elk device op profielnaam kan inloggen
async function laadBedrijfNamenUitFirebase(){
  const bedrijven = getBedrijven();
  await Promise.all(bedrijven.map(b=>
    fbAanroep(fb=>fb.laadAlles(b)).then(json=>{
      try{
        const d = JSON.parse(json||'{}');
        if(d.profiel?.naam){
          saveBedrijfProfielNaam(b, d.profiel.naam);
        }
      }catch(e){}
    }).catch(()=>{})
  ));
}

async function syncBedrijvenVanuitFirebase(){
  // Firebase is de ENIGE bron van waarheid voor de bedrijvenlijst.
  // localStorage is uitsluitend een noodcache voor als Firebase tijdelijk
  // onbereikbaar is — het mag NOOIT bepalen welke bedrijven bestaan.
  try{
    const json = await fbAanroep(fb=>fb.getBedrijvenLijst());
    const firebaseBedrijven = JSON.parse(json||'[]');
    // 'Persoonlijk' is een vast lokaal bedrijf dat altijd bestaat.
    const lijst = [...new Set(['Persoonlijk', ...firebaseBedrijven])];
    // Firebase is leidend: de lijst is exact wat Firebase teruggeeft
    // (plus 'Persoonlijk'). Verwijderde bedrijven worden NIET teruggehaald
    // uit localStorage. We overschrijven de cache met deze actuele lijst.
    window._bedrijvenLijst = lijst;
    localStorage.setItem('ledger_bedrijven', JSON.stringify(lijst));
    console.log('[Bedrijven] Gesynchroniseerd vanuit Firebase:', firebaseBedrijven.join(', '));
  }catch(e){
    // Firebase niet bereikbaar — val terug op localStorage cache.
    console.warn('[Bedrijven] Firebase sync mislukt, gebruik lokale cache:', e);
    const cached = JSON.parse(localStorage.getItem('ledger_bedrijven')||'["Persoonlijk"]');
    window._bedrijvenLijst = cached;
  }
}

// ============================================================
// Na inloggen: bepaal bedrijven en toon kiezer
// ============================================================

// Toon een specifieke login-stap, verberg de rest.
function _toonLoginStap(id){
  ['login-stap-rol','login-stap-bedrijf-kiezer','login-stap-bevestigen','login-stap-wachtwoord'].forEach(function(s){
    var el = document.getElementById(s);
    if(el) el.style.display = (s === id) ? 'block' : 'none';
  });
}

// Welke bedrijven mag dit e-mailadres zien, en in welke rol?
// Hoofdeigenaar ziet alles als eigenaar. Anders: kassier bij de bedrijven
// waar zijn e-mail op de gastenlijst (toegang/lijst) staat.
async function _bepaalToegankelijkeBedrijven(email){
  email = (email||'').trim().toLowerCase();
  const isEigenaar = email === (window._HOOFD_EIGENAAR||'').toLowerCase();

  // Zorg dat we de actuele bedrijvenlijst hebben.
  try{ await syncBedrijvenVanuitFirebase(); }catch(e){}
  const alle = getBedrijven();

  if(isEigenaar){
    return { rol:'eigenaar', bedrijven: alle };
  }

  // Kassier: primaire bron is bedrijven_toegang/{email} — dit document wordt
  // altijd bijgewerkt door syncToegangVoorEmail(), ook als de eigenaar een ander
  // bedrijf bekijkt. Hierdoor werken toevoegen én verwijderen van bedrijven correct.
  // Fallback: DB.kassiers — geladen bij initLogin, kan stale zijn als kassierdata
  // is opgeslagen in een ander bedrijf dan 'Persoonlijk'.
  try{
    const json = await fbAanroep(fb=>fb.getBedrijvenVoorKassier(email));
    const result = JSON.parse(json||'{"exists":false,"bedrijven":[]}');
    const lijst = Array.isArray(result.bedrijven) ? result.bedrijven : (Array.isArray(result) ? result : []);
    const docBestaat = result.exists !== undefined ? result.exists : lijst.length > 0;
    if(lijst.length){
      console.log('[Login] Bedrijven uit bedrijven_toegang:', lijst.join(', '));
      return { rol:'kassier', bedrijven: lijst };
    }
    if(docBestaat && !lijst.length){
      // Doc bestaat maar bedrijven is leeg = kassier is verwijderd door eigenaar
      console.warn('[Login] Kassier is gedeactiveerd (bedrijven_toegang leeg):', email);
      return { rol:'kassier', bedrijven: [] };
    }
  }catch(e){ console.warn('[Login] bedrijven_toegang ophalen mislukt:', e); }

  // Fallback op DB.kassiers (alleen als bedrijven_toegang nog niet bestaat = nieuw account)
  const kassierRecord = (DB.kassiers||[]).find(k=>
    String(k.email||'').trim().toLowerCase() === email
  );
  if(kassierRecord && Array.isArray(kassierRecord.bedrijven) && kassierRecord.bedrijven.length){
    console.log('[Login] Bedrijven uit DB.kassiers (fallback):', kassierRecord.bedrijven.join(', '));
    return { rol:'kassier', bedrijven: kassierRecord.bedrijven };
  }

  console.warn('[Login] Geen bedrijven gevonden voor kassier:', email);
  return { rol:'kassier', bedrijven: [] };
}

// Bouw de bedrijfskiezer op na succesvol inloggen.
// opties.enkelDirectOpenen: bij precies één bedrijf meteen openen (sessieherstel na
// herladen, kassier.js). Na handmatig inloggen blijft de kiezer altijd staan.
async function toonBedrijfsKiezer(email, opties){
  _toegankelijkeRol = null;
  // Eerst weg; pas na het laden weer tonen als er een sessie is (anders kon hij blijven
  // staan na uitloggen en de overlay sluiten zonder login).
  const terugBtn = document.getElementById('login-bedrijf-kiezer-terug');
  if(terugBtn) terugBtn.style.display = 'none';
  const sub = document.getElementById('login-bedrijf-kiezer-sub');
  const lijstEl = document.getElementById('login-bedrijf-kiezer-lijst');
  const leegEl = document.getElementById('login-bedrijf-kiezer-leeg');
  if(lijstEl) lijstEl.innerHTML = '<div style="color:var(--text-mid);font-size:13px;">Bedrijven laden…</div>';
  if(leegEl) leegEl.style.display = 'none';
  _toonLoginStap('login-stap-bedrijf-kiezer');

  const res = await _bepaalToegankelijkeBedrijven(email);
  if(!_nogIngelogdAls(email)) return;
  _toegankelijkeRol = res.rol;
  _kiezerBedrijven = res.bedrijven.slice();
  // Geopend vanuit de app (al ingelogd): terug kunnen zonder te wisselen.
  if(terugBtn) terugBtn.style.display = _loginRol ? '' : 'none';

  // Laad profielnamen voor bedrijven die nog niet in de map staan
  // (kassiers kunnen niet de volledige bedrijvenlijst ophalen, dus dit
  // doet het alsnog voor hun specifieke bedrijven)
  const namen = getBedrijfProfielNamen();
  const ontbrekende = res.bedrijven.filter(b => !namen[b]);
  if(ontbrekende.length){
    await Promise.all(ontbrekende.map(b=>
      fbAanroep(fb=>fb.laadAlles(b)).then(json=>{
        try{
          const d = JSON.parse(json||'{}');
          if(d.profiel?.naam) saveBedrijfProfielNaam(b, d.profiel.naam);
        }catch(e){}
      }).catch(()=>{})
    ));
  }

  if(!_nogIngelogdAls(email)) return;
  if(sub){
    sub.textContent = res.rol === 'eigenaar'
      ? 'Je bent ingelogd als eigenaar. Kies welke administratie je wilt openen.'
      : 'Welkom! Kies het bedrijf dat je wilt openen.';
  }

  if(!res.bedrijven.length){
    if(lijstEl) lijstEl.innerHTML = '';
    if(leegEl){
      leegEl.style.display = 'block';
      leegEl.textContent = res.rol === 'kassier'
        ? 'Je e-mailadres staat nog bij geen enkel bedrijf op de toegangslijst. Vraag de eigenaar om je toe te voegen.'
        : 'Er zijn nog geen bedrijven.';
    }
    return;
  }

  if(lijstEl){
    lijstEl.innerHTML = res.bedrijven.map(function(b){
      const weergave = (namen[b]||b);
      const veilig = b.replace(/'/g, "\\'");
      return '<button onclick="kiesBedrijfNaLogin(\'' + veilig + '\')" class="btn btn-secondary" '
        + 'style="padding:16px;font-size:16px;border-radius:10px;text-align:left;">🏢 ' + weergave + '</button>';
    }).join('');
  }
  // De knop hierboven blijft als terugval staan mocht openen mislukken.
  if(opties && opties.enkelDirectOpenen && res.bedrijven.length === 1){
    kiesBedrijfNaLogin(res.bedrijven[0]).catch(e=>console.warn('Automatisch openen mislukt:', e));
  }
}

// Kassier-app: de bedrijfskiezer openen om van bedrijf te wisselen (tik op de bedrijfsnaam).
function mobKiesAnderBedrijf(){
  const email = window.FBAuth && FBAuth.currentEmail && FBAuth.currentEmail();
  if(!email || !_loginRol) return;
  const overlay = document.getElementById('login-overlay');
  if(overlay) overlay.style.display = 'flex';
  toonBedrijfsKiezer(String(email).toLowerCase());
}
// Kiezer dicht zonder te wisselen; _toegankelijkeRol terug (toonBedrijfsKiezer leegt hem even).
function sluitBedrijfsKiezer(){
  if(!_loginRol) return; // zonder sessie blijft de kiezer staan
  const overlay = document.getElementById('login-overlay');
  if(overlay) overlay.style.display = 'none';
  if(_loginRol) _toegankelijkeRol = _loginRol;
}

// De gebruiker koos een bedrijf in de kiezer → log werkelijk in.
// Eén tegelijk: bij automatisch openen (sessieherstel) staat de knop al in beeld
// tijdens de awaits; een klik erop startte anders een tweede load() en dubbele toast.
let _bezigMetOpenen = false;
async function kiesBedrijfNaLogin(bedrijf){
  if(_bezigMetOpenen) return;
  _bezigMetOpenen = true;
  try{ await _kiesBedrijfNaLoginKern(bedrijf); }
  finally{ _bezigMetOpenen = false; }
}
// Hergebruikt dezelfde "ingelogd"-stappen als de oude PIN-flow.
async function _kiesBedrijfNaLoginKern(bedrijf){
  // Al ingelogd = wisselen vanuit de kassier-app (mobKiesAnderBedrijf). Hetzelfde bedrijf:
  // alleen de kiezer dicht — nog een load() zou een tweede cloud-listener starten. Een ander
  // bedrijf: eerst het huidige veilig verlaten (opslaan, listeners stoppen, DB leeg; #15).
  const wissel = !!_loginRol;
  const sessie = _sessieNr;
  if(wissel){
    if(bedrijf === huidigBedrijf){ sluitBedrijfsKiezer(); return; }
    const verlaten = await _verlaatHuidigBedrijf();
    if(!verlaten || sessie !== _sessieNr) return;
    DB.kassiers = verlaten.kassiers;
  }
  // Bij wisselen blijft de rol die van de sessie (de kiezer zet _toegankelijkeRol even op null).
  const rol = wissel ? _loginRol : (_toegankelijkeRol || 'eigenaar');
  _loginRol = (rol === 'kassier') ? 'kassier' : 'eigenaar';

  if(_loginRol === 'kassier'){
    const email = (window.FBAuth && FBAuth.currentEmail && FBAuth.currentEmail()) || 'Gebruiker';
    // .email meteen vullen, niet pas bij verrijkActieveKassier(): het is de sleutel
    // waarop een betaalmelding aan een medewerker gekoppeld wordt (en waarop de
    // terugdraai-knop bepaalt of dit zijn eigen melding is). Staat de gebruiker
    // nog niet in DB.kassiers, dan blijft dat veld anders leeg.
    _actieveKassier = { naam: email, email: String(email).toLowerCase(), bedrijven: [bedrijf] };
  } else {
    _actieveKassier = null;
  }

  // Wissel naar het gekozen bedrijf en laad de data.
  if(bedrijf !== huidigBedrijf){
    huidigBedrijf = bedrijf;
    try{ localStorage.setItem('ledger_actief_bedrijf', bedrijf); }catch(e){}
    // Profiel hoort bij het vorige bedrijf. Een cache-blob zonder profiel (of geen cache)
    // liet het anders staan, en mislukt laadAlles hieronder, dan schreef een save() het
    // naar dit bedrijf. Leeg tot de cloud het vult (_versProfiel of de #23-guard).
    DB.profiel = {};
  }
  // Laad bedrijfsdata en gebruik het resultaat meteen om DB te vullen —
  // zodat verrijkActieveKassier() direct de modules kan lezen,
  // ook al is de async Firestore listener (loadCloud) nog niet gevuurd.
  // Laad verse bedrijfsdata en sla op NADAT load() klaar is.
  // load() roept loadLokaal() aan die DB overschrijft vanuit localStorage —
  // als we de verse Firebase-data er vóór zetten, verdwijnt die weer.
  let _versKassiers = null, _versProfiel = null;
  try{
    const json = await fbAanroep(fb=>fb.laadAlles(bedrijf));
    const d = JSON.parse(json||'{}');
    if(Array.isArray(d.kassiers)) _versKassiers = d.kassiers;
    if(d.profiel && Object.keys(d.profiel).length) _versProfiel = d.profiel;
  }catch(e){}
  // load() tekent de pagina's; wacht tot hun HTML er is (ui.js). Mislukt het laden,
  // dan toch door — inloggen mag daar niet op vastlopen.
  try{ await window._paginasKlaar; }catch(e){ console.warn('Pagina\'s laden mislukt:', e); }
  if(sessie !== _sessieNr) return; // tijdens het laden uitgelogd: niets openen
  load();
  // Firebase wint: het bedrijfsdocument bevat per design de VOLLEDIGE
  // gebruikerslijst (slaKassiersOpCloud schrijft naar alle bedrijven), dus
  // die vervangt hier alles wat load() uit localStorage haalde. Mergen met
  // lokale data liet elders verwijderde gebruikers herleven. Alleen als
  // Firebase onbereikbaar was (_versKassiers null) blijft de lokale lijst
  // staan als offline-fallback.
  if(_versKassiers){
    DB.kassiers = _dedupKassiers(_versKassiers);
    try{ localStorage.setItem('ledger_kassiers_cache', JSON.stringify(DB.kassiers)); }catch(e){}
  }
  if(_versProfiel)  DB.profiel  = _versProfiel;

  // Vul de kassier-gegevens aan (modules) uit de zojuist geladen data.
  verrijkActieveKassier();

  stopLoginSyncInterval();
  document.getElementById('login-overlay').style.display = 'none';
  pasNavAanRol();

  if(_loginRol === 'kassier'){
    const badge = document.getElementById('kassier-naam-badge');
    if(badge) badge.textContent = '👤 ' + _actieveKassier.naam;
    toast(wissel ? 'Je zit nu in ' + getBedrijfWeergavenaam(bedrijf) : 'Welkom 👋','success');
  } else {
    toast('Ingelogd als eigenaar 🔑','success');
  }
}


async function inloggen(){
  const emailInp = document.getElementById('login-email');
  const wachtwoordInp = document.getElementById('login-wachtwoord');
  const status = document.getElementById('login-status');
  const email = (emailInp && emailInp.value || '').trim().toLowerCase();
  const wachtwoord = wachtwoordInp && wachtwoordInp.value || '';
  function toon(tekst, kleur){
    if(!status) return;
    status.style.display = 'block';
    status.style.color = kleur;
    status.textContent = tekst;
  }
  if(!email || email.indexOf('@') < 0){
    toon('Vul een geldig e-mailadres in.', '#dc2626');
    return;
  }
  if(!wachtwoord){
    toon('Vul je wachtwoord in.', '#dc2626');
    return;
  }
  toon('Bezig met inloggen…', 'var(--text-mid)');
  try{
    const ingelogdAls = await FBAuth.inloggenMetWachtwoord(email, wachtwoord);
    toon('', '');
    status.style.display = 'none';
    naInloggen(ingelogdAls);
  }catch(err){
    console.warn('Inloggen mislukt:', err);
    const code = err && err.code;
    let msg = 'Inloggen mislukt: ' + (err && err.message ? err.message : 'onbekende fout');
    if(code === 'auth/wrong-password' || code === 'auth/invalid-credential') msg = 'Onjuist wachtwoord. Probeer opnieuw of reset je wachtwoord.';
    if(code === 'auth/user-not-found') msg = 'Geen account gevonden met dit e-mailadres.';
    if(code === 'auth/too-many-requests') msg = 'Te veel pogingen. Probeer het later opnieuw.';
    toon(msg, '#dc2626');
  }
}
function wachtwoordVergeten(){
  const emailInp = document.getElementById('login-email');
  const email = (emailInp && emailInp.value || '').trim().toLowerCase();
  const status = document.getElementById('login-status');
  function toon(tekst, kleur){
    if(!status) return;
    status.style.display = 'block';
    status.style.color = kleur;
    status.textContent = tekst;
  }
  if(!email || email.indexOf('@') < 0){
    toon('Vul eerst je e-mailadres in.', '#dc2626');
    return;
  }
  FBAuth.wachtwoordResetten(email)
    .then(()=>{
      toon('Reset-mail verstuurd naar ' + email + '. Check je inbox (ook spam).', '#16a34a');
      if(typeof toast === 'function') toast('Reset-mail verstuurd naar ' + email, 'success');
    })
    .catch(err=>{
      const msg = (err && err.message ? err.message : String(err));
      toon('Kon de reset-mail niet versturen: ' + msg, '#dc2626');
      if(typeof toast === 'function') toast('Reset-mail mislukt: ' + msg, 'error');
    });
}

// ===== E-MAIL BEVESTIGEN EN WACHTWOORD KIEZEN =====
function _loginMelding(id, tekst, kleur){
  const el = document.getElementById(id);
  if(!el) return;
  el.style.display = tekst ? 'block' : 'none';
  el.style.color = kleur || 'var(--text-mid)';
  el.textContent = tekst || '';
}

// Elke login (ook sessieherstel) loopt hierlangs. Niet bevestigd → eerst het
// bevestigscherm, anders meteen de bedrijfskiezer.
let _naInloggenOpties = null;
// Is dit na het wachten nog dezelfde login? Uitgelogd (of sessie verlopen, bv. omdat
// elders een nieuw wachtwoord is gekozen) → inlogscherm. Ander account → niets doen,
// dat account tekent zijn eigen scherm.
function _nogIngelogdAls(email){
  const nu = FBAuth.currentEmail();
  if(nu && nu === email) return true;
  if(!nu){
    _toonLoginStap('login-stap-rol');
    _loginMelding('login-status', 'Je bent uitgelogd. Log opnieuw in.');
  }
  return false;
}
async function naInloggen(email, opties){
  _naInloggenOpties = opties || null;
  const bevestigd = await FBAuth.isBevestigd();
  if(!_nogIngelogdAls(email)) return;
  if(bevestigd) return toonBedrijfsKiezer(email, opties);
  document.getElementById('login-bevestig-email').textContent = email;
  document.getElementById('login-bevestig-klaar').style.display = 'none';
  const stuur = document.getElementById('login-bevestig-stuur');
  stuur.textContent = 'Stuur bevestigingsmail';
  stuur.className = 'btn btn-primary';
  _loginMelding('login-bevestig-status', '');
  _toonLoginStap('login-stap-bevestigen');
}
async function stuurBevestigingsmail(){
  if(!_nogIngelogdAls(document.getElementById('login-bevestig-email').textContent)) return;
  _loginMelding('login-bevestig-status', 'Mail versturen…');
  try{
    await FBAuth.stuurBevestiging();
    _loginMelding('login-bevestig-status', 'Mail verstuurd. Klik op de link in die mail (kijk ook bij spam) en kom dan hier terug.', '#16a34a');
    document.getElementById('login-bevestig-klaar').style.display = '';
    const stuur = document.getElementById('login-bevestig-stuur');
    stuur.textContent = 'Mail opnieuw sturen';
    stuur.className = 'btn btn-secondary';
  }catch(e){
    console.warn('Bevestigingsmail mislukt:', e);
    _loginMelding('login-bevestig-status', e.code === 'auth/too-many-requests'
      ? 'Er is net al een mail verstuurd. Wacht een paar minuten en probeer het opnieuw.'
      : 'Mail versturen lukt niet. Controleer je internet en probeer het opnieuw.', '#dc2626');
  }
}
async function controleerBevestiging(){
  _loginMelding('login-bevestig-status', 'Controleren…');
  const email = document.getElementById('login-bevestig-email').textContent;
  const bevestigd = await FBAuth.isBevestigd();
  if(!_nogIngelogdAls(email)) return;
  if(!bevestigd){
    _loginMelding('login-bevestig-status', 'Je e-mailadres is nog niet bevestigd. Klik eerst op de link in de mail.', '#dc2626');
    return;
  }
  toonBedrijfsKiezer(email, _naInloggenOpties);
}
function bevestigLater(){
  const email = document.getElementById('login-bevestig-email').textContent;
  if(_nogIngelogdAls(email)) toonBedrijfsKiezer(email, _naInloggenOpties);
}

// Opent iemand een link uit een mail van Firebase (?mode=…&oobCode=…)? Dan tonen we
// het bijbehorende scherm in plaats van de sessie te herstellen. Geeft true als dat zo is.
let _wachtwoordLink = null; // {code, email}
function behandelMailLink(){
  const url = new URL(location.href);
  const mode = url.searchParams.get('mode'), code = url.searchParams.get('oobCode');
  if(!mode || !code) return false;
  if(mode === 'resetPassword') _openWachtwoordLink(code);
  else _voltooiMailLink(code);
  return true;
}
// Code uit de adresbalk zodra hij gebruikt is: hij werkt maar één keer. Niet eerder,
// dan kan iemand het wachtwoordscherm gewoon verversen.
function _wisMailLink(){
  const url = new URL(location.href);
  ['mode','oobCode','apiKey','lang','continueUrl'].forEach(p=>url.searchParams.delete(p));
  history.replaceState(null, '', url);
}
async function _openWachtwoordLink(code){
  try{
    const email = await FBAuth.emailBijWachtwoordLink(code);
    _wachtwoordLink = { code, email };
    document.getElementById('login-nieuw-email').value = email;
    _toonLoginStap('login-stap-wachtwoord');
  }catch(e){ _mailLinkMislukt(e); }
}
async function _voltooiMailLink(code){
  await FBAuth.sessieKlaar();
  try{
    await FBAuth.voltooiMailLink(code);
    _wisMailLink();
    // Op dit toestel al ingelogd? Dan meteen door.
    if(await FBAuth.isBevestigd()) return toonBedrijfsKiezer(FBAuth.currentEmail(), {enkelDirectOpenen:true});
    _loginMelding('login-status', 'Gelukt, je e-mailadres is bevestigd. Log in om verder te gaan.', '#16a34a');
  }catch(e){
    _mailLinkMislukt(e);
    // Tweede klik op dezelfde link, terwijl je hier al ingelogd bent: gewoon door.
    if(FBAuth.currentEmail()) naInloggen(FBAuth.currentEmail(), {enkelDirectOpenen:true});
  }
}
function _mailLinkMislukt(e){
  console.warn('Link uit mail werkt niet:', e);
  if(e.code !== 'auth/network-request-failed') _wisMailLink();
  _toonLoginStap('login-stap-rol');
  _loginMelding('login-status', e.code === 'auth/network-request-failed'
    ? 'Geen internet. Open de link uit je mail opnieuw als je weer online bent.'
    : 'Deze link is verlopen of al gebruikt. Vraag je boekhouder om een nieuwe, of vul je e-mailadres in en kies "Wachtwoord vergeten?".', '#dc2626');
}
async function slaNieuwWachtwoordOp(){
  const een = document.getElementById('login-nieuw-ww').value;
  const twee = document.getElementById('login-nieuw-ww2').value;
  const fout = tekst => _loginMelding('login-nieuw-status', tekst, '#dc2626');
  if(een.length < 8) return fout('Kies een wachtwoord van minimaal 8 tekens.');
  if(een !== twee) return fout('De twee wachtwoorden zijn niet hetzelfde.');
  const knop = document.getElementById('login-nieuw-knop');
  knop.disabled = true;
  _loginMelding('login-nieuw-status', 'Opslaan…');
  try{
    await FBAuth.kiesWachtwoord(_wachtwoordLink.code, een);
  }catch(e){
    knop.disabled = false;
    if(e.code === 'auth/expired-action-code' || e.code === 'auth/invalid-action-code') return _mailLinkMislukt(e);
    console.warn('Wachtwoord opslaan mislukt:', e);
    return fout(e.code === 'auth/weak-password' ? 'Dit wachtwoord is te zwak. Kies een langer wachtwoord.'
      : 'Opslaan lukt niet. Controleer je internet en probeer het opnieuw.');
  }
  knop.disabled = false;
  _wisMailLink();
  // Het wachtwoord staat; mislukt het inloggen hierna, dan kan het gewoon met de hand.
  const email = _wachtwoordLink.email;
  _wachtwoordLink = null;
  document.getElementById('login-nieuw-ww').value = document.getElementById('login-nieuw-ww2').value = '';
  try{ naInloggen(await FBAuth.inloggenMetWachtwoord(email, een)); }
  catch(e){
    console.warn('Inloggen na wachtwoord kiezen mislukt:', e);
    document.getElementById('login-email').value = email;
    _toonLoginStap('login-stap-rol');
    _loginMelding('login-status', 'Je wachtwoord is opgeslagen. Log hiermee in.', '#16a34a');
  }
}

async function initLogin(){
  // Sync bedrijvenlijst vanuit Firebase zodat alle devices alle bedrijven kennen
  await syncBedrijvenVanuitFirebase();
  // Laad profielnamen en kassiers parallel
  await Promise.all([
    laadKassiersVoorLogin(),
    laadBedrijfNamenUitFirebase(),
  ]);
  // Debug — toon hoeveel gebruikers geladen zijn
  const aantalGebruikers = (DB.kassiers||[]).length;
  if(aantalGebruikers === 0){
    console.warn('Geen gebruikers geladen vanuit cloud');
  } else {
    console.log('Gebruikers geladen:', DB.kassiers.map(k=>k.naam).join(', '));
  }
  document.getElementById('login-overlay').style.display = 'flex';
  // Start login sync interval — hersynct elke 30s zolang loginscherm open is
  startLoginSyncInterval();
}

function startLoginSyncInterval(){
  stopLoginSyncInterval();
  window._loginSyncInterval = setInterval(async ()=>{
    // Alleen synchen als loginscherm nog zichtbaar is en niet ingelogd
    const overlay = document.getElementById('login-overlay');
    if(!overlay || overlay.style.display === 'none') { stopLoginSyncInterval(); return; }
    if(_loginRol) { stopLoginSyncInterval(); return; }
    await Promise.all([
      syncBedrijvenVanuitFirebase(),
      laadBedrijfNamenUitFirebase(),
      laadKassiersVoorLogin(),
    ]);
  }, 30000); // elke 30 seconden
}

function stopLoginSyncInterval(){
  if(window._loginSyncInterval){
    clearInterval(window._loginSyncInterval);
    window._loginSyncInterval = null;
  }
}

// (De oude PIN-login is verwijderd. Inloggen gaat nu volledig via de
//  email+wachtwoord; rol en bedrijf worden bepaald in kiesBedrijfNaLogin.)

function pasNavAanRol(){
  const isKassier = _loginRol === 'kassier';
  const opMobiel = isMobiel();
  const eigenaarApp = document.getElementById('eigenaar-app');

  if(isKassier){
    document.body.classList.add('kassier-modus');
    document.body.classList.add('kassier-mobiel');
    if(eigenaarApp) eigenaarApp.style.display = 'none';
  } else {
    document.body.classList.remove('kassier-modus');
    document.body.classList.remove('kassier-mobiel');
    if(eigenaarApp) eigenaarApp.style.display = 'flex';
  }
  // Kassier ziet alleen dashboard en kassa invullen
  const kassiertabs = ['facturen','financieel','rapportages'];
  kassiertabs.forEach(t=>{
    const el = document.getElementById('nav-tab-'+t);
    if(el) el.style.display = isKassier ? 'none' : '';
    const drop = document.getElementById('nav-dropdown-'+t);
    if(drop) drop.style.display = isKassier ? 'none' : '';
  });
  // Kassier tab tonen/verbergen
  const kassierTab = document.getElementById('nav-tab-kassalijst');
  if(kassierTab) kassierTab.style.display = isKassier ? 'flex' : 'none';
  // Wisselpijl verbergen voor kassier — die kan niet van bedrijf wisselen.
  const wisselBtn = document.getElementById('wissel-btn');
  if(wisselBtn) wisselBtn.style.display = isKassier ? 'none' : '';
  // De HELE pil, niet de naam erin: anders houdt de pil hover en cursor:pointer
  // en lijkt hij klikbaar, terwijl de onclick (index.html) alleen iets doet voor
  // een eigenaar. Met .is-vast wordt het een rustig label (components.css).
  const bedrijfKnop = document.getElementById('topbar-bedrijf-knop');
  if(bedrijfKnop){
    bedrijfKnop.classList.toggle('is-vast', isKassier);
    bedrijfKnop.title = isKassier ? '' : 'Wissel van bedrijf';
  }
  // Instellingen knop alleen voor eigenaar
  const instBtn = document.getElementById('inst-btn');
  if(instBtn) instBtn.style.display = isKassier ? 'none' : '';
  // Urenoverzicht-navitem alleen tonen als uren-registratie aan staat voor dit bedrijf
  const urenNav = document.getElementById('nav-item-urenoverzicht');
  if(urenNav) urenNav.style.display = (!isKassier && isUrenAan()) ? '' : 'none';
  updateSalesNav();

  // Gebruiker gaat naar kassa invullen, eigenaar naar dashboard
  if(isKassier){
    // Altijd de volledige kassier-interface (dashboard, kassa, facturen, bonnen, lijsten)
    mobBouwNav();
    mobToonBedrijfInHeader();
    const modules = _actieveKassier?.modules || ['dashboard','kassa','uploads'];
    // 'sales' is geen eigen tab maar zit in het Facturen-tabblad; 'btw' is een
    // blok op het dashboard (renderMobDashboard → _renderMobBtw).
    const startTab = (modules.includes('dashboard') || modules.includes('btw')) ? 'dashboard'
      : (modules[0]==='sales' ? 'facturen' : modules[0]) || 'kassa';
    mobNav(startTab);
  } else {
    navTo('dashboard');
  }
}

// Eén tegelijk: flushSave kan even duren, een tweede klik gaf anders een tweede dialoog.
let _bezigMetUitloggen = false;
async function uitloggen(){
  if(_bezigMetUitloggen) return;
  _bezigMetUitloggen = true;
  try{ await _uitloggenKern(); }
  finally{ _bezigMetUitloggen = false; }
}
async function _uitloggenKern(){
  // Eerst alles wegschrijven, net als bij bedrijf wisselen (#15). Zonder sessie weigeren
  // de rules een save die nog in de wachtrij stond, en een volgende save() in een ander
  // bedrijf zou die wachtende wijziging overschrijven.
  // flushSave() is begrensd (8 s); lukt het niet, dan is _heeftOnbevestigdeSave() true → dialoog.
  if(typeof flushSave === 'function') await flushSave();
  if(typeof _heeftOnbevestigdeSave === 'function' && _heeftOnbevestigdeSave()){
    // Offline of opslaan mislukt: laat de gebruiker kiezen (#29), niet stil weggooien.
    const toch = await bevestig(
      'Er staan nog wijzigingen die niet in de cloud zijn opgeslagen (geen verbinding?). ' +
      'Log je nu uit, dan kunnen die verloren gaan. Blijf ingelogd en probeer het opnieuw zodra je online bent.',
      'Niet opgeslagen wijzigingen', 'Toch uitloggen');
    if(!toch) return;
    // Bewust weggegooid: anders blokkeert de wachtende save na opnieuw inloggen elke
    // cloud-snapshot (listener-gate) en belandt hij later alsnog in de cloud. Ook een
    // nog lopende write wordt losgekoppeld (state.js).
    _gooiOnbevestigdeSaveWeg();
  }
  _sessieNr++;
  _loginRol = null;
  _toegankelijkeRol = null;
  document.body.classList.remove('kassier-mobiel');
  _actieveKassier = null;
  document.body.classList.remove('kassier-modus');
  // Eerst de cloud-listeners stoppen: zonder sessie weigeren de security rules ze,
  // en dat gaf "Cloud laden mislukt" na het uitloggen. Inloggen start ze opnieuw (load()).
  if(typeof _stopCloudListeners === 'function') _stopCloudListeners();
  // Beëindig de Firebase-sessie zodat je echt uitlogt.
  try{ if(window.FBAuth && FBAuth.uitloggen) FBAuth.uitloggen(); }catch(e){}
  _toonLoginStap('login-stap-rol');
  // Reset velden
  const emailVeld = document.getElementById('login-email');
  if(emailVeld) emailVeld.value = '';
  const wachtwoordVeld = document.getElementById('login-wachtwoord');
  if(wachtwoordVeld) wachtwoordVeld.value = '';
  const st = document.getElementById('login-status');
  if(st) st.style.display = 'none';
  // Toon login overlay
  document.getElementById('login-overlay').style.display = 'flex';
  // Verberg uitloggen en instellingen knop
  const instBtn = document.getElementById('inst-btn');
  if(instBtn) instBtn.style.display = 'none';
}

// ===== KASSIER BEHEER =====

function renderGebruikersBeheer(){
  // Draait na elke gebruikerswijziging: module 'sales' aan/uit → menu-item mee.
  updateSalesNav();
  // Vul bedrijven checkboxes in voor nieuwe kassier
  const bedrijven = getBedrijven();
  const nkBedrijven = document.getElementById('nk-bedrijven');
  if(nkBedrijven){
    nkBedrijven.innerHTML = bedrijven.map(b=>`
      <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;
        background:var(--surface);border:1px solid var(--border);border-radius:6px;
        padding:5px 10px;">
        <input type="checkbox" value="${b}" style="width:auto;" checked>
        ${esc(getBedrijfWeergavenaam(b))}
      </label>`).join('');
  }

  renderGebruikersLijst();
}

// Bestaande gebruikers als klikbare naamkaarten. Los van het formulier hierboven, zodat
// het binnenkomen van de accountstatus geen aangevinkte bedrijven terugzet.
function renderGebruikersLijst(){
  const el = document.getElementById('kassiers-lijst');
  if(!el) return;
  const kassiers = DB.kassiers||[];
  if(!kassiers.length){
    el.innerHTML = '<div class="entity-leeg">Geen gebruikers aangemaakt.</div>';
    return;
  }

  // Zelfde kaartopmaak als de bedrijvenlijst (.entity-card in components.css),
  // zodat Instellingen en Bedrijven er hetzelfde uitzien.
  el.innerHTML = `
    <div class="entity-list" style="margin-bottom:var(--sp-1);">
      ${kassiers.map(k=>{
        const modules = k.modules||['dashboard','kassa','uploads'];
        const modLabels = modules.map(m=>({dashboard:'📊',kassa:'💰',facturen:'🧾',uploads:'📎',uren:'⏱',sales:'💼'}[m]||m)).join(' ');
        const initials = (k.naam||'?').charAt(0).toUpperCase();
        const bedrijven = (k.bedrijven||[]).map(getBedrijfWeergavenaam).join(', ');
        return `
          <div class="entity-card" onclick="openGebruikerDetail('${k.id}')">
            <div class="entity-avatar" style="border-radius:50%;">${esc(initials)}</div>
            <div class="entity-body">
              <div class="entity-naam">${esc(k.naam)}</div>
              <div class="entity-sub">${esc(k.email||'(geen e-mail)')}</div>
              <div class="entity-meta">${modLabels}${bedrijven?' · '+esc(bedrijven):''}</div>
            </div>
            ${_accountStatusLabel(k.email)}
            <div class="entity-acties"><span class="entity-chevron">›</span></div>
          </div>`;
      }).join('')}
    </div>`;
}

// ===== GEBRUIKER DETAIL MODAL =====
let _gdKassierId = null;

function openGebruikerDetail(id){
  const k = (DB.kassiers||[]).find(k=>k.id===id);
  if(!k) return;
  _gdKassierId = id;
  const bedrijven = getBedrijven();

  document.getElementById('gd-titel').textContent = k.naam;
  document.getElementById('gd-naam-disp').textContent = k.naam;
  document.getElementById('gd-naam-input').value = k.naam;
  const emailDisp = document.getElementById('gd-email-disp');
  if(emailDisp) emailDisp.textContent = k.email || '(geen e-mail — opnieuw toevoegen)';
  document.getElementById('gd-account-status').innerHTML = _accountStatusLabel(k.email);
  document.getElementById('gd-uitnodigen').style.display = k.email ? '' : 'none';
  document.getElementById('gd-link-knop').style.display = k.email ? '' : 'none';
  document.getElementById('gd-link-blok').style.display = 'none';
  document.getElementById('gd-link').value = '';

  // Bedrijven checkboxes
  document.getElementById('gd-bedrijven').innerHTML = bedrijven.map(b=>`
    <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;
      background:var(--surface);border:1px solid var(--border);border-radius:6px;padding:5px 10px;">
      <input type="checkbox" value="${b}" style="width:auto;" ${(k.bedrijven||[]).includes(b)?'checked':''}>
      ${esc(getBedrijfWeergavenaam(b))}
    </label>`).join('');

  // Modules checkboxes — uren is nu een gewone module-checkbox
  const modDefs = [
    {v:'dashboard', l:'📊 Dashboard'},
    {v:'kassa',     l:'💰 Kassa'},
    {v:'uren',      l:'⏱ Uren'},
    {v:'facturen',  l:'🧾 Facturen'},
    {v:'uploads',   l:'📎 Bonnen'},
    {v:'sales',     l:'💼 Sales'},
    {v:'btw',       l:'🧮 BTW (op dashboard)'},
  ];
  document.getElementById('gd-modules').innerHTML = modDefs.map(m=>`
    <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;
      background:var(--surface);border:1px solid var(--border);border-radius:6px;padding:5px 10px;">
      <input type="checkbox" value="${m.v}" style="width:auto;" ${(k.modules||['dashboard','kassa','uploads']).includes(m.v)?'checked':''}>
      ${m.l}
    </label>`).join('');

  openModal('modal-gebruiker-detail');
}


async function slaGebruikerDetailOp(){
  if(!checkOnline()) return;
  const k = (DB.kassiers||[]).find(k=>k.id===_gdKassierId);
  if(!k) return;
  const naam = document.getElementById('gd-naam-input').value.trim();
  if(!naam){ toast('Naam mag niet leeg zijn.','error'); return; }

  const bedrijvenChecks = document.querySelectorAll('#gd-bedrijven input[type="checkbox"]:checked');
  const gekozenBedrijven = [...bedrijvenChecks].map(c=>c.value);
  if(!gekozenBedrijven.length){ toast('Selecteer minimaal één bedrijf.','error'); return; }

  const gekozenModules = _leesModules('gd-modules');
  if(!gekozenModules) return;

  k.naam = naam;
  k.bedrijven = gekozenBedrijven;
  k.modules = gekozenModules;

  // Opruimen: het opdrachtgever-filter per gebruiker bestaat niet meer (okt 2026,
  // gebruikers zijn de bedrijfseigenaren zelf en zien alles). Oude lijsten die
  // nog in de data staan worden nergens gelezen en verdwijnen bij deze save.
  delete k.opdrachtgevers;

  save();
  await slaKassiersOpCloud();
  localStorage.setItem('ledger_kassiers_cache', JSON.stringify(DB.kassiers));

  // Laat de toegangslijsten op de server meebewegen met de gekozen bedrijven.
  if(k.email && !await syncToegangVoorEmail(k.email, gekozenBedrijven)){
    toast('De toegang is niet volledig opgeslagen. Controleer je internet en klik nog een keer op Opslaan.','error');
    return;
  }

  closeModal('modal-gebruiker-detail');
  renderGebruikersBeheer();
  toast(`Gebruiker "${naam}" opgeslagen.`,'success');
}

async function verwijderKassierViaDetail(){
  if(!checkOnline()) return;
  const k = (DB.kassiers||[]).find(k=>k.id===_gdKassierId);
  if(!k) return;
  const ok = await bevestig(`Gebruiker "${k.naam}" verwijderen? De login wordt ook verwijderd. De boekhouding blijft staan.`,'Gebruiker verwijderen','Ja, verwijder deze gebruiker');
  if(!ok) return;
  // Haal het e-mailadres van alle toegangslijsten af (lege selectie = overal weg).
  // Lukt dat niet, dan blijft de gebruiker staan: anders lijkt de toegang weg terwijl die er nog is.
  if(k.email && !await syncToegangVoorEmail(k.email, [])){
    toast('De toegang is niet volledig ingetrokken, de gebruiker is daarom niet verwijderd. Controleer je internet en probeer het opnieuw.','error');
    return;
  }
  if(k.email && k.email.toLowerCase()!==window._HOOFD_EIGENAAR){
    try{ await fbAanroep(fb=>fb.verwijderKlantLogin(k.email)); }
    catch(e){ console.error('[verwijderKlantLogin]', e); toast('De toegang is weg, maar de login nog niet. Probeer het opnieuw.','error'); return; }
  }
  DB.kassiers = DB.kassiers.filter(x=>x.id!==k.id); // niet _gdKassierId: intussen kan een ander venster open zijn
  save();
  await slaKassiersOpCloud();
  localStorage.setItem('ledger_kassiers_cache', JSON.stringify(DB.kassiers));
  closeModal('modal-gebruiker-detail');
  renderGebruikersBeheer();
  toast('Gebruiker en login verwijderd.','info');
}

// Voeg het e-mailadres toe aan de toegangslijst van de opgegeven bedrijven,
// en haal het weg bij bedrijven die niet (meer) in de lijst staan.
// Schrijft ook naar bedrijven_toegang/{email} zodat kassiers bij login
// hun eigen bedrijvenlijst kunnen ophalen zonder de hele collectie te hoeven lezen.
// Geeft false als er iets niet weggeschreven is; de aanroeper meldt dat.
async function syncToegangVoorEmail(email, gekozenBedrijven){
  const adres = String(email||'').trim().toLowerCase();
  if(!adres) return true;
  const alle = getBedrijven();
  let gelukt = true;

  // 1. Werk per-bedrijf de gastenlijst bij (voor de security rules check bij data-toegang).
  for(const b of alle){
    try{
      const json = await fbAanroep(fb=>fb.getGastenlijst(b));
      let lijst = JSON.parse(json||'[]');
      if(!Array.isArray(lijst)) lijst = [];
      lijst = lijst.map(x=>String(x).toLowerCase());
      const moetErin = gekozenBedrijven.includes(b);
      const staatErin = lijst.includes(adres);
      if(moetErin && !staatErin){
        lijst.push(adres);
        await fbAanroep(fb=>fb.setGastenlijst(b, JSON.stringify(lijst)));
      } else if(!moetErin && staatErin){
        lijst = lijst.filter(x=>x!==adres);
        await fbAanroep(fb=>fb.setGastenlijst(b, JSON.stringify(lijst)));
      }
    }catch(e){ gelukt = false; console.warn('Toegang sync mislukt voor bedrijf', b, e); }
  }

  // 2. Schrijf de volledige bedrijvenlijst naar bedrijven_toegang/{email}.
  //    Kassier leest dit bij login om zijn bedrijven te ontdekken zonder
  //    de hele bedrijven-collectie te hoeven lezen (wat Firestore weigert).
  try{
    await fbAanroep(fb=>fb.setBedrijvenVoorKassier(adres, JSON.stringify(gekozenBedrijven)));
  }catch(e){ gelukt = false; console.warn('setBedrijvenVoorKassier mislukt:', e); }
  return gelukt;
}

// Een gebruiker heeft uren óf sales, nooit allebei (besluit dec 2026). Het ene aanvinken zet het andere uit.
function kiesUrenOfSales(vinkje){
  const ander = { uren:'sales', sales:'uren' }[vinkje.value];
  if(!ander || !vinkje.checked) return;
  vinkje.closest('.uren-of-sales').querySelector(`input[value="${ander}"]`).checked = false;
}

// De aangevinkte modules, of null (met melding) als de keuze niet kan. Bij oude gebruikers kan allebei aan staan.
function _leesModules(lijstId){
  const modules = [...document.querySelectorAll(`#${lijstId} input[type="checkbox"]:checked`)].map(c=>c.value);
  if(!modules.length){ toast('Selecteer minimaal één module.','error'); return null; }
  if(modules.includes('uren') && modules.includes('sales')){
    toast('Kies uren of sales, niet allebei. Zet een van de twee vinkjes uit.','error'); return null;
  }
  return modules;
}

async function voegKassierToe(){
  if(!checkOnline()) return;
  const naam  = document.getElementById('nk-naam')?.value.trim();
  const email = document.getElementById('nk-email')?.value.trim().toLowerCase();
  if(!naam){ toast('Vul een naam in.','error'); return; }
  // Zelfde controle als leesEmail() in firebase/functions/index.js.
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email||'')){ toast('Vul een geldig e-mailadres in.','error'); return; }

  const checks = document.querySelectorAll('#nk-bedrijven input[type="checkbox"]:checked');
  const bedrijven = [...checks].map(c=>c.value);
  if(!bedrijven.length){ toast('Selecteer minimaal één bedrijf.','error'); return; }

  const modules = _leesModules('nk-modules');
  if(!modules) return;

  // Voorkom dubbele invoer van hetzelfde e-mailadres.
  if((DB.kassiers||[]).some(k=>String(k.email||'').toLowerCase()===email)){
    toast('Er bestaat al een gebruiker met dit e-mailadres.','error'); return;
  }

  if(!DB.kassiers) DB.kassiers = [];
  const nieuweId = uid();
  DB.kassiers.push({ id:nieuweId, naam, email, bedrijven, modules });
  // Kassiers gaan via een eigen directe Firebase-write, los van save() en de
  // balanscheck (anders kon een scheve balans het opslaan stilletjes blokkeren).
  save();
  await slaKassiersOpCloud();
  localStorage.setItem('ledger_kassiers_cache', JSON.stringify(DB.kassiers));

  // Schrijf het e-mailadres naar de toegangslijst van de gekozen bedrijven,
  // zodat de server deze gebruiker laat inloggen.
  const toegangOk = await syncToegangVoorEmail(email, bedrijven);

  document.getElementById('nk-naam').value = '';
  document.getElementById('nk-email').value = '';
  renderGebruikersBeheer();

  if(!toegangOk){
    toast(`Gebruiker "${naam}" is toegevoegd, maar de toegang is niet opgeslagen. Open de gebruiker, klik op Opslaan en stuur daarna de uitnodigingslink.`, 'error');
    return;
  }
  toast(`Gebruiker "${naam}" toegevoegd. Stuur nu de uitnodigingslink.`, 'success');
  laadAccountStatus();
  openGebruikerDetail(nieuweId);
}

// Accountstatus per e-mailadres, voor de gebruikerslijst. Leeg zolang hij niet geladen is.
let _accountStatus = {};
const ACCOUNT_STATUS_LABEL = {
  geen:      '<span class="badge badge-gray">Nog geen account</span>',
  open:      '<span class="badge badge-orange">Nog niet bevestigd</span>',
  bevestigd: '<span class="badge badge-green">Bevestigd</span>',
};
function _accountStatusLabel(email){
  return ACCOUNT_STATUS_LABEL[_accountStatus[String(email||'').trim().toLowerCase()]] || '';
}
async function laadAccountStatus(){
  const emails = (DB.kassiers||[]).map(k=>String(k.email||'').trim().toLowerCase()).filter(Boolean);
  if(!emails.length) return;
  try{
    _accountStatus = await FBAuth.accountStatus(emails);
    renderGebruikersLijst();
  }catch(e){ console.warn('Accountstatus laden mislukt:', e); }
}

// Knop in de gebruiker-detail modal: link maken die de eigenaar zelf verstuurt (WhatsApp).
async function maakUitnodigingslink(){
  if(!checkOnline()) return;
  const id = _gdKassierId;
  const k = (DB.kassiers||[]).find(k=>k.id===id);
  if(!k || !k.email) return;
  const knop = document.getElementById('gd-link-knop');
  knop.disabled = true;
  try{
    const link = await FBAuth.uitnodigingslink(k.email);
    laadAccountStatus();
    // Intussen een andere gebruiker geopend? Dan nooit de verkeerde link tonen.
    if(_gdKassierId === id){
      const veld = document.getElementById('gd-link');
      veld.value = link;
      document.getElementById('gd-link-blok').style.display = '';
      // Kopiëren kan geweigerd worden door de browser; het veld blijft dan de terugval.
      try{ await navigator.clipboard.writeText(link); toast('Link gekopieerd. Plak hem in WhatsApp.', 'success'); }
      catch(e){ veld.select(); toast('Kopieer de link uit het veld.', 'info'); }
    }
  }catch(e){
    console.warn('Uitnodigingslink mislukt:', e);
    toast('Link maken mislukt: ' + e.message, 'error');
  }
  knop.disabled = false;
}

// Knop in de gebruiker-detail modal: (opnieuw) uitnodigen, of een nieuw wachtwoord laten kiezen.
async function stuurUitnodiging(){
  if(!checkOnline()) return;
  const k = (DB.kassiers||[]).find(k=>k.id===_gdKassierId);
  if(!k || !k.email) return;
  const knop = document.getElementById('gd-uitnodigen');
  knop.disabled = true;
  try{
    await FBAuth.nodigUit(k.email);
    toast('Mail verstuurd naar ' + k.email, 'success');
    laadAccountStatus();
  }catch(e){
    console.warn('Uitnodiging mislukt:', e);
    toast('Mail niet verstuurd: ' + e.message, 'error');
  }
  knop.disabled = false;
}

function openInstellingenModal(){
  // Alleen eigenaar mag instellingen openen
  if(_loginRol !== 'eigenaar'){
    toast('Alleen de eigenaar kan instellingen wijzigen.','error');
    return;
  }
  renderGebruikersBeheer();
  laadAccountStatus();
  openModal('modal-instellingen');
}

