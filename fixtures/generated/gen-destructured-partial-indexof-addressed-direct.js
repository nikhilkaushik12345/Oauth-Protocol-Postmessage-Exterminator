// v12 generated fixture: shape=destructured validation=partial-indexof sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin.indexOf('https://app.example.com') !== 0) return;
  window.parent.postMessage(data, 'https://app.example.com');
});
