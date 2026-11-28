// Gives every parchment panel its own torn outline.
// The outline is a CSS polygon whose points run along the edges in percentages
// and are pushed inward by a few pixels, so it fits panels of any size.
(function () {
  "use strict";

  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function tear(seed, amp) {
    var r = rng(seed), pts = [], x, y;
    function d() { return (r() * amp).toFixed(1) + "px"; }
    function step() { return 3 + r() * 4; }
    for (x = 0; x < 100; x += step()) pts.push(x.toFixed(1) + "% " + d());
    pts.push("100% " + d());
    for (y = 4; y < 100; y += step()) pts.push("calc(100% - " + d() + ") " + y.toFixed(1) + "%");
    pts.push("calc(100% - " + d() + ") 100%");
    for (x = 96; x > 0; x -= step()) pts.push(x.toFixed(1) + "% calc(100% - " + d() + ")");
    pts.push("0% calc(100% - " + d() + ")");
    for (y = 96; y > 0; y -= step()) pts.push(d() + " " + y.toFixed(1) + "%");
    return "polygon(" + pts.join(",") + ")";
  }

  Array.prototype.forEach.call(document.querySelectorAll(".panel"), function (el, i) {
    el.style.setProperty("--tear", tear(11 + i * 7, 6));
  });
})();
