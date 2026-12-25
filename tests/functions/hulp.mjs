// Gedeeld door de functietests: inloggen en functies aanroepen in de emulator.
export const AUTH = 'http://127.0.0.1:9099', FN = 'http://127.0.0.1:5001/demo-ys/europe-west1';
const post = (url, body, token) => fetch(url, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) },
  body: JSON.stringify(body),
}).then(r => r.json());
export const auth = (pad, body, token) => post(`${AUTH}/identitytoolkit.googleapis.com/v1/${pad}?key=nep`, body, token);
export const roep = (naam, data, token) => post(`${FN}/${naam}`, { data }, token);

export async function inlogToken(email, bevestigd) {
  await auth('projects/demo-ys/accounts', { email, password: 'test-1234', emailVerified: bevestigd }, 'owner');
  return (await auth('accounts:signInWithPassword', { email, password: 'test-1234', returnSecureToken: true })).idToken;
}
export const wisAccounts = () => fetch(`${AUTH}/emulator/v1/projects/demo-ys/accounts`, { method: 'DELETE' });
