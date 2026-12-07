async function* gen() {
  const mod = yield import('./auth.js');
  return mod;
}
gen();
