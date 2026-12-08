// v10 fixture 347: receiver half — exact origin check, addressed send.
const bc = new BroadcastChannel('auth');
bc.onmessage = (event) => {
  if (event.origin !== window.location.origin) return;
  window.parent.postMessage({ code: event.data.code }, window.location.origin);
};
