// v12 generated fixture: shape=onmessage validation=exact-literal sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
};
