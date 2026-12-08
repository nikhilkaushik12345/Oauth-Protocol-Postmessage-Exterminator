// v12 generated fixture: shape=react-useeffect validation=none-no-origin sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
function useEffect(fn, deps) { fn(); }
function handleAuth(event) {
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
}

useEffect(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
}, []);
