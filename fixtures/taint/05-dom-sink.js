// Taint fixture 05: guarded receipt, token into innerHTML — LEAK (dom-sink).
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const token = event.data.access_token;
  document.getElementById('out').innerHTML = token;
});
