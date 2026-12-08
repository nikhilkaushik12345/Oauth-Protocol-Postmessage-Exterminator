// v12 generated fixture: shape=angular-constructor validation=exact-literal sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      if (event.origin !== 'https://app.example.com') return;
      fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
    });
  }
}
new AuthService();
