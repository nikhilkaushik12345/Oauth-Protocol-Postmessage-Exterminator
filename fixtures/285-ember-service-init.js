class AuthService {
  init() {
    window.addEventListener('message', (event) => {
      if (event.origin !== 'https://app.example.com') return;
      document.body.innerHTML = event.data.html;
    });
  }
}
new AuthService().init();
