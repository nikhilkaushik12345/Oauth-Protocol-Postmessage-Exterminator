// SDK class: onMessage(fn) single-argument wrapper.
class SDK {
  onMessage(fn) { window.addEventListener('message', fn); }
}
const sdk = new SDK();
sdk.onMessage((event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
