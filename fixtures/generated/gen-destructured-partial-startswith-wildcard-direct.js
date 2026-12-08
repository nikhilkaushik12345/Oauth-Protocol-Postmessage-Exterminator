// v12 generated fixture: shape=destructured validation=partial-startswith sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (!origin.startsWith('https://app.example')) return;
  window.parent.postMessage(data, '*');
});
