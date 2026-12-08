// v10 fixture 342: reader half — same key, wildcard forward.
const code = localStorage.getItem('oauth-code');
window.parent.postMessage({ code: code }, '*');
