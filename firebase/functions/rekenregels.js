// Rekenregels die de app (index.html laadt dit bestand) én de Cloud Functions gebruiken: elke som staat hier
// één keer. Staat in deze map omdat alleen firebase/functions/ mee naar de server gaat. Geen DB, geen
// scherm, geen Firebase: alleen getallen erin en eruit.
(function () {
  const getal = n => parseFloat(n) || 0;
  const rond = n => Math.round(getal(n) * 100) / 100;

  // Toeslag is een percentage VAN het tarief: 150 = anderhalf keer.
  const toeslagTarief = (basis, pct) => (pct > 0 ? rond(getal(basis) * pct / 100) : getal(basis));
  function toeslagLabel(label, pct) {
    if (!(pct > 0)) return label;
    const tekst = n => String(rond(n)).replace('.', ',');
    return pct > 100 ? `${label} + ${tekst(pct - 100)}% toeslag` : `${label} (${tekst(pct)}% tarief)`;
  }
  const urenBedrag = (aantal, tarief) => rond(getal(aantal) * getal(tarief));

  // Factuurregel. Bewust NIET afgerond (CLAUDE.md #30); de BTW wordt per regel wel op centen afgerond.
  const regelBedrag = r => getal(r.aantal) * getal(r.prijs);
  const btwOver = (excl, pct) => Math.round(excl * pct) / 100;
  // Bedrag exclusief BTW uit een bedrag inclusief BTW. Niet afgerond: dat doet de aanroeper.
  const exclUitIncl = (incl, pct) => (pct > 0 ? incl / ((100 + pct) / 100) : incl);

  // Kassalijst: begin- en eindsaldo zijn inclusief BTW. Zonder ingesteld tarief blijft btwTarief null.
  function kassaBedragen(beginsaldo, eindsaldo, btwStandaard) {
    const pct = parseInt(btwStandaard);
    const btwTarief = isNaN(pct) ? null : pct;
    const incl = rond(eindsaldo - beginsaldo);
    const excl = rond(incl / (1 + (btwTarief || 0) / 100));
    return { excl, btw: rond(incl - excl), incl, btwTarief };
  }

  // Totaal van uren-ingaves. Afgewezen uren komen op geen factuur en tellen alleen als aantal; sales zijn geen
  // uren. BTW zoals op de urenfactuur: 21%, of geen bij een vrijgesteld bedrijf.
  function urenTotaal(ingaves, zonderBtw) {
    const alle = ingaves.filter(u => u && u.soort !== 'sales');
    const tellen = alle.filter(u => u.status !== 'afgewezen');
    const som = (lijst, veld) => rond(lijst.reduce((a, u) => a + getal(u[veld]), 0));
    const aantal = status => alle.filter(u => u.status === status).length;
    const excl = som(tellen, 'bedrag'), incl = rond(excl * (zonderBtw ? 1 : 1.21));
    return {
      uren: som(tellen.filter(u => u.eenheid !== 'dag'), 'uren'), dagen: som(tellen.filter(u => u.eenheid === 'dag'), 'uren'),
      excl, btw: rond(incl - excl), incl,
      ingediend: aantal('ingediend'), goedgekeurd: aantal('goedgekeurd'), afgewezen: aantal('afgewezen'),
    };
  }

  const regels = { rond, toeslagTarief, toeslagLabel, urenBedrag, regelBedrag, btwOver, exclUitIncl, kassaBedragen, urenTotaal };
  if (typeof module !== 'undefined' && module.exports) module.exports = regels;
  else window.Rekenregels = regels;
})();
