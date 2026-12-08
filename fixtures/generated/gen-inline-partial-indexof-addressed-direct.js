// v12 generated fixture: shape=inline validation=partial-indexof sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
