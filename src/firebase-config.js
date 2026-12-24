// firebase-config.js
// Firebase initialisatie en fbAPI wrapper voor YS Boekhouding
// Dit bestand wordt geladen NA de Firebase SDK scripts

(function(){
  // Config direct inline — geen timing problemen
  const _FB_CONFIG = {
    apiKey: "AIzaSyDCwgK-b4OEXAG7-gXqr6j5ilgTRAxuCTM",
    authDomain: "boekhouding-6bcfe.firebaseapp.com",
    projectId: "boekhouding-6bcfe",
    storageBucket: "boekhouding-6bcfe.firebasestorage.app",
    messagingSenderId: "412388229605",
    appId: "1:412388229605:web:ea2b4fc84a68536706ef0c"
  };
  // Proefdraaien op je eigen computer: met ?emulator achter het localhost-adres praat de app met de lokale
  // emulator (npm run emulator) in plaats van met de echte database.
  const _EMULATOR = ['localhost','127.0.0.1'].includes(location.hostname)
    && new URLSearchParams(location.search).has('emulator');
  if(_EMULATOR) _FB_CONFIG.projectId = 'demo-ys';
  firebase.initializeApp(_FB_CONFIG);
  const db      = firebase.firestore();
  const storage = firebase.storage();
  firebase.auth().languageCode = 'nl'; // taal van de mails die Firebase verstuurt
  if(_EMULATOR){
    db.useEmulator('127.0.0.1', 8085);
    firebase.auth().useEmulator('http://127.0.0.1:9099');
    storage.useEmulator('127.0.0.1', 9199); // draait niet mee: uploaden mislukt dan, maar raakt nooit de echte bucket
  }

  // Cloud Function aanroepen (functions/index.js). Rechtstreeks met fetch volgens het
  // "callable"-protocol, zodat er geen extra Firebase-script geladen hoeft te worden.
  const _FUNCTIES_URL = _EMULATOR
    ? 'http://127.0.0.1:5001/demo-ys/europe-west1/'
    : 'https://europe-west1-' + _FB_CONFIG.projectId + '.cloudfunctions.net/';
  async function _roepFunctie(naam, data){
    const u = firebase.auth().currentUser;
    if(!u) throw new Error('Je bent niet ingelogd.');
    const antwoord = await fetch(_FUNCTIES_URL + naam, {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'Authorization':'Bearer ' + await u.getIdToken() },
      body: JSON.stringify({ data: data }),
    });
    const json = await antwoord.json().catch(()=>({}));
    if(!antwoord.ok || json.error) throw new Error((json.error && json.error.message) || 'Server gaf fout ' + antwoord.status);
    return json.result;
  }

  // ============================================================
  // AUTH — email + wachtwoord login
  // ============================================================

  // Wie is de hoofdeigenaar? Dit e-mailadres is altijd eigenaar van
  // alle bedrijven. Andere ingelogde e-mailadressen zijn kassier en
  // zien alleen de bedrijven waar ze op de gastenlijst staan.
  const _HOOFD_EIGENAAR = 'ymeraldo@hotmail.com';
  window._HOOFD_EIGENAAR = _HOOFD_EIGENAAR;

  window.FBAuth = {
    // Is er iemand ingelogd?
    currentUser(){ return firebase.auth().currentUser; },
    currentEmail(){
      const u = firebase.auth().currentUser;
      return u && u.email ? u.email.toLowerCase() : null;
    },

    // Inloggen met e-mailadres en wachtwoord.
    async inloggenMetWachtwoord(email, wachtwoord){
      const adres = (email||'').trim().toLowerCase();
      if(!adres || adres.indexOf('@') < 0) throw new Error('Ongeldig e-mailadres');
      if(!wachtwoord) throw new Error('Vul een wachtwoord in');
      const result = await firebase.auth().signInWithEmailAndPassword(adres, wachtwoord);
      return result.user && result.user.email ? result.user.email.toLowerCase() : adres;
    },

    // Account voor een klant klaarzetten (alleen de eigenaar) en hem de mail sturen
    // waarmee hij zijn wachtwoord kiest. Die link bevestigt meteen zijn e-mailadres.
    async nodigUit(email){
      await _roepFunctie('maakAccount', { email });
      return this.wachtwoordResetten(email);
    },
    // Link waarmee de klant zijn wachtwoord kiest, om zelf te versturen (alleen de eigenaar).
    async uitnodigingslink(email){
      const { code } = await _roepFunctie('uitnodigingscode', { email });
      const app = _EMULATOR ? location.origin + location.pathname + '?emulator&' : 'https://yschaken27.github.io/Ysboekhouding/?';
      return app + 'mode=resetPassword&oobCode=' + encodeURIComponent(code);
    },
    // {email: 'geen' | 'open' | 'bevestigd'} — alleen de eigenaar.
    async accountStatus(emails){
      return (await _roepFunctie('accountStatus', { emails })).status;
    },

    // Is het e-mailadres van de ingelogde gebruiker bevestigd? Ververst zo nodig het
    // token: de database kijkt naar het token, en dat loopt anders tot een uur achter.
    async isBevestigd(){
      const u = firebase.auth().currentUser;
      if(!u) return false;
      try{
        if(!u.emailVerified) await u.reload();
        if(u.emailVerified && !(await u.getIdTokenResult()).claims.email_verified) await u.getIdToken(true);
      }catch(e){ console.warn('Bevestiging controleren mislukt (offline?):', e); }
      return u.emailVerified;
    },
    // Wacht tot Firebase bij het opstarten weet of er nog een sessie is.
    sessieKlaar(){
      return new Promise(klaar=>{ const stop = firebase.auth().onAuthStateChanged(()=>{ stop(); klaar(); }); });
    },
    async stuurBevestiging(){
      return firebase.auth().currentUser.sendEmailVerification();
    },

    // Links uit de mails van Firebase (?mode=…&oobCode=…), zie behandelMailLink (auth.js).
    async emailBijWachtwoordLink(code){ return firebase.auth().verifyPasswordResetCode(code); },
    async kiesWachtwoord(code, wachtwoord){ return firebase.auth().confirmPasswordReset(code, wachtwoord); },
    async voltooiMailLink(code){ return firebase.auth().applyActionCode(code); },

    // Stuur een wachtwoord-reset mail (voor nieuwe of vergeten wachtwoorden).
    async wachtwoordResetten(email){
      const adres = (email||'').trim().toLowerCase();
      if(!adres || adres.indexOf('@') < 0) throw new Error('Ongeldig e-mailadres');
      await firebase.auth().sendPasswordResetEmail(adres);
      return true;
    },

    async uitloggen(){
      return firebase.auth().signOut();
    }
  };

  // ===== UREN / SALES (data/uren) =====
  // De enige schrijvers van data/uren — save()/slaAllesOp() raakt dit doc niet.
  // Alles in een transactie: twee toestellen die tegelijk schrijven (eigenaar
  // keurt goed terwijl een kassier indient) lezen anders dezelfde lijst en de
  // laatste .set() gooit de wijziging van de ander weg. Firestore herhaalt de
  // transactie vanzelf als het doc tussen lezen en schrijven veranderde.
  // muteer(items) past de lijst aan en geeft een resultaat terug; schrijven
  // gebeurt alleen bij {ok:true} zonder dubbel.
  async function _urenTransactie(bedrijf, label, muteer){
    const ref = db.collection('bedrijven').doc(bedrijf).collection('data').doc('uren');
    try {
      const uitkomst = await db.runTransaction(async tx=>{
        const snap = await tx.get(ref);
        const items = snap.exists ? (snap.data().items||[]) : [];
        const r = muteer(items);
        if(r.ok && !r.dubbel) tx.set(ref, {items});
        return r;
      });
      return JSON.stringify(uitkomst);
    } catch(e){ console.error('['+label+']', e); throw e; }
  }

  window.FB = {
    db, storage,

    async getBedrijvenLijst(){
      // Haal alle bedrijven op uit Firebase.
      // Probleem dat dit oplost: bedrijven die zijn aangemaakt zonder een
      // veld op het hoofddocument zijn "ghost documents". Ze staan wel in
      // de Firebase Console maar komen NIET terug uit collection().get().
      // Daarom voegen we de namen uit de collectionGroup 'data' toe: elk
      // bedrijf heeft een data/main, en het bovenliggende bedrijf-id halen
      // we daar uit. Zo verschijnen ook oudere bedrijven gewoon in de lijst.
      const namen = new Set();
      try{
        const snap = await db.collection('bedrijven').get();
        snap.docs.forEach(d=>namen.add(d.id));
      }catch(e){}
      try{
        const grp = await db.collectionGroup('data').get();
        grp.docs.forEach(d=>{
          // pad: bedrijven/{naam}/data/{docId} -> parent.parent is het bedrijf
          const bedrijfRef = d.ref.parent && d.ref.parent.parent;
          if(bedrijfRef && bedrijfRef.id) namen.add(bedrijfRef.id);
        });
      }catch(e){}
      return JSON.stringify(Array.from(namen));
    },

    async laadAlles(bedrijf){
      const [mainSnap, vkSnap, ikSnap, trSnap, klSnap, urSnap, upSnap] = await Promise.all([
        db.collection('bedrijven').doc(bedrijf).collection('data').doc('main').get(),
        db.collection('bedrijven').doc(bedrijf).collection('data').doc('verkoop').get(),
        db.collection('bedrijven').doc(bedrijf).collection('data').doc('inkoop').get(),
        db.collection('bedrijven').doc(bedrijf).collection('data').doc('transacties').get(),
        db.collection('bedrijven').doc(bedrijf).collection('data').doc('kassalijsten').get(),
        db.collection('bedrijven').doc(bedrijf).collection('data').doc('uren').get(),
        db.collection('bedrijven').doc(bedrijf).collection('uploads').get(),
      ]);
      const main = mainSnap.exists ? mainSnap.data() : {};
      return JSON.stringify({
        kassiers:    main.kassiers||[],
        profiel:     main.profiel||{},
        grootboek:   main.grootboek||[],
        regels:      main.regels||[],
        memoriaal:   main.memoriaal||[],
        vasteActiva: main.vasteActiva||[],
        imports:     main.imports||[],
        btwNotities: main.btwNotities||{},
        verkoop:     vkSnap.exists ? (vkSnap.data().items||[]) : [],
        inkoop:      ikSnap.exists ? (ikSnap.data().items||[]) : [],
        transacties: trSnap.exists ? (trSnap.data().items||[]) : [],
        kassalijsten:klSnap.exists ? (klSnap.data().items||[]) : [],
        uren:        urSnap.exists ? (urSnap.data().items||[]) : [],
      });
    },

    // Realtime listener op alle bedrijfsdocs — callback bij elke wijziging.
    // Geeft een unsubscribe-functie terug.
    luisterAlles(bedrijf, callback, onError){
      const ref = db.collection('bedrijven').doc(bedrijf).collection('data');
      const docs = { main:null, verkoop:null, inkoop:null, transacties:null, kassalijsten:null, uren:null };
      const unsubs = [];

      function samenstellenEnCallback(){
        if(Object.values(docs).some(v=>v===null)) return;
        try{
          const main = docs.main;
          callback(JSON.stringify({
            kassiers:     main.kassiers     || [],
            profiel:      main.profiel      || {},
            grootboek:    main.grootboek    || [],
            regels:       main.regels       || [],
            memoriaal:    main.memoriaal    || [],
            vasteActiva:  main.vasteActiva  || [],
            imports:      main.imports      || [],
            btwNotities:  main.btwNotities  || {},
            verkoop:      docs.verkoop.items      || [],
            inkoop:       docs.inkoop.items       || [],
            transacties:  docs.transacties.items  || [],
            kassalijsten: docs.kassalijsten.items || [],
            uren:         docs.uren.items         || [],
          }));
        }catch(e){ if(onError) onError(e); }
      }

      function luisterOp(docId, sleutel){
        const u = ref.doc(docId).onSnapshot(
          snap=>{ docs[sleutel] = snap.exists ? snap.data() : {}; samenstellenEnCallback(); },
          err =>{ if(onError) onError(err); }
        );
        unsubs.push(u);
      }

      luisterOp('main',         'main');
      luisterOp('verkoop',      'verkoop');
      luisterOp('inkoop',       'inkoop');
      luisterOp('transacties',  'transacties');
      luisterOp('kassalijsten', 'kassalijsten');
      luisterOp('uren',         'uren');

      return ()=>unsubs.forEach(u=>u());
    },

    // Schrijf ALLEEN het kassiers-veld van data/main, los van save() en de
    // balanscheck. Mirror van het uren/kassalijsten-patroon, maar omdat kassiers
    // in 'main' wonen werken we gericht dat ene veld bij (update i.p.v. set),
    // zodat profiel/grootboek/regels onaangeroerd blijven.
    async slaKassiersOp(bedrijf, kassiersJson){
      const kassiers = JSON.parse(kassiersJson || '[]');
      const ref = db.collection('bedrijven').doc(bedrijf).collection('data').doc('main');
      // set met merge: maakt 'main' aan als die nog niet bestaat, en raakt
      // verder geen enkel ander veld.
      await ref.set({ kassiers }, {merge:true});
      return JSON.stringify({ok:true});
    },

    async slaAllesOp(bedrijf, dataJson){
      const d = JSON.parse(dataJson);
      const ref = db.collection('bedrijven').doc(bedrijf).collection('data');
      await Promise.all([
        ref.doc('main').set({
          kassiers:    d.kassiers||[],
          profiel:     d.profiel||{},
          grootboek:   d.grootboek||[],
          regels:      d.regels||[],
          memoriaal:   d.memoriaal||[],
          vasteActiva: d.vasteActiva||[],
          imports:     d.imports||[],
          btwNotities: d.btwNotities||{},
        }),
        ref.doc('verkoop').set({items: d.verkoop||[]}),
        ref.doc('inkoop').set({items: d.inkoop||[]}),
        ref.doc('transacties').set({items: d.transacties||[]}),
        ref.doc('kassalijsten').set({items: d.kassalijsten||[]}),
        // data/uren staat bewust NIET hier: elke uren-/sales-wijziging loopt via
        // de transactionele functies hieronder (voegUrenToe e.d.). Een .set() met
        // de vastgepinde DB.uren zou een ingave die een kassier in het venster van
        // een onbevestigde save indient stil overschrijven.
      ]);
      return true;
    },

    // ===== GASTENLIJST (fase 2) =====
    // De toegangslijst van een bedrijf staat in
    // bedrijven/{bedrijf}/toegang/lijst met een veld emails[].
    // Iedereen op die lijst is kassier van dat bedrijf.
    async getGastenlijst(bedrijf){
      const snap = await db.collection('bedrijven').doc(bedrijf)
        .collection('toegang').doc('lijst').get();
      const data = snap.exists ? snap.data() : {};
      return JSON.stringify(data.emails || []);
    },

    async setGastenlijst(bedrijf, emailsJson){
      const emails = JSON.parse(emailsJson || '[]');
      try {
        await db.collection('bedrijven').doc(bedrijf)
          .collection('toegang').doc('lijst')
          .set({ emails: emails }, {merge:true});
      } catch(e){ console.error('[setGastenlijst]', e); throw e; }
      return true;
    },

    async maakBedrijf(naam){
      // Schrijf eerst een echt veld naar het bedrijf-document zelf.
      // Zonder dit blijft bedrijven/{naam} een "ghost document": het is
      // wel zichtbaar in de Firebase Console, maar verschijnt NIET in
      // collection('bedrijven').get(), waardoor andere apparaten het niet
      // zien. Met dit veld komt het document gewoon in de lijst.
      await db.collection('bedrijven').doc(naam).set({
        naam,
        aangemaakt: firebase.firestore.FieldValue.serverTimestamp()
      }, {merge:true});
      await db.collection('bedrijven').doc(naam).collection('data').doc('main').set({
        kassiers:[],
        profiel:{
          naam,
          btwStelsel:'factuurstelsel', // eigenaar kan dit aanpassen in profiel
          btwStandaard:'21',
          rechtsvorm:'eenmanszaak',
        },
        grootboek:[], regels:[],
        memoriaal:[], vasteActiva:[], imports:[], btwNotities:{}
      }, {merge:true});
      // Maak ook lege kassalijsten doc aan
      await db.collection('bedrijven').doc(naam).collection('data').doc('kassalijsten').set({items:[]}, {merge:true});
      return JSON.stringify({ok:true, naam});
    },

    async voegKassalijstToe(bedrijf, kassalijstJson){
      const nieuw = JSON.parse(kassalijstJson);
      const snap = await db.collection('bedrijven').doc(bedrijf).collection('data').doc('kassalijsten').get();
      const bestaand = snap.exists ? (snap.data().items||[]) : [];
      // Voorkom duplicaten op basis van id
      if(bestaand.some(k=>k.id===nieuw.id)){
        return JSON.stringify({ok:true, dubbel:true});
      }
      bestaand.push(nieuw);
      await db.collection('bedrijven').doc(bedrijf).collection('data').doc('kassalijsten').set({items:bestaand});
      return JSON.stringify({ok:true});
    },

    // ===== UREN / SALES (data/uren) — zie _urenTransactie hierboven =====
    async voegUrenToe(bedrijf, urenJson){
      const nieuw = JSON.parse(urenJson);
      return _urenTransactie(bedrijf, 'voegUrenToe', items=>{
        // Voorkom duplicaten op basis van id
        if(items.some(u=>u.id===nieuw.id)) return {ok:true, dubbel:true};
        items.push(nieuw);
        return {ok:true};
      });
    },

    // Status van één uren-ingave bijwerken (goedkeuren/afwijzen) zonder de rest te raken
    async updateUrenStatus(bedrijf, id, status){
      return _urenTransactie(bedrijf, 'updateUrenStatus', items=>{
        const idx = items.findIndex(u=>u.id===id);
        if(idx === -1) return {ok:false, reden:'niet gevonden'};
        items[idx] = { ...items[idx], status };
        return {ok:true};
      });
    },

    async updateUrenItem(bedrijf, id, updatesJson){
      const updates = JSON.parse(updatesJson);
      return _urenTransactie(bedrijf, 'updateUrenItem', items=>{
        const idx = items.findIndex(u=>u.id===id);
        if(idx === -1) return {ok:false, reden:'niet gevonden'};
        items[idx] = { ...items[idx], ...updates };
        return {ok:true};
      });
    },

    // vereisteStatus (optioneel): alleen verwijderen als de ingave in de cloud
    // nog die status heeft. Een kassier trekt in met 'ingediend' — heeft de
    // eigenaar intussen goedgekeurd (misschien al gefactureerd), dan blijft hij staan.
    async verwijderUrenItem(bedrijf, id, vereisteStatus){
      return _urenTransactie(bedrijf, 'verwijderUrenItem', items=>{
        const idx = items.findIndex(u=>u.id===id);
        if(idx === -1) return {ok:false, reden:'niet gevonden'};
        if(vereisteStatus && items[idx].status !== vereisteStatus)
          return {ok:false, reden:'status', status: items[idx].status};
        items.splice(idx, 1);
        return {ok:true};
      });
    },

    // ============================================================
    // FACTUUR OP BETAALD ZETTEN VANAF DE KASSIER-TELEFOON
    // ============================================================
    // Doet in ÉÉN Firestore-transactie wat zetFactuurBetaald() + boekHandmatige-
    // Betaling() bij de eigenaar doen: de factuur bijwerken in data/verkoop én de
    // saldi bijwerken in data/main. Die twee horen bij elkaar — half doorvoeren
    // geeft een factuur op "betaald" terwijl Debiteuren blijft staan, precies de
    // fout waar facturen.js voor waarschuwt. Een transactie maakt dat onmogelijk.
    //
    // De controles staan hier en niet in de mobiele UI: de DB op een telefoon kan
    // verouderd zijn (PWA blijft in het geheugen staan, zie CLAUDE.md), dus de
    // enige betrouwbare stand is die van dit moment in Firestore.
    //
    // richting  1 = betaald zetten   → Bank +incl, Debiteuren −incl
    // richting −1 = terugdraaien     → Bank −incl, Debiteuren +incl
    //
    // Omzet en BTW worden NIET aangeraakt: die zijn al geboekt bij het aanmaken
    // van de factuur (factuurstelsel). Nogmaals boeken zou ze verdubbelen.
    async markeerFactuurBetaald(bedrijf, factuurId, richting, kassierJson){
      const kassier = JSON.parse(kassierJson||'{}');
      const dir = richting > 0 ? 1 : -1;
      const ref = db.collection('bedrijven').doc(bedrijf).collection('data');
      const verkoopRef = ref.doc('verkoop');
      const mainRef    = ref.doc('main');
      const transRef   = ref.doc('transacties');
      // Append-only logboek van wat kassiers geboekt hebben. Dit document staat
      // BEWUST buiten de zes documenten die slaAllesOp() overschrijft: een save()
      // van de eigenaar kan het dus nooit wissen. Zou een kassier-boeking alsnog
      // door zo'n save overschreven worden (de eigenaar bewerkte iets in dezelfde
      // seconde), dan blijft hier het spoor staan waarmee dat te zien is.
      const logRef     = ref.doc('kassierboekingen');

      const weiger = reden => JSON.stringify({ok:false, reden});

      try {
        const uitkomst = await db.runTransaction(async tx=>{
          // Alle reads vóór alle writes — vereist door Firestore.
          const [verkoopSnap, mainSnap, transSnap, logSnap] = await Promise.all([
            tx.get(verkoopRef), tx.get(mainRef), tx.get(transRef), tx.get(logRef)
          ]);
          if(!verkoopSnap.exists) return {ok:false, reden:'Geen verkoopfacturen gevonden.'};
          if(!mainSnap.exists)    return {ok:false, reden:'Bedrijfsgegevens niet gevonden.'};

          const facturen = verkoopSnap.data().items || [];
          const idx = facturen.findIndex(f=>f && f.id===factuurId);
          if(idx === -1) return {ok:false, reden:'Factuur niet gevonden — mogelijk net verwijderd.'};
          const f = facturen[idx];

          // --- Past de gevraagde actie bij de huidige stand? ---
          if(dir > 0 && f.status === 'betaald'){
            return {ok:false, reden:'Deze factuur staat al op betaald.'};
          }
          if(dir < 0){
            if(f.status !== 'betaald') return {ok:false, reden:'Deze factuur staat niet op betaald.'};
            // Alleen terugdraaien wat via deze weg geboekt is. Een betaling die de
            // eigenaar via de bank heeft afgeletterd mag een misklik nooit ongedaan
            // maken — die moet bij de banktransactie zelf teruggedraaid worden.
            if(!f.handmatigBetaald) return {ok:false, reden:'Deze betaling loopt via de bank — vraag de eigenaar dit terug te draaien.'};
            const melder = String(f.betaaldDoorKassier?.email||'').toLowerCase();
            const ik     = String(kassier.email||'').toLowerCase();
            if(!melder || melder !== ik){
              return {ok:false, reden:'Alleen wie de betaling gemeld heeft kan hem terugdraaien.'};
            }
          }

          // --- Hangt er een banktransactie aan? Dan volgt de status de bank. ---
          const transacties = transSnap.exists ? (transSnap.data().items||[]) : [];
          const nr = String(f.nummer||'').trim();
          const nrRe = nr
            ? new RegExp('(^|[^0-9A-Za-z])' + nr.replace(/[.*+?^${}()|[\]\\]/g,'\\$&') + '([^0-9A-Za-z]|$)')
            : null;
          const heeftBankbetaling = transacties.some(t=>{
            if(!t || t.status!=='gekoppeld') return false;
            if(t.factuurId) return t.factuurId===f.id;
            const soort = t.gekoppeldType;
            if(soort && soort!=='verkoop' && soort!=='inkoop') return false;
            return !!nrRe && !!t.gekoppeldAan && nrRe.test(t.gekoppeldAan);
          });
          if(heeftBankbetaling){
            return {ok:false, reden:'Deze factuur hangt al aan een banktransactie — de status volgt de bank.'};
          }

          // --- Rekeningen opzoeken ---
          const main = mainSnap.data() || {};
          const grootboek = main.grootboek || [];
          // NOOIT DB.huidigeBankId gebruiken: dat is een keuze per toestel en zou
          // de kassier op een andere rekening laten boeken dan de eigenaar.
          const zoekBank = () => grootboek.find(g=>g.subtype==='bank')
                                || grootboek.find(g=>g.nummer==='1100')
                                || grootboek.find(g=>String(g.naam||'').toLowerCase().includes('bank'));
          // Terugdraaien MOET op de rekening waar het geld destijds op geboekt is —
          // daarvoor staat betaaldGbId op de factuur. Opnieuw zoeken kan een ANDERE
          // rekening opleveren zodra er een tweede bankrekening bijkomt of de
          // volgorde in het grootboek verandert. Dan blijft de oorspronkelijke
          // rekening te hoog staan en gaat een andere te laag, terwijl het totaal
          // klopt: checkBalansEvenwicht() ziet zo'n scheefstand niet.
          // Zelfde regel als boekHandmatigeBetaling() in facturen.js.
          const bank = (dir < 0 && f.betaaldGbId)
            ? (grootboek.find(g=>g.id===f.betaaldGbId) || zoekBank())
            : zoekBank();
          const deb  = grootboek.find(g=>g.nummer==='1300')
                    || grootboek.find(g=>String(g.naam||'').toLowerCase().includes('debiteuren'));
          if(!bank) return {ok:false, reden:'Geen bankrekening (1100) in het grootboek — vraag de eigenaar die toe te voegen.'};
          if(!deb)  return {ok:false, reden:'Geen rekening 1300 Debiteuren in het grootboek — vraag de eigenaar die toe te voegen.'};
          // Zijn het dezelfde rekening, dan heft de boeking zichzelf op: saldo
          // onveranderd, balans in evenwicht, geen foutmelding — en debiteuren
          // loopt nooit af. Weigeren dus (zelfde reden als facturen.js).
          if(bank.id === deb.id) return {ok:false, reden:'Bank en Debiteuren zijn dezelfde rekening — de eigenaar moet dit corrigeren in Grootboek.'};

          const incl = (parseFloat(f.totaalIncl)||0) * dir;
          if(!incl) return {ok:false, reden:'Factuurbedrag is leeg — niets te boeken.'};

          // --- Boeken: geld binnen, vordering weg (en andersom bij terugdraaien) ---
          // Mutatie afronden, niet het saldo: zelfde regel als saldoPlus() in
          // state.js. Debiteuren kan een halve cent bevatten (factuur met halve
          // centen, #30); `rond(saldo − incl)` rondde dan alleen die rekening af en
          // zette de balans een halve cent scheef — zonder balanscontrole hier.
          const plus = (s, d) => Math.round(((parseFloat(s)||0) + Math.sign(d)*Math.round(Math.abs(d)*100 + 1e-9)/100)*1e6)/1e6;
          bank.saldo = plus(bank.saldo,  incl);
          deb.saldo  = plus(deb.saldo,  -incl);

          // ÉÉN tijdstempel voor zowel de factuur als de logregel hieronder.
          // Twee keer new Date() geeft twee waarden die milliseconden schelen, en
          // controleerKassierBoekingen() vergelijkt die twee op gelijkheid: dan
          // meldt hij een keurig geboekte betaling als verloren gegaan.
          const nu = new Date().toISOString();

          const nieuweFactuur = {...f};
          if(dir > 0){
            nieuweFactuur.status = 'betaald';
            nieuweFactuur.betaaldOp = nu.slice(0,10);
            nieuweFactuur.handmatigBetaald = true;
            // Vastleggen wáár het geld geboekt is; de grootboekkaart moet deze
            // betaling later kunnen reconstrueren.
            nieuweFactuur.betaaldGbId = bank.id;
            nieuweFactuur.betaaldDoorKassier = {
              naam: kassier.naam || '',
              email: String(kassier.email||'').toLowerCase(),
              op: nu
            };
          } else {
            nieuweFactuur.status = 'verstuurd';
            delete nieuweFactuur.betaaldOp;
            delete nieuweFactuur.handmatigBetaald;
            delete nieuweFactuur.betaaldGbId;
            delete nieuweFactuur.betaaldDoorKassier;
          }
          facturen[idx] = nieuweFactuur;

          // Schrijf ALLEEN de velden die we aanraken. main met een heel object
          // overschrijven zou profiel, kassiers en imports van dit toestel
          // wegschrijven — de kassier heeft daar geen actuele versie van.
          tx.update(mainRef, {grootboek});
          tx.set(verkoopRef, {items: facturen});

          // Logregel meeschrijven in dezelfde transactie. Laatste 200 bewaren:
          // genoeg om een verdwenen boeking terug te vinden, klein genoeg voor
          // de documentlimiet van Firestore.
          const log = logSnap.exists ? (logSnap.data().items||[]) : [];
          log.push({
            factuurId,
            factuurNr: f.nummer || '',
            klant: f.klant || '',
            richting: dir,
            bedrag: Math.abs(incl),
            op: nu,
            kassierNaam: kassier.naam || '',
            kassierEmail: String(kassier.email||'').toLowerCase(),
            bankGbId: bank.id
          });
          tx.set(logRef, {items: log.slice(-200)});

          return {
            ok: true,
            bedrag: Math.abs(incl),
            bankNaam: bank.naam || 'bank',
            status: nieuweFactuur.status
          };
        });
        return JSON.stringify(uitkomst);
      } catch(e){
        console.error('[markeerFactuurBetaald]', e);
        return weiger('Boeking mislukt — probeer het opnieuw. (' + (e?.message||e) + ')');
      }
    },

    // Logboek van kassier-boekingen lezen (eigenaar). Zie markeerFactuurBetaald.
    async laadKassierBoekingen(bedrijf){
      const snap = await db.collection('bedrijven').doc(bedrijf)
        .collection('data').doc('kassierboekingen').get();
      if(!snap.exists) return JSON.stringify({items:[]});
      return JSON.stringify({items: snap.data().items || []});
    },

    async checkKassalijstBestaat(bedrijf, kassaId){
      const snap = await db.collection('bedrijven').doc(bedrijf).collection('data').doc('kassalijsten').get();
      if(!snap.exists) return false;
      return (snap.data().items||[]).some(k=>k.id===kassaId);
    },

    async checkBonBestaat(bedrijf, bonId){
      const snap = await db.collection('bedrijven').doc(bedrijf).collection('uploads').doc(bonId).get();
      return snap.exists;
    },

    async uploadBijlage(bedrijf, jsonStr){
      const b = JSON.parse(jsonStr);
      const pad = `${bedrijf}/facturen/${b.factuurId}/${b.naam}`;
      const storageRef = storage.ref(pad);
      await storageRef.putString(b.data, 'data_url');
      const url = await storageRef.getDownloadURL();
      return JSON.stringify({ok:true, result:{driveUrl:url, viewUrl:url, naam:b.naam, type:b.type}});
    },

    // Verwijder factuurbijlagen uit Storage (zelfde pad als uploadBijlage). Een bestand
    // dat er al niet meer is telt als gelukt. Geeft {ok, mislukt:[namen]} terug.
    async verwijderBijlagenCloud(bedrijf, factuurId, namenJson){
      const namen = JSON.parse(namenJson||'[]');
      const res = await Promise.allSettled(namen.map(naam=>
        storage.ref(`${bedrijf}/facturen/${factuurId}/${naam}`).delete()
          .catch(e=>{ if(e?.code!=='storage/object-not-found') throw e; })
      ));
      const mislukt = namen.filter((naam,i)=>{
        if(res[i].status==='fulfilled') return false;
        console.error('[verwijderBijlagenCloud]', naam, res[i].reason);
        return true;
      });
      return JSON.stringify({ok:!mislukt.length, mislukt});
    },

    async uploadBon(bedrijf, jsonStr){
      const b = JSON.parse(jsonStr);
      console.log('[Bonnen] Opslaan in Firestore | bedrijf:', JSON.stringify(bedrijf), '| pad: bedrijven/'+bedrijf+'/uploads/'+b.id);
      // Sla bestand direct als base64 op in Firestore (geen Storage nodig)
      const maxBytes = 900000; // ~900KB Firestore limiet veiligheid
      if(b.bestand && b.bestand.length > maxBytes){
        throw new Error('Bestand te groot voor directe opslag (max ~650KB)');
      }
      await db.collection('bedrijven').doc(bedrijf).collection('uploads').doc(b.id).set({
        id:b.id, naam:b.naam, type:b.type,
        omschrijving:b.omschrijving||'',
        uploadedBy:b.uploadedBy||'',
        uploadedAt:b.uploadedAt||new Date().toISOString(),
        status:'nieuw',
        bestandData:b.bestand||''
      });
      return JSON.stringify({ok:true, naam:b.naam});
    },

    async laadUploads(bedrijf){
      console.log('[Bonnen] Laden van bedrijf:', JSON.stringify(bedrijf), '| pad: bedrijven/'+bedrijf+'/uploads');
      const snaps = await db.collection('bedrijven').doc(bedrijf).collection('uploads').get();
      console.log('[Bonnen] Firestore resultaat: '+snaps.docs.length+' documenten gevonden');
      const items = snaps.docs.map(d=>d.data())
        .sort((a,b)=>(b.uploadedAt||'').localeCompare(a.uploadedAt||''));
      return JSON.stringify(items);
    },

    async updateUploadStatus(bedrijf, uploadId, status){
      try {
        await db.collection('bedrijven').doc(bedrijf).collection('uploads').doc(uploadId).update({status});
      } catch(e){ console.error('[updateUploadStatus]', e); throw e; }
      return JSON.stringify({ok:true});
    },

    // Lees de bedrijvenlijst van een specifieke kassier uit bedrijven_toegang/{email}.
    // Kassiers kunnen alleen hun eigen document lezen (security rule: email == auth.email).
    // Eigenaar schrijft dit document bij elke bedrijfstoewijzing.
    async getBedrijvenVoorKassier(email){
      const adres = String(email||'').trim().toLowerCase();
      if(!adres) return JSON.stringify({exists:false, bedrijven:[]});
      const snap = await db.collection('bedrijven_toegang').doc(adres).get();
      if(!snap.exists) return JSON.stringify({exists:false, bedrijven:[]});
      const data = snap.data();
      return JSON.stringify({exists:true, bedrijven: Array.isArray(data.bedrijven) ? data.bedrijven : []});
    },

    // Verwijder alle Firebase-data van een bedrijf, in drie fasen. Geeft {ok, mislukt:[...]}
    // terug met per mislukte stap een leesbare naam.
    // A. Bijlagepaden verzamelen: de hele map {naam}/facturen/ via listAll (vangt ook
    //    bestanden van eerder verwijderde facturen). Weigert Storage dat — storage.rules met
    //    {pad=**} nog niet gepubliceerd — dan uit bijlagenMeta van verkoop/inkoop; dat moet
    //    vóór de data weg is. Lukt geen van beide, dan wordt er niets verwijderd.
    // B. Factuurbijlagen in Storage + verwijzingen in bedrijven_toegang. Mislukt hier iets,
    //    dan stopt het vóór fase C: data/main blijft staan, het bedrijf blijft in de lijst
    //    (getBedrijvenLijst) en verwijderen kan opnieuw.
    // C. Toegang, data-docs (ook uren en het kassier-logboek) en uploads, het bedrijf-doc
    //    en als allerlaatste data/main — elke stap alleen als de vorige gelukt is.
    async verwijderBedrijfCloud(naam){
      const bedrijfRef = db.collection('bedrijven').doc(naam);
      const dataRef = bedrijfRef.collection('data');

      // Fase A
      const lijstMap = async ref=>{
        const r = await ref.listAll();
        const sub = await Promise.all(r.prefixes.map(lijstMap));
        return [...r.items.map(i=>i.fullPath), ...sub.flat()];
      };
      let paden;
      try {
        paden = await lijstMap(storage.ref(`${naam}/facturen`));
      } catch(e){
        console.warn('[verwijderBedrijfCloud] listAll niet toegestaan, terugval op bijlagenMeta', e);
      }
      if(!paden){
        try {
          const [vkSnap, ikSnap] = await Promise.all([dataRef.doc('verkoop').get(), dataRef.doc('inkoop').get()]);
          const facturen = [vkSnap, ikSnap].flatMap(s=>s.exists ? (s.data().items||[]) : []);
          paden = [...new Set(facturen.flatMap(f=>
            (f.bijlagenMeta||[]).filter(m=>m && m.naam).map(m=>`${naam}/facturen/${f.id}/${m.naam}`)
          ))];
        } catch(e){
          console.error('[verwijderBedrijfCloud] factuurdata lezen', e);
          return JSON.stringify({ok:false, mislukt:['factuurdata lezen (er is niets verwijderd)']});
        }
      }

      // Voert taken uit via allSettled en geeft de labels van de mislukte taken terug.
      const voerUit = async taken=>{
        const res = await Promise.allSettled(taken.map(t=>t.fn()));
        return res.flatMap((r,i)=>{
          if(r.status==='fulfilled') return [];
          console.error('[verwijderBedrijfCloud]', taken[i].label, r.reason);
          return [taken[i].label];
        });
      };

      // Fase B
      const takenB = paden.map(pad=>({
        label: 'bijlage ' + pad.split('/').pop(),
        fn: ()=>storage.ref(pad).delete().catch(e=>{ if(e?.code!=='storage/object-not-found') throw e; })
      }));
      try {
        const toeSnap = await db.collection('bedrijven_toegang').where('bedrijven','array-contains',naam).get();
        toeSnap.docs.forEach(d=>{
          const rest = (d.data().bedrijven||[]).filter(b=>b!==naam);
          takenB.push({ label: 'toegang van ' + d.id, fn: ()=>window.FB.setBedrijvenVoorKassier(d.id, JSON.stringify(rest)) });
        });
      } catch(e){
        console.error('[verwijderBedrijfCloud] bedrijven_toegang zoeken', e);
        takenB.push({ label: 'gebruikerstoegang zoeken', fn: ()=>Promise.reject(e) });
      }
      const misluktB = await voerUit(takenB);
      if(misluktB.length) return JSON.stringify({ok:false, mislukt:misluktB});

      // Fase C
      const takenVoorSub = async sub=>{
        try {
          const snap = await bedrijfRef.collection(sub).get();
          return snap.docs.map(d=>({ label: sub + '/' + d.id, fn: ()=>d.ref.delete() }));
        } catch(e){
          console.error('[verwijderBedrijfCloud]', sub, 'ophalen', e);
          return [{ label: sub + ' ophalen', fn: ()=>Promise.reject(e) }];
        }
      };
      const dataDocs = ['verkoop','inkoop','transacties','kassalijsten','uren','kassierboekingen'];
      // Stappen in volgorde, elk pas als de vorige helemaal gelukt is:
      // 1. toegang — daarna kan een nog ingelogde gebruiker niets meer terugschrijven;
      // 2. data-docs en uploads; 3. bedrijf-doc; 4. data/main als allerlaatste: zolang
      //    die bestaat vindt getBedrijvenLijst het bedrijf nog en kan verwijderen opnieuw.
      const stappen = [
        ()=>takenVoorSub('toegang'),
        async ()=>[...dataDocs.map(doc=>({ label: 'data/' + doc, fn: ()=>dataRef.doc(doc).delete() })), ...await takenVoorSub('uploads')],
        async ()=>[{ label: 'bedrijf-document', fn: ()=>bedrijfRef.delete() }],
        async ()=>[{ label: 'data/main', fn: ()=>dataRef.doc('main').delete() }],
      ];
      for(const stap of stappen){
        const mislukt = await voerUit(await stap());
        if(mislukt.length) return JSON.stringify({ok:false, mislukt});
      }
      return JSON.stringify({ok:true, mislukt:[]});
    },

    // Schrijf de bedrijvenlijst van een kassier naar bedrijven_toegang/{email}.
    // Alleen de eigenaar mag schrijven (security rule: isHoofdeigenaar()).
    async setBedrijvenVoorKassier(email, bedrijvenJson){
      const adres = String(email||'').trim().toLowerCase();
      if(!adres) return;
      const bedrijven = JSON.parse(bedrijvenJson||'[]');
      try {
        await db.collection('bedrijven_toegang').doc(adres).set({ bedrijven }, { merge: false });
      } catch(e){ console.error('[setBedrijvenVoorKassier]', e); throw e; }
      return JSON.stringify({ok:true});
    },
  };

  window._fbKlaar = true;
  console.log('Firebase klaar ✓');
})();
