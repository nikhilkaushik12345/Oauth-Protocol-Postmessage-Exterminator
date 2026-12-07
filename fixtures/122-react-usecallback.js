// React useCallback: handler is a memoised callback, then registered.
function useCallback(fn, deps) { return fn; }
const handleAuth = useCallback((event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}, []);
window.addEventListener('message', handleAuth);
