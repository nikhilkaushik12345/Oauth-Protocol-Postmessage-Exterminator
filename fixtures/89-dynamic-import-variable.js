// Dynamic import of a function parameter: not statically resolvable.
async function load(name) {
  const mod = await import(name);
  return mod;
}
load('./auth-helper.js');
