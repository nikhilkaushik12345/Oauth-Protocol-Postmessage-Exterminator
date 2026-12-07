// Angular injectable service: listener registered in the constructor.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      if (event.origin !== 'https://app.example.com') return;
      document.body.innerHTML = event.data.html;
    });
  }
}
new AuthService();
