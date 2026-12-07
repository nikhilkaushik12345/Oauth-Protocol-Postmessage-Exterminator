async function setup() {
  const { isTrusted } = await import('./trust.js');
  window.addEventListener('message', (event) => {
    if (event.origin !== 'https://app.example.com') return;
    document.body.innerHTML = event.data.html;
  });
}
setup();
