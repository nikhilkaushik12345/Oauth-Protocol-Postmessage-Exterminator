// Target origin from a const binding: classified DYNAMIC, never guessed static.
const ORIGIN = 'https://app.example.com';
window.parent.postMessage({ type: 'auth' }, ORIGIN);
