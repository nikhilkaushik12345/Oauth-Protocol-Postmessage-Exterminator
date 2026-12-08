// v12 generated fixture: shape=onmessage validation=none-no-origin sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
};
