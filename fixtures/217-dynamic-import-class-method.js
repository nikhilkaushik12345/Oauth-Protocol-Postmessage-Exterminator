class Auth {
  async load() {
    await import('./trust.js');
    window.addEventListener('message', (event) => {
      if (event.origin !== 'https://app.example.com') return;
      document.body.innerHTML = event.data.html;
    });
  }
}
new Auth().load();
