// v12 generated fixture: shape=angular-constructor validation=none-no-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      window.parent.postMessage(event.data, '*');
    });
  }
}
new AuthService();
