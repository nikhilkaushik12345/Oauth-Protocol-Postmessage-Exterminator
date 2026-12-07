// useEffect WITHOUT a cleanup return: the listener stays live.
function useEffect(fn, deps) { fn(); }
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
useEffect(() => {
  window.addEventListener('message', handleAuth);
}, []);
