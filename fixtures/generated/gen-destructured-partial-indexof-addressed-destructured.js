// v12 generated fixture: shape=destructured validation=partial-indexof sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin.indexOf('https://app.example.com') !== 0) return;
  const { token } = data;
  window.parent.postMessage(token, 'https://app.example.com');
});
