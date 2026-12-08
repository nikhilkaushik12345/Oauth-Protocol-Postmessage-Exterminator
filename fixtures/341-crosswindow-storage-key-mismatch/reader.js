// v10 fixture 341: reader half — different key, wildcard forward.
const code = localStorage.getItem('other-key');
window.parent.postMessage({ code: code }, '*');
