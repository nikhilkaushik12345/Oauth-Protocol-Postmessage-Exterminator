// Unanchored subdomain regex — REGEX, matches any subdomain.
window.addEventListener('message', (event) => {
  if (!/https:\/\/.*\.example\.com/.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
