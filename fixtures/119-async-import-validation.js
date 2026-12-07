// Async dynamic import of a validation helper before registering.
async function setup() {
  const { isTrusted } = await import('./trust.js');
  window.addEventListener('message', (event) => {
    if (!isTrusted(event.origin)) return;
    document.body.innerHTML = event.data.html;
  });
}
setup();
