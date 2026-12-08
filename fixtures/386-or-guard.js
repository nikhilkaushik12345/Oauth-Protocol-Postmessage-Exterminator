// v13: disjunctive guard — either exact comparison holding validates the
// consequent branch.
window.addEventListener('message', (event) => {
  if (event.origin === 'https://app.example.com' || event.origin === 'https://partner.example.com') {
    document.body.innerHTML = event.data.html;
  }
});
