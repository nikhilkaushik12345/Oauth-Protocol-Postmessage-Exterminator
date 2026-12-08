// v12 generated fixture: shape=react-useeffect validation=none-no-origin sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
function useEffect(fn, deps) { fn(); }
function handleAuth(event) {
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
}

useEffect(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
}, []);
