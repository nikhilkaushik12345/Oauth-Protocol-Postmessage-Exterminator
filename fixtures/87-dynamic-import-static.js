// Dynamic import with a static string specifier.
async function load() {
  const mod = await import('./auth-helper.js');
  return mod;
}
load();
