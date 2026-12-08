// v12 generated fixture: shape=angular-constructor validation=none-no-origin sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      const d = event.data;
      fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
    });
  }
}
new AuthService();
