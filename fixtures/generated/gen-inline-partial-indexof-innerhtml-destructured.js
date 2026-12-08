// v12 generated fixture: shape=inline validation=partial-indexof sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  const { html } = event.data;
  document.body.innerHTML = html;
});
