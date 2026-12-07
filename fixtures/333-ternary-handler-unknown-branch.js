// Ternary with one unresolvable branch: the known branch is still
// reported (PARTIALLY_RESOLVED); the unknown branch is not invented.
function hGuarded(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
const flag = true;
window.addEventListener('message', flag ? hGuarded : makeUnknown());
