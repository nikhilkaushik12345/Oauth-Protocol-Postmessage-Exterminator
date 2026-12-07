// Checks event.data.origin, NOT event.origin — NO_ORIGIN_ACCESS_OBSERVED.
window.addEventListener('message', (event) => {
  if (event.data.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
