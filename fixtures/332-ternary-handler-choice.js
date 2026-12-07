// v8 left-open, resolved: a ternary chooses between two handlers.
// Both are possible, so both are reported (PARTIALLY_RESOLVED).
function hGuarded(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
function hOpen(event) {
  document.body.innerHTML = event.data.html;
}
const flag = true;
window.addEventListener('message', flag ? hGuarded : hOpen);
