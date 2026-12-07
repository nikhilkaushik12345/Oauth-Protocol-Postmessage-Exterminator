async function load(dir, name) {
  const mod = await import(`./handlers/${dir}/${name}.js`);
  return mod;
}
load('a', 'b');
