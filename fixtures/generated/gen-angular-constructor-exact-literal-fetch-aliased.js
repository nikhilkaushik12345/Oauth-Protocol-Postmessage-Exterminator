// v12 generated fixture: shape=angular-constructor validation=exact-literal sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      if (event.origin !== 'https://app.example.com') return;
      const d = event.data;
      fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
    });
  }
}
new AuthService();
