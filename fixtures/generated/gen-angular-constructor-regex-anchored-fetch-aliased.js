// v12 generated fixture: shape=angular-constructor validation=regex-anchored sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
      const d = event.data;
      fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
    });
  }
}
new AuthService();
