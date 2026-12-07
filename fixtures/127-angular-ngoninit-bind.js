// Angular component: ngOnInit registers a bound class method.
class Comp {
  ngOnInit() { window.addEventListener('message', this.handleMessage.bind(this)); }
  handleMessage(event) {
    if (event.origin !== 'https://app.example.com') return;
    window.parent.postMessage(event.data, 'https://app.example.com');
  }
}
new Comp().ngOnInit();
