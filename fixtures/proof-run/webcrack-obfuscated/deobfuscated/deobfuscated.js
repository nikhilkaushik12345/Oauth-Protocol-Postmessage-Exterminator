(() => {
  var _0x45f575 = (_0x18c530, _0x338c2a) => () => {
    try {
      if (!_0x338c2a) {
        _0x18c530((_0x338c2a = {
          exports: {}
        }).exports, _0x338c2a);
      }
      return _0x338c2a.exports;
    } catch (_0x302a28) {
      _0x338c2a = 0;
      throw _0x302a28;
    }
  };
  var _0x1dd148 = _0x45f575(() => {
    var _0x524f8 = "https://app.example.com";
    function _0x4c353b(_0x202fe2) {
      if (_0x202fe2.origin !== _0x524f8) {
        return;
      }
      let _0x521cc9 = _0x202fe2.data.code;
      document.getElementById("out").innerHTML = _0x521cc9;
    }
    function _0x2da021(_0x34ec5d) {
      let _0x3362aa = _0x34ec5d.data.code;
      document.getElementById("out").innerHTML = _0x3362aa;
      localStorage.setItem("oauth-code", _0x3362aa);
      window.parent.postMessage({
        type: "code",
        code: _0x3362aa
      }, "*");
    }
    window.addEventListener("message", _0x4c353b);
    window.addEventListener("message", _0x2da021);
    window.opener.postMessage({
      type: "ready"
    }, _0x524f8);
  });
  _0x1dd148();
})();