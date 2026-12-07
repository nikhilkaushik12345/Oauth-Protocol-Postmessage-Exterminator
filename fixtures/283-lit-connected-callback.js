class AuthElement extends HTMLElement {
  connectedCallback() {
    window.addEventListener('message', (event) => {
      if (event.origin !== 'https://app.example.com') return;
      document.body.innerHTML = event.data.html;
    });
  }
}
customElements.define('auth-element', AuthElement);
