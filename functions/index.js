// Cloud Functions van YS Boekhouding. Dit draait op de server van Google, niet
// in de browser. Zie docs/app-roadmap.md (fase 1).
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require('firebase-functions/v2');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { randomBytes } = require('node:crypto');

initializeApp();
// maxInstances begrenst de kosten als er iets misgaat of iemand gaat hameren.
setGlobalOptions({ region: 'europe-west1', maxInstances: 2 });

// Zelfde adres als _HOOFD_EIGENAAR (firebase-config.js) en isEigenaar() (rules).
const HOOFD_EIGENAAR = 'ymeraldo@hotmail.com';

// Alleen de hoofdeigenaar, en alleen met een bevestigd e-mailadres.
function eisEigenaar(request) {
  const token = request.auth && request.auth.token;
  if (!token || String(token.email || '').toLowerCase() !== HOOFD_EIGENAAR) {
    throw new HttpsError('permission-denied', 'Alleen de eigenaar mag dit.');
  }
  if (!token.email_verified) {
    throw new HttpsError('failed-precondition', 'Bevestig eerst je eigen e-mailadres (uitloggen en opnieuw inloggen).');
  }
}

function isEmail(waarde) {
  return typeof waarde === 'string' && waarde.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(waarde.trim());
}
function leesEmail(waarde) {
  if (!isEmail(waarde)) throw new HttpsError('invalid-argument', 'Ongeldig e-mailadres.');
  return waarde.trim().toLowerCase();
}

// Willekeurig, wordt nergens bewaard of getoond: de klant kiest zelf een nieuw via de mail.
const tijdelijkWachtwoord = () => randomBytes(32).toString('base64url');

// Maakt het account van een klant aan. De app stuurt daarna de wachtwoord-mail; wie via
// die link een wachtwoord kiest, heeft meteen een bevestigd e-mailadres.
// Het account krijgt een tijdelijk wachtwoord: bij een account zonder wachtwoord kwam de
// mail niet aan (dec 2026). Heeft een bestaand account al een wachtwoord, dan verandert er niets.
exports.maakAccount = onCall(async (request) => {
  eisEigenaar(request);
  const email = leesEmail(request.data && request.data.email);
  try {
    const bestaand = await getAuth().getUserByEmail(email).catch(e => {
      if (e.code === 'auth/user-not-found') return null;
      throw e;
    });
    if (!bestaand) {
      await getAuth().createUser({ email, password: tijdelijkWachtwoord() });
    } else if (!bestaand.providerData.some(p => p.providerId === 'password')) {
      await getAuth().updateUser(bestaand.uid, { password: tijdelijkWachtwoord() });
    }
    return { nieuw: !bestaand };
  } catch (e) {
    console.error('Account aanmaken mislukt:', e.code);
    throw new HttpsError('internal', 'Account aanmaken mislukt.');
  }
});

// Per e-mailadres: 'geen' (nog geen account), 'open' (account, niet bevestigd)
// of 'bevestigd'. Voor de gebruikerslijst in Instellingen.
exports.accountStatus = onCall(async (request) => {
  eisEigenaar(request);
  const invoer = request.data && request.data.emails;
  if (!Array.isArray(invoer) || invoer.length > 100) {
    throw new HttpsError('invalid-argument', 'Geef maximaal 100 e-mailadressen.');
  }
  // Eén oud, ongeldig adres mag niet de status van alle anderen blokkeren.
  const emails = [...new Set(invoer.filter(isEmail).map(leesEmail))];
  if (!emails.length) return { status: {} };
  const { users } = await getAuth().getUsers(emails.map(email => ({ email })));
  const status = Object.fromEntries(emails.map(email => [email, 'geen']));
  users.forEach(u => { status[u.email.toLowerCase()] = u.emailVerified ? 'bevestigd' : 'open'; });
  return { status };
});
