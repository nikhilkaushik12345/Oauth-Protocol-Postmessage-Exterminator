// Callback cancellation: error=access_denied.
const params = new URLSearchParams(window.location.search);
if (params.get('error') === 'access_denied') {
  window.opener.postMessage({ type: 'cancelled' }, 'https://app.example.com');
}
