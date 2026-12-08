// v10 fixture 344: window.name, read but never sunk (no leak).
const url = window.location.href;
window.name = url;
