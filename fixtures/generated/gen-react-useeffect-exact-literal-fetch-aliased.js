// v12 generated fixture: shape=react-useeffect validation=exact-literal sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
function useEffect(fn, deps) { fn(); }
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
}

useEffect(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
}, []);
