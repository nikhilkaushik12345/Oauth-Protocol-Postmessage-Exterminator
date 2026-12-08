// v10 fixture 343: window.name LEAK.
// The popup writes the current URL (credential-bearing) into
// window.name; the name survives navigation, so a later page reads it.
const url = window.location.href;
window.name = url;
