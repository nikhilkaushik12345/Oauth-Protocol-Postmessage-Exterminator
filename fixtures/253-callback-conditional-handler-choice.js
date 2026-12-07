function strictHandler(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
function looseHandler(event) {
  document.body.innerHTML = event.data.html;
}
const useStrict = true;
if (useStrict) {
  window.addEventListener('message', strictHandler);
} else {
  window.addEventListener('message', looseHandler);
}
