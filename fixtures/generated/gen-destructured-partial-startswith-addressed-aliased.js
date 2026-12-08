// v12 generated fixture: shape=destructured validation=partial-startswith sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (!origin.startsWith('https://app.example')) return;
  const d = data;
  window.parent.postMessage(d, 'https://app.example.com');
});
