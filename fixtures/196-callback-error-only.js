// Callback page that only ever posts an error.
const params = new URLSearchParams(window.location.search);
const error = params.get('error');
if (error) {
  window.opener.postMessage({ type: 'error', error }, 'https://app.example.com');
}
