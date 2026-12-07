// Fixture: listener with no origin check sends wildcard.
window.addEventListener('message', (event) => {
  window.parent.postMessage(event.data, '*');
});
