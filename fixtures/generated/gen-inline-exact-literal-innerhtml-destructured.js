// v12 generated fixture: shape=inline validation=exact-literal sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const { html } = event.data;
  document.body.innerHTML = html;
});
