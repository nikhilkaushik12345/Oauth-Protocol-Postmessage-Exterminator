// v10 fixture 340: storage round-trip LEAK.
// The callback page persists the code under one key; a second page
// reads the SAME key back and forwards it wildcard.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
localStorage.setItem('oauth-code', code);
