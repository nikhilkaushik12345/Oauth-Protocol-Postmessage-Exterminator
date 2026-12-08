// v12 generated fixture: shape=onmessage validation=none-no-origin sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  window.parent.postMessage(event.data, 'https://app.example.com');
};
