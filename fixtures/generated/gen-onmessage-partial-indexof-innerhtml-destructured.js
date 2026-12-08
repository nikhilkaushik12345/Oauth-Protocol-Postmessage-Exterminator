// v12 generated fixture: shape=onmessage validation=partial-indexof sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  const { html } = event.data;
  document.body.innerHTML = html;
};
