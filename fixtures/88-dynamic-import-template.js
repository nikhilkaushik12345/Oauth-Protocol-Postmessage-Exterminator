// Dynamic import from a template literal whose expressions are literals.
async function load() {
  const mod = await import(`./helpers/${'auth'}.js`);
  return mod;
}
load();
