// Fixture: KNOWN FALSE-POSITIVE trap - checks event.data.origin, not event.origin.
window.addEventListener('message', (event) => {
  if (event.data.origin !== 'https://app.example.com') return;
  document.getElementById('out').innerHTML = event.data.html;
});
