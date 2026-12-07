// No origin check + wildcard sender: both sides unguarded.
window.addEventListener('message', (event) => {
  document.body.innerHTML = event.data.html;
});
window.parent.postMessage({ token: 'SYNTHETIC_TOKEN' }, '*');
