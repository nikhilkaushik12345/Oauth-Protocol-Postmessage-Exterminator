// v12 generated fixture: shape=react-useeffect validation=none-no-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function useEffect(fn, deps) { fn(); }
function handleAuth(event) {
  window.parent.postMessage(event.data, '*');
}

useEffect(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
}, []);
