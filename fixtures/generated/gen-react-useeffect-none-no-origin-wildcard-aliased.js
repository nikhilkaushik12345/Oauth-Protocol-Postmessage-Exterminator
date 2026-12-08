// v12 generated fixture: shape=react-useeffect validation=none-no-origin sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function useEffect(fn, deps) { fn(); }
function handleAuth(event) {
  const d = event.data;
  window.parent.postMessage(d, '*');
}

useEffect(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
}, []);
