// v11 fixture 371: BroadcastChannel name is a template literal —
// unresolvable by the old literal-only rule, resolved by the v11
// const fixpoint. Guarded listener posts the code into the channel.
const NAME = `auth`;
const bc = new BroadcastChannel(NAME);
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  bc.postMessage({ code: event.data.code });
});
