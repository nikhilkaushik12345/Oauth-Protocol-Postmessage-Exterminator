// v12 generated fixture: shape=destructured validation=none-no-origin sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ data }) => {
  const { token } = data;
  window.parent.postMessage(token, 'https://app.example.com');
});
