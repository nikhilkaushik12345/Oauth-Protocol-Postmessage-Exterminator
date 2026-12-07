// React class: componentWillUnmount removes the listener — not live.
class AuthPopup {
  componentDidMount() {
    window.addEventListener('message', this.handleAuth);
  }
  componentWillUnmount() {
    window.removeEventListener('message', this.handleAuth);
  }
  handleAuth(event) {
    if (event.origin !== 'https://app.example.com') return;
    document.body.innerHTML = event.data.html;
  }
}
