// v12 generated fixture: shape=onmessage validation=partial-startswith sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (!event.origin.startsWith('https://app.example')) return;
  const { html } = event.data;
  document.body.innerHTML = html;
};
