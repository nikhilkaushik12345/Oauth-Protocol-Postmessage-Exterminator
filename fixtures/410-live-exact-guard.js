// v18 live control: a plain exact early-return guard against a real
// origin value stays EXACT and the sink below it stays guarded. Pins
// that dead-exact detection does not over-fire on live values.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
