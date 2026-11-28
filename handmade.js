// Pixel-perfect imperfection for the foreground.
//
// Everything stays on the 4px "pixel" grid: outlines have stepped notches
// (never smooth curves, never rotation), and the wood grain and paper speckle
// are drawn as 4px blocks on a canvas at native size, so edges stay crisp.
(function () {
  "use strict";

  var PX = 4;

  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ── Stepped outline ────────────────────────────────────────
  // The silhouette is built once in the ink box's pixel coordinates (steps and
  // notch depths all multiples of 4px), then written out twice: for the ink
  // layer and for the paper layer sitting `inset` pixels inside it. Both use
  // the same steps, so the border keeps a constant thickness along them.
  function silhouette(seed, amp, runPx, W, H) {
    var r = rng(seed);
    function depth() { return r() < 0.5 ? Math.floor(r() * (amp / PX + 1)) * PX : 0; }
    function edge(dim) {
      var segs = [], pos = 0;
      while (pos < dim) {
        var len = PX * Math.max(4, Math.round(runPx * (0.5 + r()) / PX)), end = Math.min(dim, pos + len);
        segs.push({ a: pos, b: end, d: depth() });
        pos = end;
      }
      return segs;
    }
    return { W: W, H: H, top: edge(W), right: edge(H), bottom: edge(W), left: edge(H) };
  }

  // l, t, r, b: how far the layer's box sits inside the silhouette box.
  // erode: the paper layer. Wherever the outline steps, the inner outline steps
  // one pixel (4px) towards the side that has more material, which keeps a
  // 4px border (with an L-shaped joint) all the way around instead of gaps.
  function polygon(sil, l, t, r, b, erode) {
    var W = sil.W - l - r, H = sil.H - t - b, pts = [];
    function cl(v, max) { return Math.max(0, Math.min(max, v)); }
    // [start, end, depth] of every run, in the silhouette's own coordinates
    function spans(segs, dim) {
      return segs.map(function (g, i) {
        if (!erode) return [g.a, g.b, g.d];
        var prev = segs[i - 1], next = segs[i + 1];
        var a = prev ? wallBetween(prev, g, g.a) : 0;
        var e = next ? wallBetween(g, next, g.b) : dim;
        return [a, e, g.d];
      });
    }
    // position of the wall between two neighbouring runs: shifted towards the run with the smaller depth
    function wallBetween(first, second, x) {
      if (first.d === second.d) return x;
      return first.d < second.d ? x - PX : x + PX;
    }
    var top = spans(sil.top, sil.W), right = spans(sil.right, sil.H), bottom = spans(sil.bottom, sil.W), left = spans(sil.left, sil.H);
    top.forEach(function (g) {
      pts.push(cl(g[0] - l, W) + "px " + g[2] + "px", cl(g[1] - l, W) + "px " + g[2] + "px");
    });
    right.forEach(function (g) {
      pts.push("calc(100% - " + g[2] + "px) " + cl(g[0] - t, H) + "px", "calc(100% - " + g[2] + "px) " + cl(g[1] - t, H) + "px");
    });
    bottom.slice().reverse().forEach(function (g) {
      pts.push(cl(g[1] - l, W) + "px calc(100% - " + g[2] + "px)", cl(g[0] - l, W) + "px calc(100% - " + g[2] + "px)");
    });
    left.slice().reverse().forEach(function (g) {
      pts.push(g[2] + "px " + cl(g[1] - t, H) + "px", g[2] + "px " + cl(g[0] - t, H) + "px");
    });
    return "polygon(" + pts.join(",") + ")";
  }

  // ── Pixel-block textures ───────────────────────────────────
  function tile(w, h, draw) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"));
    return "url(" + c.toDataURL() + ")";
  }
  function block(g, x, y, w, h, color) { g.fillStyle = color; g.fillRect(x * PX, y * PX, w * PX, h * PX); }

  function woodGrain() {
    var r = rng(5);
    return tile(512, 192, function (g) {
      var y, x, len;
      for (y = 0; y < 48; y++) {              // streaks run along the plank, in uneven lengths
        x = Math.floor(r() * 12);
        while (x < 128) {
          len = 3 + Math.floor(r() * 28);
          var roll = r();
          if (roll < 0.26) block(g, x, y, len, 1, "rgba(35, 20, 10, " + (0.1 + r() * 0.22).toFixed(2) + ")");
          else if (roll < 0.34) block(g, x, y, Math.ceil(len / 2), 1, "rgba(255, 220, 160, " + (0.05 + r() * 0.08).toFixed(2) + ")");
          x += len + Math.floor(r() * 6);
        }
      }
      [[26, 14, 4], [97, 33, 3]].forEach(function (k) { // a couple of knots
        var kx = k[0], ky = k[1], kr = k[2], i, j;
        for (j = -kr; j <= kr; j++) for (i = -kr * 2; i <= kr * 2; i++) {
          var d = (i * i) / (4 * kr * kr) + (j * j) / (kr * kr);
          if (d <= 1) block(g, kx + i, ky + j, 1, 1, d < 0.35 ? "rgba(30, 16, 8, 0.65)" : "rgba(40, 24, 12, 0.4)");
        }
      });
    });
  }

  function paperTexture() {
    var r = rng(17);
    return tile(256, 256, function (g) {
      var i, j, n;
      for (j = 0; j < 64; j++) for (i = 0; i < 64; i++) {      // fine speckle
        n = r();
        if (n < 0.05) block(g, i, j, 1, 1, "rgba(120, 82, 38, " + (0.08 + r() * 0.08).toFixed(2) + ")");
        else if (n < 0.08) block(g, i, j, 1, 1, "rgba(255, 255, 255, 0.12)");
      }
      for (n = 0; n < 7; n++) {                                 // blotchy stains
        var cx = Math.floor(r() * 64), cy = Math.floor(r() * 64), rad = 3 + Math.floor(r() * 5);
        for (j = -rad; j <= rad; j++) for (i = -rad; i <= rad; i++) {
          if (i * i + j * j <= rad * rad && r() < 0.55) block(g, (cx + i + 64) % 64, (cy + j + 64) % 64, 1, 1, "rgba(150, 100, 45, 0.07)");
        }
      }
    });
  }

  // ── Apply ──────────────────────────────────────────────────
  // ink: how far the ink layer reaches OUT of the element box [top, right, bottom, left]
  // paper: how far the paper layer reaches out (negative = inside). Mirrors styles.css.
  var KINDS = [
    { sel: ".panel", amp: 12, run: 36, ink: [8, 8, 12, 8], paper: [4, 4, 4, 4] },
    { sel: ".throne-card", amp: 8, run: 24, ink: [0, 0, 0, 0], paper: [-4, -4, -4, -4] },
    { sel: ".rank", amp: 8, run: 28, ink: [0, 0, 0, 0], paper: [-4, -4, -4, -4] },
    { sel: ".quest:not(.locked)", amp: 8, run: 24, ink: [0, 0, 0, 0], paper: [-4, -4, -4, -4] },
    { sel: ".dialog", amp: 8, run: 28, ink: [4, 4, 4, 4], paper: [0, 0, 0, 0] },
    { sel: ".sign", amp: 8, run: 26, ink: [0, 0, 0, 0], paper: [-4, -4, -4, -4] }
  ];
  var counter = 0;

  function apply() {
    counter = 0;
    KINDS.forEach(function (k) {
      Array.prototype.forEach.call(document.querySelectorAll(k.sel), function (el) {
        var w = el.offsetWidth, h = el.offsetHeight;
        if (!w || !h) return;
        var W = w + k.ink[1] + k.ink[3], H = h + k.ink[0] + k.ink[2];
        var sil = silhouette(101 + (counter++) * 13, k.amp, k.run, W, H);
        // paper box offset from the ink box: left/top/right/bottom
        var l = k.ink[3] - k.paper[3], t = k.ink[0] - k.paper[0], r = k.ink[1] - k.paper[1], b = k.ink[2] - k.paper[2];
        el.style.setProperty("--tear", polygon(sil, 0, 0, 0, 0));
        el.style.setProperty("--tear-in", polygon(sil, l, t, r, b, true));
      });
    });
  }

  var root = document.documentElement.style;
  root.setProperty("--wood-grain", woodGrain());
  root.setProperty("--paper-tex", paperTexture());
  window.PhenixHand = { apply: apply };
  apply();

  // sizes change with the window, and the steps are in exact pixels: redo them
  var timer = 0;
  window.addEventListener("resize", function () { clearTimeout(timer); timer = setTimeout(apply, 150); });
})();
