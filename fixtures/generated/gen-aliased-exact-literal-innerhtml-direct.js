// v12 generated fixture: shape=aliased validation=exact-literal sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
window.addEventListener('message', onMessage);
