// v12 generated fixture: shape=angular-constructor validation=url-component sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      if (new URL(event.origin).protocol !== 'https:') return;
      fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
    });
  }
}
new AuthService();
