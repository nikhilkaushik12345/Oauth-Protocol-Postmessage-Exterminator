// v10 fixture 341: storage round-trip TRAP (different keys).
// The code is stored under 'oauth-code'; the reader reads 'other-key'
// — a different key is NOT a taint path.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
localStorage.setItem('oauth-code', code);
