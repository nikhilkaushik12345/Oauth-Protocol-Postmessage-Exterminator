// v12 generated fixture: shape=destructured validation=partial-indexof sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin.indexOf('https://app.example.com') !== 0) return;
  const d = data;
  window.parent.postMessage(d, 'https://app.example.com');
});
