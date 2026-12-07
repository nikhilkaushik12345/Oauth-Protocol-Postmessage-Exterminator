// PINNED GAP: the factory returns a handler from outside this file —
// the call cannot be resolved statically, so the callback stays UNKNOWN.
function makeHandler() {
  return getRemoteHandler();
}
window.addEventListener('message', makeHandler());
