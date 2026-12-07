async function load(useNew) {
  if (useNew) {
    await import('./auth-v2.js');
  } else {
    await import('./auth-v1.js');
  }
}
load(true);
