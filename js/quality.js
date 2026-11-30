// Checks whether a photo will print well where it has been placed.
//
// Three things are looked at, all from the photo itself:
//   size        enough pixels for how big its box prints (zoom counts)
//   sharpness   how much fine detail there is (a blurry photo has little)
//   brightness  very dark photos print darker still
//
// The limits below are first guesses. They want tuning against real
// printed copies: raise or lower them here and every screen follows.

const Quality = (() => {
  const LIMITS = {
    good: 180,     // dots per inch at or above this prints sharp
    poor: 110,     // below this it will look blurry
    blurry: 100,   // sharpness score below this looks out of focus
    dark: 38,      // average brightness (0 to 255) below this is very dark
  };

  // The photo as it came off the camera roll. (The prototype keeps a
  // smaller copy to draw with; the original's size is remembered.)
  const original = (p) => ({ w: p.ow || p.w * 3.2, h: p.oh || p.h * 3.2 });

  // Looks at the pixels once and remembers two numbers on the photo.
  async function measure(photo) {
    if (photo.sharp != null && photo.bright != null) return photo;
    try {
      const img = new Image(); img.src = photo.src; await img.decode();
      const W = 256, H = Math.max(8, Math.round(W * img.naturalHeight / img.naturalWidth));
      const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, W, H);
      const data = ctx.getImageData(0, 0, W, H).data;
      const grey = new Float32Array(W * H);
      let light = 0;
      for (let i = 0; i < W * H; i++) { grey[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114; light += grey[i]; }
      // How much each pixel differs from its four neighbours: lots of
      // difference means crisp edges, little means blur.
      let sum = 0, squares = 0, n = 0;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x, v = grey[i - 1] + grey[i + 1] + grey[i - W] + grey[i + W] - 4 * grey[i];
        sum += v; squares += v * v; n += 1;
      }
      photo.sharp = Math.round(squares / n - (sum / n) ** 2);
      photo.bright = Math.round(light / (W * H));
    } catch (_) { photo.sharp = null; photo.bright = null; }
    return photo;
  }

  // Dots per inch the photo gets in a box, after cropping and zoom.
  function dpi(photo, slot) {
    const crop = Magazine.cropBox(photo, slot.aspect, 1);
    return Math.round(original(photo).w / (slot.inches.w * crop.w));
  }

  const inches = (n) => { const r = Math.round(n * 2) / 2; return `${r} inch${r === 1 ? "" : "es"}`; };

  // What the customer is told about one photo in one box.
  // level: "good", "soft" (might disappoint) or "poor" (will disappoint).
  function verdict(photo, slot) {
    const issues = [], d = dpi(photo, slot), o = original(photo);
    const zoomed = (photo.zoom || 1) > 1.05;
    if (d < LIMITS.poor) issues.push({ kind: "small", level: "poor", title: zoomed ? "Zoomed in too far" : "Too small for this spot",
      detail: `It’s ${Math.round(o.w)} × ${Math.round(o.h)} pixels. Printed ${inches(slot.inches.w)} wide${zoomed ? " at this zoom" : ""}, it will look blurry.` });
    else if (d < LIMITS.good) issues.push({ kind: "small", level: "soft", title: zoomed ? "Zoomed in a lot" : "A little small for this spot",
      detail: `It’s ${Math.round(o.w)} × ${Math.round(o.h)} pixels. Printed ${inches(slot.inches.w)} wide${zoomed ? " at this zoom" : ""}, it may look soft.` });
    if (photo.sharp != null && photo.sharp < LIMITS.blurry) issues.push({ kind: "blurry", level: "soft", title: "Looks out of focus",
      detail: "Blur shows more on paper than it does on a screen." });
    if (photo.bright != null && photo.bright < LIMITS.dark) issues.push({ kind: "dark", level: "soft", title: "Very dark",
      detail: "Ink prints darker than a screen glows. Detail in the shadows may be lost." });
    const level = issues.some((i) => i.level === "poor") ? "poor" : issues.length ? "soft" : "good";
    return { dpi: d, level, issues, label: level === "good" ? "Prints sharp" : level === "soft" ? "May print soft" : "Will print blurry" };
  }

  // Every placed photo that needs a look. Ones the customer chose to keep
  // as they are (in that same box) aren't asked about again.
  function flagged({ includeKept = false } = {}) {
    const out = [], state = app.state;
    for (const slot of Magazine.slots()) {
      const photo = app.photo(state.layout[slot.id]);
      if (!photo) continue;
      const v = verdict(photo, slot);
      if (!v.issues.length) continue;
      const kept = photo.kept === slot.id;
      if (kept && !includeKept) continue;
      out.push({ slot, photo, verdict: v, kept });
    }
    return out;
  }

  // A smaller box where a too-small photo would print sharp, and whose own
  // photo is big enough to take the larger box in exchange.
  function smallerSpot(slotId) {
    const all = Magazine.slots(), from = all.find((s) => s.id === slotId), state = app.state;
    const photo = app.photo(state.layout[slotId]);
    if (!from || !photo) return null;
    const plain = { ...photo, zoom: 1 };
    const shape = (s) => (s.aspect < 0.95 ? "tall" : s.aspect > 1.05 ? "wide" : "square");
    const fits = all.filter((to) => {
      if (to.id < 0 || to.id === slotId || to.inches.w * to.inches.h >= from.inches.w * from.inches.h) return false;
      const other = app.photo(state.layout[to.id]);
      if (!other) return false;
      return dpi(plain, to) >= LIMITS.good && dpi({ ...other, zoom: 1 }, from) >= LIMITS.good;
    });
    // Prefer a box of the same shape, then the biggest that works.
    fits.sort((a, b) => (shape(b) === shape(from)) - (shape(a) === shape(from)) || b.inches.w * b.inches.h - a.inches.w * a.inches.h);
    return fits[0] || null;
  }

  // "Page 12", "Pages 6–7", "Cover": where a box is, in the customer's words.
  function where(slot) {
    const page = Magazine.pageNamed(slot.page);
    if (page.kind === "cover") return "Cover";
    if (page.kind === "cover-inside") return "Inside cover";
    if (page.pageSpan === 2) return `Page ${page.firstPage + (slot.frame.x + slot.frame.w / 2 > 0.5 ? 1 : 0)}`;
    return `Page ${page.firstPage}`;
  }

  return { LIMITS, measure, dpi, verdict, flagged, smallerSpot, where, original };
})();
