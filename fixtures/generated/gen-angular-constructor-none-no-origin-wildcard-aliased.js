// v12 generated fixture: shape=angular-constructor validation=none-no-origin sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      const d = event.data;
      window.parent.postMessage(d, '*');
    });
  }
}
new AuthService();
