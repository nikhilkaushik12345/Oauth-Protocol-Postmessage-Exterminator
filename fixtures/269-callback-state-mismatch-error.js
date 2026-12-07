const params = new URLSearchParams(location.search);
const code = params.get('code');
const state = params.get('state');
if (code && state === sessionStorage.getItem('oauth_state')) {
  window.opener.postMessage({ code }, 'https://app.example.com');
} else {
  window.opener.postMessage({ 'error': 'state_mismatch' }, 'https://app.example.com');
}
