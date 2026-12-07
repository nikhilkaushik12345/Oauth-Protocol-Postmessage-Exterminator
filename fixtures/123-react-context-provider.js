// React context provider: registration inside the provider component.
function useEffect(fn, deps) { fn(); }
function AuthProvider() {
  useEffect(() => {
    window.addEventListener('message', (event) => {
      if (event.origin !== 'https://app.example.com') return;
      document.body.innerHTML = event.data.html;
    });
  }, []);
}
AuthProvider();
