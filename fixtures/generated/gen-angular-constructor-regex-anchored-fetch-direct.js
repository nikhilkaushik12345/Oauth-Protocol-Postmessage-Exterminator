// v12 generated fixture: shape=angular-constructor validation=regex-anchored sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
      fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
    });
  }
}
new AuthService();
