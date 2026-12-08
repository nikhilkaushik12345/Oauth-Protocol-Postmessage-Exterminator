// v12 generated fixture: shape=react-useeffect validation=regex-anchored sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function useEffect(fn, deps) { fn(); }
function handleAuth(event) {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  const d = event.data;
  window.parent.postMessage(d, '*');
}

useEffect(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
}, []);
