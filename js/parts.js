// Small reusable pieces that several screens share.

const Parts = (() => {
  // The customer's own cover, drawn from the design. Put it in an element
  // that has a width; it keeps the page's shape.
  function cover(into, issue) {
    const el = Magazine.draw(Magazine.pages()[0], issue || app.issue());
    el.classList.add("leaf");
    if (into) { into.appendChild(el); setTimeout(() => Magazine.fit(el), 30); }
    return el;
  }

  // Types text into an element, letter by letter, without the layout
  // moving: the whole line is there from the start, the ink arrives.
  // Pass a cursor element and it rides along just after the last letter.
  function type(el, text, perSecond = 40, cursor = null) {
    el.textContent = "";
    const shown = document.createElement("span"), rest = document.createElement("span");
    rest.style.opacity = 0; rest.textContent = text;
    el.append(shown, ...(cursor ? [cursor] : []), rest);
    let n = 0;
    return new Promise((done) => {
      const tick = setInterval(() => {
        n += 1; shown.textContent = text.slice(0, n); rest.textContent = text.slice(n);
        if (n >= text.length) { clearInterval(tick); done(); }
      }, 1000 / perSecond);
      app.onLeave(() => clearInterval(tick));
    });
  }

  // A steady random number from a string, so a pile looks the same each time.
  function seeded(text) {
    let h = 2166136261;
    for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  }

  // The pile of prints from the home screen: the first few fanned on top,
  // the rest tucked under. New ones drop in from above.
  function pile(into, photos, { max = 14 } = {}) {
    const have = new Set([...into.children].map((c) => c.dataset.id));
    photos.slice(0, max).forEach((p, i) => {
      if (have.has(p.id)) return;
      const r = seeded(p.id);
      const top = i < 7;
      const print = document.createElement("div");
      print.className = "print"; print.dataset.id = p.id;
      print.style.setProperty("--x", ((r() - 0.5) * (top ? 42 : 12)).toFixed(1) + "%");
      print.style.setProperty("--y", ((r() - 0.5) * (top ? 30 : 10)).toFixed(1) + "%");
      print.style.setProperty("--r", ((r() - 0.5) * (top ? 44 : 12)).toFixed(1) + "deg");
      print.style.zIndex = top ? 20 - i : 1;
      print.style.animationDelay = Math.min(i, 10) * 70 + "ms";
      const img = document.createElement("img"); img.src = p.src; img.alt = "";
      print.appendChild(img);
      into.appendChild(print);
    });
  }

  // The floating tab bar: three icons, no labels.
  const ICONS = {
    home: `<svg viewBox="0 0 28 28"><rect x="6.5" y="4" width="15" height="20" rx="1.6"/><path d="M9.500 8.200h9M9.500 19.500h5"/></svg>`,
    stack: `<svg viewBox="0 0 28 28"><path d="M6.500 23V8M10.500 23V5M14.500 23V9.500M18.200 23l-1.500-14.500 3.200-.400L21.500 22.600"/></svg>`,
    you: `<svg viewBox="0 0 28 28"><circle cx="14" cy="10" r="4"/><path d="M6.500 23c.700-4 3.700-6.200 7.500-6.200s6.800 2.200 7.500 6.200"/></svg>`,
  };
  let lastTab = null;          // the tab they were on, so the marker can slide from it
  function tabs(screen, active) {
    const bar = document.createElement("nav");
    bar.className = "tabbar";
    bar.innerHTML = `<i class="ind"></i>` + Object.entries(ICONS).map(([name, svg]) => `<button data-go="${name}" class="${name === active ? "on" : ""}" aria-label="${name}">${svg}</button>`).join("");
    screen.appendChild(bar);
    // The soft blue marker slides from the tab they came from to the one they are on.
    const ind = bar.querySelector(".ind"), at = (name) => bar.querySelector(`[data-go="${name}"]`);
    const put = (name) => { const b = at(name); if (b) ind.style.transform = `translateX(${b.offsetLeft + b.offsetWidth / 2 - 38}px)`; };
    setTimeout(() => {
      if (lastTab && lastTab !== active && !app.still) { ind.style.transition = "none"; put(lastTab); void ind.offsetWidth; ind.style.transition = ""; }
      put(active); ind.classList.add("set"); lastTab = active;
    }, 0);
    bar.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b && b.dataset.go !== active) { e.stopPropagation(); app.go(b.dataset.go, "fade"); } }, true);
  }

  // A photo resolving out of printed dots: a few big dots first, then
  // more and finer ones, until they close up into the picture.
  // `box` is the photo's box on the page (the dots are drawn over it),
  // `aspect` is the box's width divided by its height.
  async function halftone(box, photo, aspect, ms = 1700) {
    const img = new Image(); img.src = photo.src;
    try { await img.decode(); } catch (_) { return; }
    const W = box.clientWidth, H = box.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!W || !H) return;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    Object.assign(canvas.style, { position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 2, background: "#fff" });
    const ctx = canvas.getContext("2d");
    // A small copy of the photo, cropped the way the box crops it, to read colours from.
    const c = Magazine.cropBox(photo, aspect, 1), SW = 128, SH = Math.max(8, Math.round(128 / aspect));
    const small = document.createElement("canvas"); small.width = SW; small.height = SH;
    const sctx = small.getContext("2d", { willReadFrequently: true });
    sctx.drawImage(img, c.x * SW, c.y * SH, c.w * SW, c.h * SH);
    const px = sctx.getImageData(0, 0, SW, SH).data;
    box.appendChild(canvas);

    const steps = [9, 15, 25, 40, 64, 104];      // dots across, coarse to fine
    const began = performance.now();
    return new Promise((done) => {
      const draw = () => {
        const t = Math.min(1, (performance.now() - began) / ms);
        const at = Math.min(steps.length - 1, Math.floor(t * steps.length)), within = t * steps.length - at;
        const cols = steps[at], cell = canvas.width / cols, rows = Math.ceil(canvas.height / cell);
        const r = cell * (0.28 + 0.46 * Math.min(1, within * 1.25));   // each dot swells until it meets its neighbours
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
          const x = (col + 0.5) * cell, y = (row + 0.5) * cell;
          const sx = Math.min(SW - 1, Math.floor(x / canvas.width * SW)), sy = Math.min(SH - 1, Math.floor(y / canvas.height * SH)), i = (sy * SW + sx) * 4;
          ctx.fillStyle = `rgb(${px[i]},${px[i + 1]},${px[i + 2]})`;
          ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
        }
        if (t >= 1) {
          clearInterval(tick);
          canvas.style.transition = "opacity .5s"; canvas.style.opacity = 0;
          setTimeout(() => { canvas.remove(); done(); }, 520);
        }
      };
      const tick = setInterval(draw, 33);
      app.onLeave(() => clearInterval(tick));
      draw();
    });
  }

  // The rest of the magazine, held back until it is theirs: every other
  // page as a small soft tile, a mosaic of their own pages. Each tile is
  // the real page, drawn tiny and softened: it shows how much is in there
  // and that the colours are theirs, while nothing of the design can be read.
  function sealedCard(issue) {
    issue = issue || app.issue();
    const open = new Set(app.openLeaves().map((l) => l.number));
    const rest = Magazine.leaves().filter((l) => l.number > 0 && !open.has(l.number));
    const el = document.createElement("div");
    el.className = "sealed";
    el.dataset.label = "The rest";
    const grid = document.createElement("div"); grid.className = "sealed-grid";
    // Six, seven or eight across: whichever leaves the fullest last row, so no tile is stranded on a row of its own.
    const full = (c) => ((rest.length % c) || c) / c;
    grid.style.setProperty("--cols", [7, 6, 8].reduce((best, c) => (full(c) > full(best) ? c : best)));
    rest.forEach((leaf, i) => {
      const tile = document.createElement("i"); tile.style.setProperty("--i", i);
      tile.appendChild(Magazine.draw(leaf.page, issue, { show: leaf.show, words: false }));
      grid.appendChild(tile);
    });
    el.appendChild(grid);
    el.insertAdjacentHTML("beforeend", `<p class="why"><b>${rest.length} more pages</b>The design is a surprise until you order.</p>`);
    return el;
  }

  // What is shown before paying: their cover, the inside pages that are
  // open (the first three, unless the option says otherwise), and the
  // rest held back. Each piece carries a label for the line underneath.
  function preview(into, issue) {
    issue = issue || app.issue();
    const cover = Magazine.draw(Magazine.pages()[0], issue);
    cover.classList.add("leaf"); cover.dataset.label = "Cover";
    into.append(cover);
    const open = app.openLeaves(), drawn = new Set();
    for (const leaf of open) {
      if (drawn.has(leaf.page)) continue;
      // A spread with both halves open is shown whole; otherwise one page at a time.
      const whole = leaf.page.pageSpan === 2 && open.filter((l) => l.page === leaf.page).length === 2;
      const el = Magazine.draw(leaf.page, issue, whole ? {} : { show: leaf.show });
      el.classList.add("leaf"); if (whole) { el.classList.add("spread"); drawn.add(leaf.page); }
      el.dataset.label = whole ? `Pages ${leaf.number} and ${leaf.number + 1} of 32` : `Page ${leaf.number} of 32`;
      into.append(el);
    }
    into.append(sealedCard(issue));
    setTimeout(() => Magazine.fit(into), 30);
    return cover;
  }

  // Anything on the page (the wordmark, say) appearing out of printed dots:
  // seen through one even screen of dots that swell smoothly from nothing
  // until they meet and close up. One grid and one steady motion, so
  // nothing jumps or flickers on the way.
  function dotsIn(el, ms = 1200, cell = 7) {
    return new Promise((done) => {
      const began = performance.now(), full = cell * 0.74;       // at 0.71 of a cell the dots have closed every gap
      const set = (image, size) => { el.style.webkitMaskImage = el.style.maskImage = image; el.style.webkitMaskSize = el.style.maskSize = size; el.style.webkitMaskPosition = el.style.maskPosition = "center"; };
      const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      const draw = () => {
        const t = Math.min(1, (performance.now() - began) / ms), r = full * ease(t);
        set(`radial-gradient(circle at center, #000 ${r.toFixed(2)}px, transparent ${(r + 0.9).toFixed(2)}px)`, `${cell}px ${cell}px`);
        if (t >= 1) { clearInterval(tick); set("none", "auto"); done(); }
      };
      const tick = setInterval(draw, 16);
      app.onLeave(() => clearInterval(tick));
      draw();
    });
  }

  // Anything on the page appearing out of fine grain, the way ink builds
  // up in a print: tiny specks, all the same size, scattered at random.
  // More and more of them arrive until there are no gaps left. The specks
  // never grow, so it stays grainy from the first moment to the last.
  // `cell` is the size of one speck in points.
  function grainIn(el, ms = 2200, cell = 2) {
    return new Promise((done) => {
      const cols = Math.ceil(el.offsetWidth / cell), rows = Math.ceil(el.offsetHeight / cell);
      if (!cols || !rows) return done();
      // When each speck arrives: its own random moment between 0 and 1.
      const when = new Float32Array(cols * rows).map(() => Math.random());
      const small = document.createElement("canvas"); small.width = cols; small.height = rows;
      const sctx = small.getContext("2d"), px = sctx.createImageData(cols, rows);
      const big = document.createElement("canvas"); big.width = cols * cell * 2; big.height = rows * cell * 2;
      const bctx = big.getContext("2d"); bctx.imageSmoothingEnabled = false;       // specks stay sharp-edged
      const set = (image) => { el.style.webkitMaskImage = el.style.maskImage = image; el.style.webkitMaskSize = el.style.maskSize = `${cols * cell}px ${rows * cell}px`;
                               el.style.webkitMaskPosition = el.style.maskPosition = "0 0"; el.style.webkitMaskRepeat = el.style.maskRepeat = "no-repeat"; };
      const began = performance.now();
      const draw = () => {
        const t = Math.min(1, (performance.now() - began) / ms), share = t * t * (3 - 2 * t);     // slow to start, slow to finish
        for (let i = 0; i < when.length; i++) px.data[i * 4 + 3] = when[i] <= share ? 255 : 0;
        sctx.putImageData(px, 0, 0);
        bctx.clearRect(0, 0, big.width, big.height); bctx.drawImage(small, 0, 0, big.width, big.height);
        if (t >= 1) { clearInterval(tick); el.style.webkitMaskImage = el.style.maskImage = "none"; return done(); }
        set(`url(${big.toDataURL()})`);
      };
      const tick = setInterval(draw, 33);
      app.onLeave(() => clearInterval(tick));
      draw();
    });
  }

  // A number rolling to a new value: only the digits that change move.
  function roll(el, to) {
    const from = el.dataset.now || ""; el.dataset.now = to;
    if (!from || from === to || app.still) { el.textContent = to; return; }
    const up = parseFloat(to.replace(/[^0-9.]/g, "")) >= parseFloat(from.replace(/[^0-9.]/g, ""));
    const n = Math.max(from.length, to.length), a = from.padStart(n), b = to.padStart(n);
    const ch = (c) => (c === " " ? "&nbsp;" : c);
    el.innerHTML = [...b].map((c, i) => a[i] === c ? `<span class="col">${ch(c)}</span>`
      : `<span class="col"><span class="strip ${up ? "up" : "down"}" style="animation-delay:${i * 45}ms"><span>${ch(up ? a[i] : c)}</span><span>${ch(up ? c : a[i])}</span></span></span>`).join("");
  }

  // The colours of a photo, for tinting things with the customer's own
  // pictures: `colors` are its liveliest ones, brightened a little (the
  // first three, `main`, are kept apart in hue), and `avg` is its average.
  const palettes = new Map();
  async function palette(src) {
    if (palettes.has(src)) return palettes.get(src);
    const out = { colors: ["#fca81f", "#e5432d", "#2973ed", "#2f9e62"], main: ["#fca81f", "#e5432d", "#2973ed"], avg: "#d8d8dc" };
    try {
      const img = new Image(); img.src = src; await img.decode();
      const N = 8, c = document.createElement("canvas"); c.width = N; c.height = N;
      const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, N, N);
      const d = g.getImageData(0, 0, N, N).data, found = [];
      let R = 0, G = 0, B = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] / 255, gr = d[i + 1] / 255, b = d[i + 2] / 255; R += d[i]; G += d[i + 1]; B += d[i + 2];
        const max = Math.max(r, gr, b), min = Math.min(r, gr, b), l = (max + min) / 2, span = max - min;
        const sat = span === 0 ? 0 : span / (1 - Math.abs(2 * l - 1));
        const hue = span === 0 ? 0 : max === r ? ((gr - b) / span + 6) % 6 : max === gr ? (b - r) / span + 2 : (r - gr) / span + 4;
        found.push({ h: hue * 60, s: sat, l, live: sat * (1 - Math.abs(l - 0.55)) });
      }
      found.sort((a, b) => b.live - a.live);
      const paint = (f) => `hsl(${f.h.toFixed(0)} ${(Math.min(1, f.s * 1.5 + 0.1) * 100).toFixed(0)}% ${(Math.min(0.72, Math.max(0.46, f.l)) * 100).toFixed(0)}%)`;
      const apart = (a, b) => Math.min(Math.abs(a.h - b.h), 360 - Math.abs(a.h - b.h));
      const main = [];
      for (const f of found) { if (main.length < 3 && main.every((m) => apart(m, f) > 28)) main.push(f); }
      while (main.length < 3) main.push(found[main.length]);
      out.colors = found.slice(0, 14).map(paint); out.main = main.map(paint);
      out.avg = `rgb(${Math.round(R / (N * N))},${Math.round(G / (N * N))},${Math.round(B / (N * N))})`;
    } catch (_) {}
    palettes.set(src, out);
    return out;
  }

  // Small copies of photos, for places that show many at once (the grid of
  // every picked photo). A full-size photo has to be unpacked before it
  // can be drawn, and thirty-four of them unpacking at once is what makes
  // a grid stutter as it opens; a small copy draws at once.
  const thumbs = new Map();
  const thumbKey = (p) => p.id + "|" + p.src;
  const thumb = (p) => thumbs.get(thumbKey(p)) || p.src;
  async function makeThumbs(photos, size = 264) {
    let made = 0;
    for (const p of photos) {
      if (thumbs.has(thumbKey(p)) || !p.src) continue;
      try {
        const img = new Image(); img.src = p.src; await img.decode();
        const k = Math.min(1, size / Math.min(img.naturalWidth, img.naturalHeight));       // the short side ends up `size` pixels
        const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
        if (blob) { thumbs.set(thumbKey(p), URL.createObjectURL(blob)); made += 1; }
      } catch (_) {}
    }
    return made;
  }

  // A handful of small paper tiles thrown out from the middle of `host`
  // (a mosaic, tossed): they fly up and out, turn, and fall away.
  function burst(host, colors, n = 38) {
    if (app.still || app.bare) return;
    const r = seeded("burst" + Date.now());
    for (let i = 0; i < n; i++) {
      const t = document.createElement("i"); t.className = "tile";
      const size = 6 + r() * 7, angle = r() * Math.PI * 2, far = 90 + r() * 130;
      const dx = Math.cos(angle) * far, dy = Math.sin(angle) * far * 0.8 - 40, turn = (r() - 0.5) * 720;
      t.style.cssText = `width:${size}px;height:${size}px;background:${colors[i % colors.length]}`;
      host.appendChild(t);
      const move = (x, y, deg, k) => `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) rotate(${deg}deg) scale(${k})`;
      t.animate([{ transform: move(0, 0, 0, 0.3), opacity: 1 },
                 { transform: move(dx * 0.85, dy * 0.85, turn * 0.6, 1), opacity: 1, offset: 0.4, easing: "cubic-bezier(.4,0,.9,.6)" },
                 { transform: move(dx, dy + 150 + r() * 80, turn, 0.9), opacity: 0 }],
                { duration: 1300 + r() * 600, delay: r() * 90, easing: "cubic-bezier(.1,.8,.3,1)", fill: "both" }).onfinish = () => t.remove();
    }
  }

  // Lets a flat piece be tilted under a finger or the mouse, as if held:
  // it leans toward the touch and a highlight slides across it, then it
  // settles back. A drag on it tilts; a plain tap still counts as a tap.
  function tilt(el, { max = 16 } = {}) {
    if (app.still) return;
    const gloss = document.createElement("i"); gloss.className = "gloss"; el.appendChild(gloss);
    el.classList.add("tilts");
    let moved = 0, start = null;
    const lean = (e) => {
      const b = el.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - 0.5, y = (e.clientY - b.top) / b.height - 0.5;
      const cx = Math.max(-0.7, Math.min(0.7, x)), cy = Math.max(-0.7, Math.min(0.7, y));
      el.style.setProperty("--tx", (-cy * max).toFixed(1) + "deg"); el.style.setProperty("--ty", (cx * max).toFixed(1) + "deg");
      el.style.setProperty("--gx", (50 + cx * 90).toFixed(0) + "%"); el.style.setProperty("--gy", (50 + cy * 90).toFixed(0) + "%");
      el.classList.add("held");
    };
    const rest = () => { el.classList.remove("held"); el.style.setProperty("--tx", "0deg"); el.style.setProperty("--ty", "0deg"); start = null; };
    el.addEventListener("pointerdown", (e) => { start = { x: e.clientX, y: e.clientY }; moved = 0; try { el.setPointerCapture(e.pointerId); } catch (_) {} lean(e); });
    el.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || start) { if (start) moved = Math.max(moved, Math.hypot(e.clientX - start.x, e.clientY - start.y)); lean(e); } });
    el.addEventListener("pointerup", rest); el.addEventListener("pointercancel", rest); el.addEventListener("pointerleave", () => { if (!start) rest(); });
    // After a real drag the tap that follows is swallowed, so tilting never opens anything by accident.
    el.addEventListener("click", (e) => { if (moved > 10) { e.stopPropagation(); e.preventDefault(); } moved = 0; }, true);
  }

  return { cover, type, seeded, pile, tabs, halftone, dotsIn, grainIn, roll, sealedCard, preview, palette, burst, tilt, thumb, makeThumbs };
})();
