// v12 generated fixture: shape=angular-constructor validation=regex-anchored sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
      window.parent.postMessage(event.data, '*');
    });
  }
}
new AuthService();
