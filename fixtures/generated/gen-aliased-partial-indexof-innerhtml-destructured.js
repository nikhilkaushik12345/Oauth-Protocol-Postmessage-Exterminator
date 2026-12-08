// v12 generated fixture: shape=aliased validation=partial-indexof sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  const { html } = event.data;
  document.body.innerHTML = html;
}
window.addEventListener('message', onMessage);
