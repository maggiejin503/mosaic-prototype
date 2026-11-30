// Draws magazine pages in HTML.
//
// It reads the same design file the app and the printer read (the one
// published from Figma), so a page here is laid out like the real one:
// the artwork, the photo boxes, the shapes, the words.
// It is a close sketch, not the print renderer: text fitting is simpler.
//
// Use:
//   await Magazine.load();                       // once
//   const el = Magazine.draw(page, issue);       // one page, spread or cover
//   Magazine.fit(el);                            // after it is on screen
//
// `issue` is { photos: { <box number>: photo }, name, dedication }
// and a photo is { src, w, h, fx, fy, caption, note, takenAt, place }.

const Magazine = (() => {
  const BASE = "assets/magazine/";
  let design = null;

  async function load(month = "2026-11") {
    if (design) return design;
    design = await (await fetch(`${BASE}${month}.json`)).json();
    return design;
  }

  const FONTS = {
    "Instrument Serif": "'Instrument Serif', Georgia, serif",
    "Inter": "Inter, sans-serif",
    "Helvetica": "Helvetica, Arial, sans-serif",
    "Arial": "Arial, Helvetica, sans-serif",
    "Covered By Your Grace": "'Covered By Your Grace', cursive",
    "Jacquarda Bastarda 9": "'Jacquarda Bastarda 9', serif",
    "Inria Serif": "'Inria Serif', Georgia, serif",
  };
  const WEIGHTS = { Light: 300, Regular: 400, Medium: 500, SemiBold: 600, Bold: 700 };

  // Words a box fills in by itself: a date, or who the issue is for.
  function autoText(source, photo, issue) {
    if (source === "name") return issue.name || "";
    if (source === "for") return (issue.dedication || "").trim() || issue.name || "";
    if (source === "place") return photo?.place || "";
    const when = photo?.takenAt ? new Date(photo.takenAt) : null;
    if (!when || isNaN(when)) return "";
    const f = (o) => new Intl.DateTimeFormat("en-US", o).format(when);
    return ({
      "date": f({ day: "numeric", month: "long" }),
      "date-full": f({ weekday: "long", day: "numeric", month: "long", year: "numeric" }),
      "weekday": f({ weekday: "long" }),
      "time": f({ hour: "numeric", minute: "2-digit" }),
      "month": f({ month: "long", year: "numeric" }),
    })[source] || "";
  }

  function wordsFor(slot, issue) {
    const photo = issue.photos[slot.photo];
    if (slot.source === "fixed") return slot.text || "";
    if (slot.source) return autoText(slot.source, photo, issue);
    if (!photo) return "";
    return slot.role === "description" ? (photo.note || "") : (photo.caption || "");
  }

  const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  const pct = (n) => (n * 100).toFixed(4) + "%";
  function place(e, frame, rotation, z) {
    Object.assign(e.style, { left: pct(frame.x), top: pct(frame.y), width: pct(frame.w), height: pct(frame.h), zIndex: z });
    if (rotation) e.style.transform = `rotate(${-rotation}deg)`;
  }

  // Where a photo sits inside its box, as shares of the box: it covers the
  // box (larger still if the person zoomed in), and the point they care
  // about (fx, fy) is brought as near the middle as it can go.
  function cropBox(photo, boxW, boxH) {
    const pr = (photo.w || 4) / (photo.h || 3), br = boxW / boxH, zoom = Math.max(1, photo.zoom || 1);
    let w, h;
    if (pr > br) { h = 1; w = pr / br; } else { w = 1; h = br / pr; }
    w *= zoom; h *= zoom;
    const x = Math.min(0, Math.max(1 - w, 0.5 - (photo.fx ?? 0.5) * w));
    const y = Math.min(0, Math.max(1 - h, 0.5 - (photo.fy ?? 0.5) * h));
    return { w, h, x, y };
  }
  function cropStyle(photo, boxW, boxH) {
    const c = cropBox(photo, boxW, boxH);
    return { width: pct(c.w), height: pct(c.h), left: pct(c.x), top: pct(c.y) };
  }

  // page: one entry of design.pages.
  // opts.show: "all", "left" or "right": which half of a spread or of the
  //   cover wrap to show. The cover shows its front (the right half) unless told.
  // opts.words: false leaves the text boxes out.
  function draw(page, issue, opts = {}) {
    // The cover and its inside are each drawn as one wide sheet: outside,
    // back cover on the left and front on the right; inside, the inside
    // front cover on the left.
    const isCover = page.kind === "cover", isInside = page.kind === "cover-inside";
    const wide = isCover || isInside || page.pageSpan === 2;
    const show = wide ? (opts.show || (isCover ? "right" : isInside ? "left" : "all")) : "all";
    const sheetRatio = (wide ? 1600 : 800) / (isCover || isInside ? 1036 : 1029);

    const outer = el("div", "mag-page");
    outer.dataset.page = page.name;
    outer.style.aspectRatio = String(show === "all" ? sheetRatio : sheetRatio / 2);

    const sheet = el("div", "mag-sheet");
    sheet.style.width = show === "all" ? "100%" : "200%";
    sheet.style.left = show === "right" ? "-100%" : "0";
    outer.appendChild(sheet);

    if (page.preview) {
      const art = el("img", "mag-art");
      art.src = BASE + page.preview; art.alt = ""; art.draggable = false;
      sheet.appendChild(art);
    }
    for (const layer of page.layers || []) {
      const over = el("img", "mag-art");
      over.src = BASE + layer.preview; over.alt = ""; over.draggable = false;
      over.style.zIndex = layer.after * 2 + 1;
      sheet.appendChild(over);
    }

    for (const slot of page.photoSlots || []) {
      const box = el("div", "mag-photo");
      box.dataset.slot = slot.id;
      place(box, slot.frame, slot.rotation, slot.z * 2);
      if (slot.maskPreview) {
        const m = `url("${BASE}${slot.maskPreview}")`;
        box.style.webkitMaskImage = m; box.style.maskImage = m;
      }
      const photo = issue.photos[slot.id];
      if (photo) {
        const img = el("img");
        img.src = photo.src; img.alt = ""; img.draggable = false;
        const boxW = slot.frame.w * sheetRatio, boxH = slot.frame.h;
        Object.assign(img.style, cropStyle(photo, boxW, boxH));
        if (slot.mono) img.style.filter = "grayscale(1)";
        box.appendChild(img);
      } else {
        box.classList.add("empty");
      }
      sheet.appendChild(box);
    }

    if (opts.words !== false) {
      for (const slot of page.textSlots || []) {
        // Words the writer hasn't written yet (nobody has paid for them)
        // show as grey bars where they will go. Dates and names, which
        // cost nothing, are always there.
        const waiting = issue.pendingWords && !slot.source;
        const text = waiting ? "" : wordsFor(slot, issue);
        const s = slot.style || {};
        const box = el("div", "mag-text");
        box.dataset.role = slot.role; box.dataset.photo = slot.photo;
        if (slot.source) box.dataset.source = slot.source;
        if (s.fill) box.dataset.fill = "1";
        place(box, slot.frame, slot.rotation, slot.z * 2);
        Object.assign(box.style, {
          fontFamily: FONTS[s.family] || "Inter, sans-serif",
          fontWeight: WEIGHTS[String(s.weight).replace(/\s*Italic/, "") || "Regular"] || 400,
          fontStyle: /Italic/.test(s.weight) ? "italic" : "normal",
          color: s.colour || "#121212",
          textAlign: (s.align || "LEFT").toLowerCase() === "justified" ? "justify" : (s.align || "LEFT").toLowerCase(),
          justifyContent: { TOP: "flex-start", CENTER: "center", BOTTOM: "flex-end" }[s.valign] || "flex-start",
          textTransform: s.textCase === "UPPER" ? "uppercase" : s.textCase === "LOWER" ? "lowercase" : "none",
        });
        box.style.setProperty("--size", (s.sizeRatio * 100).toFixed(4));
        box.style.setProperty("--lead", ((s.lineHeightRatio || s.sizeRatio * 1.2) * 100).toFixed(4));
        box.style.setProperty("--track", ((s.letterSpacingRatio || 0) * 100).toFixed(4));
        const span = el("span"); span.textContent = text;
        box.appendChild(span);
        if (!text) box.classList.add("empty");
        if (waiting) box.classList.add("pending");
        sheet.appendChild(box);
      }
    }
    return outer;
  }

  // Makes words fit their boxes: a line that runs over is set smaller, and
  // a "fill" box (the scribbled caption on page 10) is set as large as fits.
  // Call it once the page is on screen; sizes then follow the page as it scales.
  function fit(root = document) {
    const boxes = root.querySelectorAll(".mag-text:not(.empty)");
    for (const box of boxes) {
      const span = box.firstElementChild;
      const over = () => span.scrollWidth > box.clientWidth + 1 || span.offsetHeight > box.clientHeight + 1;
      if (!box.clientHeight) continue;
      if (box.dataset.fill) {
        let lo = 0.2, hi = 8;
        for (let i = 0; i < 12; i++) { const k = (lo + hi) / 2; box.style.setProperty("--k", k); if (over()) hi = k; else lo = k; }
        box.style.setProperty("--k", lo);
      } else {
        // One-line boxes (dates, short captions) are allowed to hang below
        // their box, as in print; only long text is shrunk.
        const lead = parseFloat(getComputedStyle(box).lineHeight) || 0;
        if (box.clientHeight < lead * 1.6) continue;
        let k = 1;
        box.style.setProperty("--k", k);
        while (over() && k > 0.5) { k -= 0.05; box.style.setProperty("--k", k); }
      }
    }
  }

  // The pages in reading order, as the book runs: cover first.
  function pages() {
    const all = design.pages;
    const cover = all.find((p) => p.kind === "cover");
    const insideCover = all.filter((p) => p.kind === "cover-inside");
    const inside = all.filter((p) => p.kind === "page" || p.kind === "spread")
      .sort((a, b) => (a.firstPage || 0) - (b.firstPage || 0));
    return [cover, ...insideCover, ...inside];
  }

  // Every photo box in the design: its shape, and how big it prints.
  // A page is 8.5 x 11 inches; a spread or the cover wrap is two of them.
  function slots() {
    const out = [];
    for (const page of design.pages) {
      const coverSheet = page.kind === "cover" || page.kind === "cover-inside";
      const wide = coverSheet || page.pageSpan === 2;
      const sheetRatio = (wide ? 1600 : 800) / (coverSheet ? 1036 : 1029);
      for (const s of page.photoSlots || []) {
        out.push({ id: s.id, page: page.name, frame: s.frame, sheetRatio, rotation: s.rotation || 0, mask: s.maskPreview || null,
                   aspect: (s.frame.w * sheetRatio) / s.frame.h,
                   inches: { w: s.frame.w * (wide ? 17 : 8.5), h: s.frame.h * 11 } });
      }
    }
    return out.sort((a, b) => a.id - b.id);
  }

  // Every single page as a reader turns them: the cover, then page 1, 2, 3…
  // A spread becomes its two halves. Each leaf says what to draw and how
  // to label it:  { page, show, number, label }.
  function leaves() {
    const out = [];
    for (const page of pages()) {
      if (page.kind === "cover") { out.push({ page, show: "right", number: 0, label: "Cover" }); continue; }
      if (page.kind === "cover-inside") { out.push({ page, show: "left", number: 0, label: "Inside front cover" }); continue; }
      if (page.pageSpan === 2) {
        out.push({ page, show: "left", number: page.firstPage, label: `Page ${page.firstPage}` });
        out.push({ page, show: "right", number: page.firstPage + 1, label: `Page ${page.firstPage + 1}` });
      } else out.push({ page, show: "all", number: page.firstPage, label: `Page ${page.firstPage}` });
    }
    return out;
  }
  const drawLeaf = (leaf, issue, opts = {}) => draw(leaf.page, issue, { ...opts, show: leaf.show });

  function pageNamed(name) { return design.pages.find((p) => p.name === name); }
  function pageOfSlot(id) { return design.pages.find((p) => (p.photoSlots || []).some((s) => s.id === id)); }
  function textSlotsFor(id) {
    const out = [];
    for (const page of design.pages) for (const t of page.textSlots || []) if (t.photo === id && !t.source) out.push({ page: page.name, role: t.role, max: t.style?.maxCharacters });
    return out;
  }

  return { load, draw, drawLeaf, crop: cropStyle, cropBox, fit, pages, leaves, slots, pageNamed, pageOfSlot, textSlotsFor, get design() { return design; } };
})();
