// The cleanup removes a DIFFERENT handler — the registered listener is
// still live. Removal matches by function identity, not by name shape.
function useEffect(fn, deps) { fn(); }
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
function otherHandler(event) {}
useEffect(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', otherHandler);
}, []);
