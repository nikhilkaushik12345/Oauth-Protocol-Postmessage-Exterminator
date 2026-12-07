async function setup() {
  try {
    await import('./trust.js');
  } catch (e) {
    console.log('fallback');
  }
  window.addEventListener('message', (event) => {
    if (event.origin !== 'https://app.example.com') return;
    document.body.innerHTML = event.data.html;
  });
}
setup();
