async function load() {
  await import('./a.js');
  await import('./b.js');
}
load();
