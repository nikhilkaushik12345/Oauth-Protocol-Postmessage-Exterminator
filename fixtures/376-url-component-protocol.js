// v12: a genuine URL-component check — only the protocol of the origin
// URL is compared, so this is URL_COMPONENT_VALIDATION, not EXACT.
// (The old rule labelled any `.origin` suffix URL_COMPONENT; the v12
// rule distinguishes the component being compared.)
window.addEventListener('message', (event) => {
  if (new URL(event.origin).protocol !== 'https:') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
