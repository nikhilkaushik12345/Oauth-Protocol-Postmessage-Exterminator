// Hostname suffix check: matches attacker subdomains, not a full origin.
window.addEventListener('message', (event) => {
  if (!event.origin.endsWith('.app.example.com')) return;
  document.body.innerHTML = event.data.html;
});
