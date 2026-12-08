// v11 fixture 368: window.open URL built from consts — no single string
// literal names the popup page, so the edge exists ONLY through the
// const fixpoint (dynamicImport.resolveString). The opener posts the
// code to its popup with targetOrigin '*'.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const PART = 'pop' + 'up';
const POPUP_URL = '/' + PART + '.html';
const popup = window.open(POPUP_URL, 'oauth');
popup.postMessage({ code: code }, '*');
