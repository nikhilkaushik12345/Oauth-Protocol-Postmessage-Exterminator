// Validation helper loaded by dynamic import, then used as a guard.
async function setup() {
  const { isTrustedOrigin } = await import('./trust.js');
  window.addEventListener('message', (event) => {
    if (!isTrustedOrigin(event.origin)) return;
    document.body.innerHTML = event.data.html;
  });
}
setup();
