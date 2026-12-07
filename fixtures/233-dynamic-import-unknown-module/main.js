async function load(spec) {
  const mod = await import(spec);
  return mod;
}
load('./handler.js');
