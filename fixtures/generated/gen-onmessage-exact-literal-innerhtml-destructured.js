// v12 generated fixture: shape=onmessage validation=exact-literal sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const { html } = event.data;
  document.body.innerHTML = html;
};
