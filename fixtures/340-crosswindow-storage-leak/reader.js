// v10 fixture 340: reader half — same key, wildcard forward.
const code = localStorage.getItem('oauth-code');
window.parent.postMessage({ code: code }, '*');
