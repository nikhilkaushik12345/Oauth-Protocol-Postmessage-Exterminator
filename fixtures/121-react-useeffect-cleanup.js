// React useEffect with cleanup: register + removeEventListener.
function useEffect(fn, deps) { fn(); }
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}

useEffect(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
}, []);
