async function loadAll(names) {
  for (const n of names) {
    await import(`./mods/${n}.js`);
  }
}
loadAll(['a']);
