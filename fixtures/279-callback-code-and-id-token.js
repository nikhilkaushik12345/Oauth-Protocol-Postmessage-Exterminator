const params = new URLSearchParams(location.search);
const code = params.get('code');
const idToken = params.get('id_token');
if (code && idToken) {
  window.opener.postMessage({ code, id_token: idToken }, 'https://app.example.com');
} else {
  window.opener.postMessage({ 'error': 'missing_params' }, 'https://app.example.com');
}
