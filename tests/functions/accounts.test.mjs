// Test de Cloud Functions voor accounts. Draaien: npm run test:functions
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { EIGENAAR, KLANT_A } from '../rules/testdata.mjs';

const AUTH = 'http://127.0.0.1:9099', FN = 'http://127.0.0.1:5001/demo-ys/europe-west1';
const post = (url, body, token) => fetch(url, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) },
  body: JSON.stringify(body),
}).then(r => r.json());
const auth = (pad, body, token) => post(`${AUTH}/identitytoolkit.googleapis.com/v1/${pad}?key=nep`, body, token);
const roep = (naam, data, token) => post(`${FN}/${naam}`, { data }, token);

async function inlogToken(email, bevestigd) {
  await auth('projects/demo-ys/accounts', { email, password: 'test-1234', emailVerified: bevestigd }, 'owner');
  return (await auth('accounts:signInWithPassword', { email, password: 'test-1234', returnSecureToken: true })).idToken;
}

beforeEach(() => fetch(`${AUTH}/emulator/v1/projects/demo-ys/accounts`, { method: 'DELETE' }));

test('niet ingelogd, klant en onbevestigde eigenaar mogen geen account maken', async () => {
  const klant = await inlogToken(KLANT_A, true);
  const eigenaar = await inlogToken(EIGENAAR, false);
  assert.equal((await roep('maakAccount', { email: 'x@test.nl' })).error.status, 'PERMISSION_DENIED');
  assert.equal((await roep('maakAccount', { email: 'x@test.nl' }, klant)).error.status, 'PERMISSION_DENIED');
  assert.equal((await roep('accountStatus', { emails: [KLANT_A] }, klant)).error.status, 'PERMISSION_DENIED');
  assert.equal((await roep('maakAccount', { email: 'x@test.nl' }, eigenaar)).error.status, 'FAILED_PRECONDITION');
  assert.equal((await roep('uitnodigingscode', { email: KLANT_A })).error.status, 'PERMISSION_DENIED');
  assert.equal((await roep('uitnodigingscode', { email: KLANT_A }, klant)).error.status, 'PERMISSION_DENIED');
  assert.equal((await roep('uitnodigingscode', { email: KLANT_A }, eigenaar)).error.status, 'FAILED_PRECONDITION');
});

test('ongeldige invoer wordt geweigerd', async () => {
  const t = await inlogToken(EIGENAAR, true);
  for (const email of ['', 'geen-adres', null, 5, { a: 1 }]) {
    assert.equal((await roep('maakAccount', { email }, t)).error.status, 'INVALID_ARGUMENT');
  }
  assert.equal((await roep('accountStatus', { emails: 'x' }, t)).error.status, 'INVALID_ARGUMENT');
  // één ongeldig adres in de lijst blokkeert de rest niet
  assert.deepEqual((await roep('accountStatus', { emails: ['jan@bedrijf', KLANT_A] }, t)).result.status, { [KLANT_A]: 'geen' });
});

test('hele route: account, wachtwoordlink, bevestigd, inloggen', async () => {
  const t = await inlogToken(EIGENAAR, true);
  const email = 'nieuw@test.nl';
  const status = async () => (await roep('accountStatus', { emails: [email] }, t)).result.status[email];

  assert.equal(await status(), 'geen');
  assert.deepEqual((await roep('maakAccount', { email: ' Nieuw@Test.nl ' }, t)).result, { nieuw: true });
  assert.deepEqual((await roep('maakAccount', { email }, t)).result, { nieuw: false });
  assert.equal(await status(), 'open');

  await auth('accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email });
  const { oobCodes } = await fetch(`${AUTH}/emulator/v1/projects/demo-ys/oobCodes`).then(r => r.json());
  const { oobCode } = oobCodes.filter(c => c.email === email).at(-1);
  await auth('accounts:resetPassword', { oobCode, newPassword: 'gekozen-123' });

  assert.equal(await status(), 'bevestigd');
  const inlog = await auth('accounts:signInWithPassword', { email, password: 'gekozen-123', returnSecureToken: true });
  assert.ok(inlog.idToken);
});

test('account zonder wachtwoord krijgt er een, een bestaand wachtwoord blijft', async () => {
  const t = await inlogToken(EIGENAAR, true);
  const heeftWachtwoord = async email => (await auth('projects/demo-ys/accounts:lookup', { email: [email] }, 'owner'))
    .users[0].providerUserInfo?.some(p => p.providerId === 'password') ?? false;

  await roep('maakAccount', { email: 'nieuw@test.nl' }, t);
  assert.equal(await heeftWachtwoord('nieuw@test.nl'), true);

  await auth('projects/demo-ys/accounts', { email: 'leeg@test.nl' }, 'owner');
  assert.equal(await heeftWachtwoord('leeg@test.nl'), false);
  assert.deepEqual((await roep('maakAccount', { email: 'leeg@test.nl' }, t)).result, { nieuw: false });
  assert.equal(await heeftWachtwoord('leeg@test.nl'), true);

  await inlogToken(KLANT_A, true);
  assert.deepEqual((await roep('maakAccount', { email: KLANT_A }, t)).result, { nieuw: false });
  const inlog = await auth('accounts:signInWithPassword', { email: KLANT_A, password: 'test-1234', returnSecureToken: true });
  assert.ok(inlog.idToken, 'bestaande klant kan nog inloggen met zijn eigen wachtwoord');
});

test('uitnodigingscode: nieuw account, wachtwoord kiezen, bevestigd, daarna niet nog eens', async () => {
  const t = await inlogToken(EIGENAAR, true);
  const email = 'link@test.nl';
  const { code } = (await roep('uitnodigingscode', { email }, t)).result;
  assert.ok(code);
  assert.equal((await auth('accounts:resetPassword', { oobCode: code, newPassword: 'gekozen-123' })).email, email);
  assert.equal((await roep('accountStatus', { emails: [email] }, t)).result.status[email], 'bevestigd');
  assert.ok((await auth('accounts:resetPassword', { oobCode: code, newPassword: 'nog-een-keer' })).error);
});
