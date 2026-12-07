window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  async function forward() {
    const m = await import('./fwd.js');
    return m;
  }
  forward();
  document.body.innerHTML = event.data.html;
});
