// v12 generated fixture: shape=destructured validation=partial-startswith sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (!origin.startsWith('https://app.example')) return;
  const { token } = data;
  window.parent.postMessage(token, 'https://app.example.com');
});
