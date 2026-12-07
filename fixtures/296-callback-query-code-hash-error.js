const params = new URLSearchParams(location.search);
const code = params.get('code');
const hash = new URLSearchParams(location.hash.slice(1));
const error = hash.get('error');
if (code) {
  window.opener.postMessage({ code }, 'https://app.example.com');
} else if (error) {
  window.opener.postMessage({ error }, 'https://app.example.com');
}
