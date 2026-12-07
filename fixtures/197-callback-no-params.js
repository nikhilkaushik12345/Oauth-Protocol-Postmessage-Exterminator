// Not a callback page: no URL params read, just a postMessage.
const code = 'SYNTHETIC_CODE';
window.opener.postMessage({ type: 'ok', code }, 'https://app.example.com');
