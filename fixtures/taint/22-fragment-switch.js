// Taint fixture 22: response-type switch — LEAK (wildcard-send).
// Dirty dancing break primitive 2: the authorize request asked for
// `code,id_token`, so the IdP moved the code into the FRAGMENT; the
// callback handler only reads the query, the credential is left
// unconsumed in the URL, and a wildcard forward leaks it.
const params = new URLSearchParams(window.location.search);
const queryCode = params.get('code');
const frag = new URLSearchParams(window.location.hash.slice(1));
const fragCode = frag.get('code');
window.opener.postMessage({ code: fragCode }, '*');
void queryCode;
