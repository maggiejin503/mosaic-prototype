// Touch feedback: small taps felt through the phone. No sound, ever.
//
// Four kinds, named for what they are for. In the real app each maps to
// one of Apple's own:
//   tick     something small snapped into place   (selection changed)
//   tap      a step forward                       (light impact)
//   thud     something landed                     (medium impact)
//   success  it worked                            (success notification)
//
// In a browser the phone decides what is possible:
//   Android  vibrates for a few thousandths of a second.
//   iPhone   Safari has no vibration control, but toggling one of its
//            switch controls gives a tick, so a hidden one is toggled.
//            Every kind feels the same there; "success" is two in a row.
//   Mac      nothing to feel, so a small label under the phone shows which
//            kind fired, for designing where they go.

const Haptics = (() => {
  const KINDS = {
    tick:    { android: 6,            iphone: 1 },
    tap:     { android: 12,           iphone: 1 },
    thud:    { android: 26,           iphone: 1 },
    success: { android: [12, 70, 20], iphone: 2 },
  };
  let last = 0, label = null, labelTimer;

  function iphoneTick() {
    try {
      const wrap = document.createElement("label");
      wrap.setAttribute("aria-hidden", "true"); wrap.style.display = "none";
      const input = document.createElement("input");
      input.type = "checkbox"; input.setAttribute("switch", "");
      wrap.appendChild(input); document.head.appendChild(wrap);
      wrap.click();
      document.head.removeChild(wrap);
    } catch (_) {}
  }

  function fire(kind) {
    if (typeof app !== "undefined" && (app.opt("touch") === "off" || app.bare)) return;
    const now = Date.now();
    if (now - last < 35) return;          // never a buzz: taps stay apart
    last = now;
    const k = KINDS[kind];
    if (navigator.maxTouchPoints > 0) {
      if (navigator.vibrate) { try { navigator.vibrate(k.android); } catch (_) {} }
      else { iphoneTick(); if (k.iphone > 1) setTimeout(iphoneTick, 110); }
    }
    // On the Mac: say which one fired.
    label = label || document.querySelector(".felt");
    if (label) {
      label.textContent = kind; label.dataset.kind = kind;
      label.classList.remove("on"); void label.offsetWidth; label.classList.add("on");
      clearTimeout(labelTimer); labelTimer = setTimeout(() => label.classList.remove("on"), 700);
    }
  }

  return { tick: () => fire("tick"), tap: () => fire("tap"), thud: () => fire("thud"), success: () => fire("success") };
})();
