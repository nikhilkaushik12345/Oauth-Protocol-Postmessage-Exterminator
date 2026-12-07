// Fixture: aliased listener - callback declared separately, referenced by name.
function onMessage(event) {
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
}
window.addEventListener('message', onMessage);
