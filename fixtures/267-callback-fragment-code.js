const hash = new URLSearchParams(location.hash.slice(1));
const code = hash.get('code');
if (code) {
  window.opener.postMessage({ code }, 'https://app.example.com');
}
