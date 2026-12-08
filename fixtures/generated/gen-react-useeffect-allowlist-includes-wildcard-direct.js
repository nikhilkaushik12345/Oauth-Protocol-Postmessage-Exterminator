// v12 generated fixture: shape=react-useeffect validation=allowlist-includes sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function useEffect(fn, deps) { fn(); }
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
function handleAuth(event) {
  if (!ALLOWED.includes(event.origin)) return;
  window.parent.postMessage(event.data, '*');
}

useEffect(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
}, []);
