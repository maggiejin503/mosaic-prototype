// The prototype's engine. It does the plumbing so each screen file can be
// plain HTML:
//   - shows one screen at a time and moves between them (app.go)
//   - remembers what the "customer" has done (app.state), across reloads
//   - lets real photos be picked, and keeps them between reloads
//   - builds the panels either side of the phone
//
// In a screen's HTML:
//   data-go="next"            go to the next screen in the flow (or "back", or a screen's name)
//   data-set="plan=single"    remember a choice
//   data-on="plan=single"     gets the class "on" while that choice holds
//   data-show="plan=sub"      is only visible while that choice holds
//   data-opt="paywall=plans"  is only there when that option (right-hand panel) is on
//   data-text="total"         is filled with a live value (see vars below)
//   {{name}} {{month}} …      are filled in once, when the screen opens

const app = (() => {
  const params = new URLSearchParams(location.search);
  // With ?still in the address (used for checking layouts) the prototype
  // keeps its own separate memory, so testing never disturbs the real one.
  const KEY = params.has("still") || params.has("scratch") ? "mosaic-prototype-scratch" : "mosaic-prototype-v1";
  const bare = params.has("bare");           // one screen alone, for the board
  const fresh = () => ({ flow: "short", opts: {}, name: "", photos: [], layout: {}, plan: "sub", copies: 1,
                         dedication: "", paid: false, sent: false, signedIn: false, source: "none" });

  let state = fresh();
  try { Object.assign(state, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (_) {}
  if (!FLOWS[state.flow]) state.flow = "short";
  // Opening the address with ?first in it puts this browser back on a first issue, as a new
  // customer who hasn't paid (the same as the "Back to the first issue" button). Photos are kept.
  if (params.has("first")) {
    Object.assign(state, { issueNo: 1, done: [], moreCopies: 0, copies: 1, paid: false, sent: false, member: false, subscribed: false, skippedAccount: false, thanked: false });
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {}
    const rest = new URLSearchParams(location.search); rest.delete("first");       // the word comes out of the address, so a reload doesn't do it again
    history.replaceState(null, "", location.pathname + (rest.toString() ? "?" + rest : "") + location.hash);
  }
  // Once: anyone still on the longer flow from before is moved to the shorter one (the longer one stays in the menu).
  if (!state.seenShort) { state.seenShort = true; if (state.flow === "early") state.flow = "short"; }
  if (params.get("flow") && FLOWS[params.get("flow")]) state.flow = params.get("flow");

  function save() {
    if (bare) return;
    const keep = { ...state, photos: state.photos.map((p) => (p.key ? { ...p, src: null } : p)) };
    try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch (_) {}
  }

  // ── Picked photos are kept in the browser's own store, so a reload
  //    (which happens on every saved edit) doesn't lose them.
  const db = new Promise((resolve) => {
    try {
      const open = indexedDB.open("mosaic-prototype", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("photos");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => resolve(null);
    } catch (_) { resolve(null); }
  });
  const store = async (mode, fn) => {
    const d = await db; if (!d) return null;
    return new Promise((resolve) => {
      const tx = d.transaction("photos", mode); const req = fn(tx.objectStore("photos"));
      tx.oncomplete = () => resolve(req && req.result); tx.onerror = () => resolve(null);
    });
  };
  async function restorePhotos() {
    for (const p of state.photos) {
      if (!p.key) continue;
      const blob = await store("readonly", (s) => s.get(p.key));
      p.src = blob ? URL.createObjectURL(blob) : null;
    }
    const before = state.photos.length;
    state.photos = state.photos.filter((p) => p.src);
    if (state.photos.length !== before) arrange();
  }

  // ── The issue ──────────────────────────────────────────────────────

  // How many photos go inside the magazine. The cover is one more, chosen
  // separately from the camera roll: it is whichever photo sits in the
  // cover's place (layout[-1]). Everything else is "inside".
  const need = () => Magazine.slots().length - 1;
  const shape = (p) => (p.w / p.h < 0.95 ? "tall" : p.w / p.h > 1.05 ? "wide" : "square");
  const coverPhoto = () => state.photos.find((p) => p.id === state.layout[-1]) || null;
  const inside = () => state.photos.filter((p) => p.id !== state.layout[-1]);
  // Sets (or changes) the cover photo; the one it replaces is let go.
  function setCover(fresh) {
    const old = state.layout[-1];
    if (old && old !== fresh.id) state.photos = state.photos.filter((p) => p.id !== old);
    const i = state.photos.findIndex((p) => p.id === fresh.id);
    if (i >= 0) state.photos[i] = fresh; else state.photos.push(fresh);
    state.layout[-1] = fresh.id; state.assembled = false;
    save();
  }

  // Puts the inside photos in boxes: each box takes the next photo of its
  // own shape, so little is cropped away. The cover keeps its own photo.
  function arrange() {
    const pool = inside();
    const layout = {};
    const take = (i) => pool.splice(i < 0 ? 0 : i, 1)[0];
    if (coverPhoto()) layout[-1] = coverPhoto().id;      // the cover keeps its photo
    for (const slot of Magazine.slots()) {
      if (slot.id < 0 || !pool.length) continue;
      const want = slot.aspect < 0.95 ? "tall" : slot.aspect > 1.05 ? "wide" : "square";
      layout[slot.id] = take(pool.findIndex((p) => shape(p) === want)).id;
    }
    state.layout = layout;
    state.assembled = false; state.checked = false; state.written = false; state.words = null;
    save();
  }

  const photo = (id) => state.photos.find((p) => p.id === id);

  // What a photo's caption or description says right now.
  //   What the customer typed (photo.own) always wins, even if they emptied it.
  //   Otherwise the writer's words, but only once they asked for them: for
  //   the whole issue (state.written) or for this one photo (photo.ai).
  //   Otherwise nothing.
  // The writer's words sit in photo.caption / photo.note. In the real app
  // they would not exist until asked for; here they stand in for that.
  const word = (p, key, all) => (p.own && p.own[key] !== undefined ? p.own[key] : (all || state.written || p.ai ? p[key] || "" : ""));
  const display = (p, all) => ({ ...p, caption: word(p, "caption", all), note: word(p, "note", all) });
  // Text boxes that would print empty (someone writing their own hasn't got to them yet).
  function emptyWords() {
    const seen = new Set();
    for (const page of Magazine.design.pages) for (const t of page.textSlots || []) {
      const p = photo(state.layout[t.photo]);
      if (t.source || !p) continue;
      const key = t.role === "description" ? "note" : "caption";
      if (!word(p, key)) seen.add(t.photo + key);
    }
    return seen.size;
  }

  function issue(opts = {}) {
    const photos = {};
    for (const [slot, id] of Object.entries(state.layout)) { const p = photo(id); if (p) photos[slot] = display(p, opts.all); }
    // The words are written by the AI writer, which costs money per photo.
  // Until that has happened (the "Writing the words" screen), or the issue
  // is paid for, pages show bars where the words will go.
    return { photos, name: state.name || SAMPLE_PERSON.name.split(" ")[0], dedication: state.dedication, pendingWords: !state.written && !state.paid };
  }
  // What can be seen before paying.
  //   sealed(): only the cover and one chosen page; the rest is wrapped.
  //   peek():   in the older "blurred" version, how many pages can be read.
  const sealed = () => !state.paid && opt("preview") === "sealed";
  const peek = () => (state.paid ? 999 : 8);
  // The one inside page shown in full: the option if it was touched, else the month's own.
  // Which inside pages can be seen in full before paying: the option if it
  // was touched, else the month's own. "first 3" means pages 1 to 3;
  // anything else names one page (or one spread).
  const showcase = () => { const v = state.opts.showcase || MONTH.showcase; return /^first \d+$/.test(v) || Magazine.pageNamed(v) ? v : MONTH.showcase; };
  // Those pages, as single leaves in reading order, and as pages of the design.
  const openLeaves = () => {
    const v = showcase(), first = /^first (\d+)$/.exec(v), all = Magazine.leaves().filter((l) => l.number > 0);
    return first ? all.filter((l) => l.number <= Number(first[1])) : all.filter((l) => l.page === Magazine.pageNamed(v));
  };
  const openPages = () => [...new Set(openLeaves().map((l) => l.page))];
  // How many pages are held back until it is theirs.
  const wrapped = () => 32 - openLeaves().length;
  // A photo that has been replaced is let go: there are no spares to look after.
  function replacePhoto(slotId, fresh) {
    const old = state.layout[slotId];
    if (Number(slotId) === -1) return setCover(fresh);
    state.layout[slotId] = fresh.id;
    if (old && !Object.values(state.layout).includes(old)) state.photos = state.photos.filter((p) => p.id !== old);
    save();
  }

  // The sample photos: exactly as many as go inside, and (unless asked not
  // to, for the pick screen, where the cover comes next) the sample cover.
  function useSample({ cover = true } = {}) {
    state.photos = samplePhotos().slice(0, need());
    state.layout = {};
    if (cover) { state.photos.push(structuredClone(SAMPLE_COVER)); state.layout[-1] = SAMPLE_COVER.id; }
    state.source = "sample";
    arrange();
  }
  // An issue made of the sample photos, without touching the customer's own.
  function sampleIssue() {
    const keep = { photos: state.photos, layout: state.layout, source: state.source };
    useSample();
    const out = issue({ all: true });
    out.pendingWords = false;        // a finished sample, words and all
    Object.assign(state, keep); save();
    return out;
  }
  // Any screen can be opened cold (from the list, or on the board), so
  // each one can ask for an issue to exist.
  function ensureIssue() { if (!state.photos.length) useSample(); else if (!Object.keys(state.layout).length) arrange(); }
  // Screens past the cover step, opened cold with sample photos, borrow the sample cover.
  function ensureCover() { if (!coverPhoto() && state.source === "sample" && state.photos.length) setCover(structuredClone(SAMPLE_COVER)); }

  // ── Picking real photos ────────────────────────────────────────────

  async function shrink(file) {
    let bitmap;
    try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch (_) {
      // Older Safari: read it as an ordinary picture instead.
      try {
        bitmap = await new Promise((ok, no) => { const img = new Image(); img.onload = () => ok(img); img.onerror = no; img.src = URL.createObjectURL(file); });
      } catch (_) { return null; }
    }
    const bw = bitmap.naturalWidth || bitmap.width, bh = bitmap.naturalHeight || bitmap.height;
    const scale = Math.min(1, 1300 / Math.max(bw, bh));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bw * scale); canvas.height = Math.round(bh * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob && { blob, w: canvas.width, h: canvas.height, ow: bw, oh: bh };
  }

  // Opens the phone's (or computer's) photo picker. Calls `each(done, total)`
  // as photos come in, and resolves with how many were added.
  function pickPhotos({ max = 60, replace = true, each } = {}) {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file"; input.accept = "image/*"; input.multiple = max > 1;
      input.onchange = async () => {
        const files = [...input.files].slice(0, max);
        if (!files.length) return resolve([]);
        const kept = replace ? coverPhoto() : null;       // a cover already chosen stays when the inside photos are picked afresh
        if (replace && !kept && !(state.done || []).length) await store("readwrite", (s) => s.clear());
        const added = [];
        for (let i = 0; i < files.length; i++) {
          const small = await shrink(files[i]);
          if (small) {
            const key = "p" + Date.now().toString(36) + i;
            await store("readwrite", (s) => s.put(small.blob, key));
            const words = SAMPLE_WORDS[(state.photos.length + added.length) % SAMPLE_WORDS.length];
            added.push({ id: key, key, src: URL.createObjectURL(small.blob), w: small.w, h: small.h, ow: small.ow, oh: small.oh, fx: 0.5, fy: 0.5, zoom: 1,
                         caption: words[0], note: words[1], place: words[2], written: true,
                         takenAt: new Date(files[i].lastModified || Date.now()).toISOString() });
          }
          each && each(i + 1, files.length);
        }
        if (replace) { state.photos = kept ? [...added, kept] : added; state.source = "mine"; arrange(); }
        else state.photos.push(...added);
        save();
        resolve(added);
      };
      input.click();
    });
  }

  // ── Values screens can show ────────────────────────────────────────

  const money = (n) => "$" + (Number.isInteger(n) ? n : n.toFixed(2));
  // What the issue being made costs. The first one in a month is the
  // subscription or a single issue. Any further issue that month is a
  // one-off: the subscriber price for subscribers, the single price otherwise.
  const another = () => (state.issueNo || 1) > 1;
  // Someone who is already a subscriber (they signed in to an existing
  // account) has this month's issue covered: there is nothing to pay for
  // it, only for any extra copies. `state.member` marks them: it is set
  // when they sign in from the welcome page.
  const covered = () => !another() && Boolean(state.member);
  const issuePrice = () => (covered() ? 0 : another() ? (state.subscribed ? PRICES.second : PRICES.single) : state.plan === "sub" ? PRICES.sub : PRICES.single);
  function total() { return issuePrice() + (state.copies - 1) * PRICES.copy; }

  // Starting another issue in the same month. The one just sent is put
  // away (its cover, who it was for, where it has got to) and a fresh,
  // empty issue takes its place. Nothing about the first one changes.
  function startAnother() {
    const cover = photo(state.layout[-1]);
    state.done = [...(state.done || []), { no: state.issueNo || 1, issue: { photos: cover ? { "-1": display(cover, true) } : {}, name: state.name, dedication: state.dedication },
                                           copies: state.copies + (state.moreCopies || 0), status: "At the printer" }];
    Object.assign(state, { issueNo: (state.issueNo || 1) + 1, photos: [], layout: {}, source: "none", paid: false, sent: false, words: null, written: false,
                           checked: false, assembled: false, copies: 1, moreCopies: 0, dedication: "", askedFor: false, thanked: false });
    save();
    return go("pick", "fade");
  }
  function vars() {
    const first = (state.name || "").trim().split(/\s+/)[0];
    const forWhom = (state.dedication || "").trim();
    return {
      name: state.name || "", first: first || "there", hi: first ? `Hi ${first},` : "Hi there,",
      whose: first ? `${first}’s` : "Your",
      month: MONTH.name, monthTitle: MONTH.title, closes: MONTH.closes, closesShort: MONTH.closesShort, next: MONTH.next, renews: MONTH.renews,
      sub: money(PRICES.sub), single: money(PRICES.single), copy: money(PRICES.copy), saving: money(PRICES.single - PRICES.sub),
      need: Magazine.design ? need() : 34, have: inside().length,
      copies: state.copies, copiesWord: state.copies === 1 ? "1 copy" : `${state.copies} copies`,
      extra: state.copies - 1, extraCost: money((state.copies - 1) * PRICES.copy),
      wrapped: Magazine.design ? wrapped() : 29,
      wordsLater: !state.written && !state.paid ? "The words are written once you order." : "",
      total: money(total()), planName: another() ? "Another issue" : state.plan === "sub" ? "Subscription" : "Just this issue",
      issuePrice: money(issuePrice()), nth: ["", "", "second", "third", "fourth", "fifth"][state.issueNo || 1] || "next",
      forWhom: forWhom || "you",
      // The extra copy: if the issue is for someone else, the second one is to keep.
      copyAsk: forWhom ? "Add a copy to keep yourself" : "Add a copy for someone else",
      copyWhy: forWhom ? `One for ${forWhom}, one for you.` : "For someone who’d love one too.",
    };
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const opt = (id) => { const o = OPTIONS.find((x) => x.id === id); return String(state.opts[id] ?? (id === "showcase" ? MONTH.showcase : Object.keys(o.choices)[0])); };
  const holds = (expr, read) => { const [k, v] = expr.split("="); return v.split("|").includes(String(read(k))); };

  // ── Moving between screens ─────────────────────────────────────────

  let phone, screens, current = null, currentName = null, timers = [], leaving = [], refreshers = [], lastTouch = 0, arrivals = new Set(), resumed = false;
  const flow = () => FLOWS[state.flow].screens;

  function later(ms, fn) { const t = setTimeout(fn, ms); timers.push(t); return t; }
  function onLeave(fn) { leaving.push(fn); }
  function onRefresh(fn) { refreshers.push(fn); }

  function refresh() {
    if (!current) return;
    const v = vars();
    current.querySelectorAll("[data-on]").forEach((e) => e.classList.toggle("on", holds(e.dataset.on, (k) => state[k])));
    current.querySelectorAll("[data-show]").forEach((e) => { e.hidden = !holds(e.dataset.show, (k) => state[k]); });
    current.querySelectorAll("[data-text]").forEach((e) => { e.textContent = v[e.dataset.text] ?? ""; });
    refreshers.forEach((fn) => fn());
  }

  // Screens that don't apply to this customer are stepped over.
  const applies = (n) => !(n === "write" && state.words !== "self") && !(n === "building" && state.words === "self") && !(n === "paywall" && state.paid);
  // Where "back" leads from a screen, or null if there is nowhere to go.
  // Going back never lands on a screen that only plays and moves on by
  // itself (the wordmark, the writing once it's done, the printing), or
  // one that no longer applies. From a tab outside the flow, back is home.
  function backFrom(name) {
    const list = flow(), i = list.indexOf(name);
    if (i < 0) return list.includes("home") ? "home" : null;
    // Stepped over on the way back: the wordmark, the printing screen, our writing once it is done,
  // and the words choice once the words exist (choosing again would write them all over again).
    const passes = (n) => n === "splash" || n === "sent" || (n === "building" && state.written) || (n === "paid" && state.written) || !applies(n);
    if (another() && i <= list.indexOf("pick")) return "home";      // a further issue starts from home
    if (name === "home" && (!state.photos.length || state.paid)) return null;   // home is where they begin (nothing started) or where they are based (paid): nothing to go back to
    if (state.signedIn && !state.photos.length && i <= list.indexOf("pick")) return "home";   // a signed-in customer starts from home, not the welcome
    let k = i - 1; while (k >= 0 && passes(list[k])) k--;
    // Once the issue is paid for there is no going back to before the payment:
    // not to the price, the cover or the photo picking. The screen right after
    // paying has no back at all; later ones fall back to Home.
    const payAt = list.indexOf("paywall");
    if (state.paid && payAt >= 0 && i > payAt && k <= payAt) return name === "paid" || name === "home" ? null : "home";
    return k >= 0 ? list[k] : null;
  }

  // `jumped` is true when a screen was picked from the list, not walked to.
  async function go(target, how, jumped) {
    if (bare && Date.now() - lastTouch > 20000 && currentName) return;   // on the board, screens stay put
    const list = flow();
    let name = target, i = list.indexOf(currentName);
    // Two screens are either/or: "building" (we write the words) and
    // "write" (they write their own). Next and back step over the one
    // that wasn't chosen.
    // A third is done once: nobody is asked to pay twice.
    if (target === "next") { let k = i + 1; while (k < list.length - 1 && !applies(list[k])) k++; name = list[Math.min(list.length - 1, k)]; }
    if (target === "back") name = backFrom(currentName);
    if (!SCREENS[name]) return;
    if (Date.now() - lastTouch < 450) Haptics.tap();      // a step they asked for is felt; one the app takes itself is not
    const j = list.indexOf(name);
    // The customer's state follows where they are. Nobody can be on a screen
    // that comes after the paywall without having paid, so arriving at one
    // means they have. Picking a screen from the list goes further and sets
    // everything to match that point: unpaid again before the paywall, sent
    // or not, and (past the words step with no choice made) words written.
    const payAt = list.indexOf("paywall"), sentAt = list.indexOf("sent"), wordsAt = Math.max(list.indexOf("building"), list.indexOf("write"));
    if (j >= 0 && payAt >= 0 && !bare) {
      // (Home with nothing started is the exception: a signed-in customer lands there before making anything.)
      if (j > payAt && !(name === "home" && !state.photos.length)) state.paid = true;
      if (jumped) {
        if (j <= payAt) { state.paid = false; state.sent = false; state.skippedAccount = false; state.thanked = false; }
        // The welcome page (and the wordmark before it) is where nobody is signed in yet.
        if (j <= list.indexOf("welcome") && state.member) { state.member = false; state.signedIn = false; state.subscribed = false; }
        else state.sent = sentAt >= 0 && j >= sentAt;
        const writeAt = list.indexOf("building");
        if (writeAt >= 0 && j < writeAt) { state.written = false; state.words = null; }                          // before the words step: nothing is written yet
        else if (writeAt >= 0 && j > wordsAt && !state.words) { state.words = "ai"; state.written = true; }     // past it, with no choice made: as if we wrote them
      }
      save();
    }
    const style = how || (target === "back" || (i >= 0 && j >= 0 && j < i) ? "pop" : null);

    // Anything the current screen had queued (moving on by itself, say) is
    // dropped the moment another move starts, so two moves can't cross.
    timers.forEach(clearTimeout); timers = [];
    const html = await (await fetch(`screens/${name}.html`)).text();
    const v = vars();
    const tpl = document.createElement("template");
    tpl.innerHTML = html.replace(/\{\{(\w+)\}\}/g, (_, k) => esc(v[k] ?? ""));
    const section = tpl.content.querySelector("section");
    if (!section) return console.error(`screens/${name}.html needs a <section class="screen">`);
    const scripts = [...tpl.content.querySelectorAll("script")].map((s) => s.textContent);
    tpl.content.querySelectorAll("script").forEach((s) => s.remove());
    const extras = [...tpl.content.children].filter((e) => e !== section);     // its <style>
    section.querySelectorAll("[data-opt]").forEach((e) => { if (!holds(e.dataset.opt, opt)) e.remove(); });
    section.dataset.screen = name;
    if (resumed) { section.classList.add("resumed"); resumed = false; }

    // Anything marked data-travel="name" on the screen being left is noted
    // now, while it is still where the person saw it. If the next screen has
    // a piece with the same name, it glides from one to the other.
    const old = current;
    const leavingPieces = old && !bare && !params.has("still") ? [...old.querySelectorAll("[data-travel]")].map(whereIs).filter(Boolean) : [];
    arrivals = new Set(leavingPieces.map((p) => p.key));

    timers.forEach(clearTimeout); timers = [];
    leaving.forEach((fn) => { try { fn(); } catch (_) {} }); leaving = []; refreshers = [];
    closeSheet(true);

    const enter = style || section.dataset.enter || "push";
    extras.forEach((e) => section.appendChild(e));
    screens.appendChild(section);
    if (old && params.has("still")) old.remove();
    else if (old) {
      section.classList.add("enter-" + enter);
      old.classList.add("leave-" + enter);
      const gone = () => old.remove();
      old.addEventListener("animationend", gone, { once: true }); setTimeout(gone, 900);
      section.addEventListener("animationend", () => section.classList.remove("enter-" + enter), { once: true });
    }
    current = section; currentName = name;
    // A back button on every screen, unless the screen has its own or there is nowhere to go back to.
    if (!bare && backFrom(name) && !section.querySelector('[data-go="back"], [data-prev]')) {
      section.insertAdjacentHTML("afterbegin", `<button class="backer" data-go="back" aria-label="Back"></button>`);
      section.classList.add("has-back");
    }
    if (!bare) {
      history.replaceState(null, "", "#" + name);
      // Where they are is remembered, so the app reopens here.
      state.screen = name; save();
    }
    refresh();
    for (const code of scripts) {
      try { await new Function("screen", "app", `return (async () => {\n${code}\n})()`)(section, api); }
      catch (error) { console.error(`In screens/${name}.html:`, error); }
    }
    refresh();
    for (const from of leavingPieces) {
      const target = section.querySelector(`[data-travel="${from.key}"]`), to = target && whereIs(target);
      if (to) travel(from, to, target);
    }
    drawBench();
  }

  // Where a piece sits within its screen: its middle, its size before any
  // turn, and how far it is turned. Null if it isn't in view.
  function whereIs(el) {
    const sec = el.closest("section.screen"); if (!sec || !el.offsetWidth) return null;
    const s = sec.getBoundingClientRect(), r = el.getBoundingClientRect(), k = s.width / sec.offsetWidth || 1;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx < s.left || cx > s.right || cy < s.top || cy > s.bottom) return null;
    const m = /^matrix\(([^)]+)\)/.exec(getComputedStyle(el).transform);
    const turn = m ? Math.atan2(Number(m[1].split(",")[1]), Number(m[1].split(",")[0])) * 180 / Math.PI : 0;
    return { key: el.dataset.travel, el, w: el.offsetWidth, h: el.offsetHeight, x: (cx - s.left) / k, y: (cy - s.top) / k, turn };
  }
  // A copy of the piece flies from its old place to its new one; the real
  // one waiting there is shown as the copy lands.
  // One piece gliding from where it was on the last screen to where it is
  // on the new one. The copy keeps its original size and is only moved,
  // scaled and turned (nothing inside it is laid out again on the way, so
  // it stays smooth), and it follows the destination as it goes: if the new
  // screen is still settling its layout, the copy lands where the piece
  // really ends up. On landing, the real piece appears underneath and the
  // copy fades off it, in the same spot, so there is no jump.
  function travel(from, to, target) {
    const page = from.el.matches(".mag-page") ? from.el : from.el.querySelector(".mag-page") || from.el;
    const flyer = document.createElement("div"); flyer.className = "traveller";
    const copy = page.cloneNode(true);
    copy.removeAttribute("data-travel"); copy.className = "mag-page";
    Object.assign(copy.style, { width: "100%", transform: "none", rotate: "none", scale: "none", translate: "none", animation: "none", opacity: 1, visibility: "visible" });
    flyer.appendChild(copy);
    const place = (p) => `translate(${(p.x - from.w / 2).toFixed(2)}px, ${(p.y - from.h / 2).toFixed(2)}px) rotate(${p.turn.toFixed(2)}deg) scale(${(p.w / from.w).toFixed(4)})`;
    Object.assign(flyer.style, { left: 0, top: 0, width: from.w + "px", height: from.h + "px", transform: place(from) });
    screens.appendChild(flyer);
    from.el.style.visibility = "hidden"; target.style.visibility = "hidden";
    const ms = 640, began = performance.now();
    const ease = (t) => 1 - Math.pow(1 - t, 3.2);            // quick away, soft landing
    let last = to;
    const step = setInterval(() => {
      const t = Math.min(1, (performance.now() - began) / ms), e = ease(t);
      last = (target.isConnected && whereIs(target)) || last;       // where the piece is right now
      flyer.style.transform = place({ x: from.x + (last.x - from.x) * e, y: from.y + (last.y - from.y) * e, w: from.w + (last.w - from.w) * e, turn: from.turn + (last.turn - from.turn) * e });
      if (t < 1) return;
      clearInterval(step);
      target.style.visibility = "";
      flyer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-out", fill: "forwards" }).onfinish = () => flyer.remove();
    }, 16);
  }

  // ── Sheets and toasts ──────────────────────────────────────────────

  let scrim, openSheetEl = null;
  function sheet(selector) {
    const el = typeof selector === "string" ? current.querySelector(selector) : selector;
    if (!el) return;
    closeSheet(true);
    openSheetEl = el;
    scrim.classList.add("on");
    setTimeout(() => el.classList.add("on"), 20);
    return el;
  }
  function closeSheet(quiet) {
    if (openSheetEl) { openSheetEl.classList.remove("on"); openSheetEl.dispatchEvent(new CustomEvent("closed")); }
    openSheetEl = null;
    scrim && scrim.classList.remove("on");
  }
  let toastEl, toastTimer;
  function toast(text) {
    toastEl.textContent = text; toastEl.classList.add("on");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove("on"), 2200);
  }

  // ── The panels either side of the phone ────────────────────────────

  function drawBench() {
    const chip = document.querySelector(".paid-chip");
    if (chip) {
      chip.classList.toggle("yes", state.paid);
      chip.textContent = state.paid ? "This customer has paid, so nothing is hidden. Click to go back to before they paid."
                                    : "This customer hasn’t paid yet: the magazine is sealed. Click to skip past paying.";
    }
    for (const root of document.querySelectorAll("[data-bench]")) {
      const part = root.dataset.bench;
      if (part === "steps") {
        root.innerHTML =
          `<h4>Flow</h4><select data-act="flow">${Object.entries(FLOWS).map(([k, f]) => `<option value="${k}" ${k === state.flow ? "selected" : ""}>${esc(f.label)}</option>`).join("")}</select>
           <p class="note" style="margin-top:8px">${esc(FLOWS[state.flow].about)}</p>
           <h4>Screens, in order</h4>
           <ol class="steps">${flow().map((n) => `<li class="${n === "paywall" ? "pay" : ""}"><button data-jump="${n}" class="${n === currentName ? "on" : ""}">${esc(SCREENS[n])}</button></li>`).join("")}</ol>
           <h4>Elsewhere in the app</h4>
           <ol class="steps">${ELSEWHERE.filter((n) => !flow().includes(n)).map((n) => `<li><button data-jump="${n}" class="${n === currentName ? "on" : ""}">${esc(SCREENS[n])}</button></li>`).join("")}</ol>`;
      } else {
        root.innerHTML =
          `<h4>Options</h4>` +
          OPTIONS.map((o) => `<div class="opt"><span>${esc(o.label)}</span><div class="seg">${Object.entries(o.choices).map(([k, label]) =>
            `<button data-option="${o.id}=${k}" class="${opt(o.id) === k ? "on" : ""}">${esc(label)}</button>`).join("")}</div>${o.note ? `<small>${esc(o.note)}</small>` : ""}</div>`).join("") +
          `<h4>The customer</h4>
           <button class="tool" data-act="mine">Use my own photos…</button>
           <button class="tool" data-act="sample">Use the sample photos</button>
           <button class="tool" data-act="paid">${state.paid ? "Mark as not paid" : "Mark as paid"}</button>
           <button class="tool" data-act="firstissue">Back to the first issue (keeps photos)</button>
           <button class="tool" data-act="reset">Start over as a new customer</button>
           <p class="note">Now: ${state.source === "mine" ? "your photos" : state.source === "sample" ? "sample photos" : "no photos yet"} (${state.photos.length}), ${state.paid ? "paid" : "not paid"}${state.paid ? ", " + (state.plan === "sub" ? "subscriber" : "single issue") : ""}.</p>
           <h4>Views</h4>
           <div class="links"><a href="board.html">All screens side by side</a></div>
           <p class="note" style="margin-top:10px">On your iPhone (same Wi-Fi): open this page's address with your Mac's network address in place of “localhost”. The terminal prints it when the server starts.</p>`;
      }
    }
  }

  async function benchClick(e) {
    const t = e.target.closest("[data-jump],[data-option],[data-act]");
    if (!t) return;
    if (t.dataset.jump) { document.querySelector(".device-options")?.classList.remove("on"); return go(t.dataset.jump, "fade", true); }
    if (t.dataset.option) { const [k, v] = t.dataset.option.split("="); state.opts[k] = v; save(); return go(currentName, "fade"); }
    const act = t.dataset.act;
    if (act === "flow") return;
    if (act === "mine") { const got = await pickPhotos({}); if (got.length) { toast(`${got.length} photos in`); go(currentName, "fade"); } }
    if (act === "sample") { useSample(); go(currentName, "fade"); }
    if (act === "paid") {
      // Paid or not is the same as which side of the paywall they are on,
      // so the switch moves them across it: to the paywall, or just past it.
      const list = flow(), payAt = list.indexOf("paywall"), here = list.indexOf(currentName);
      state.paid = !state.paid; if (!state.paid) state.sent = false; save();
      if (payAt < 0 || here < 0) return go(currentName, "fade");
      if (state.paid) return go(here > payAt ? currentName : list[payAt + 1], "fade");
      return go(here <= payAt ? currentName : "paywall", "fade", true);
    }
    // Undoes "another issue" and a sample sign-in without touching the photos: one issue this month, not paid, not a subscriber yet.
    if (act === "firstissue") {
      Object.assign(state, { issueNo: 1, done: [], moreCopies: 0, copies: 1, paid: false, sent: false, member: false, subscribed: false, skippedAccount: false, thanked: false });
      save(); document.querySelector(".device-options")?.classList.remove("on");
      toast("Back to the first issue"); go(currentName, "fade");
    }
    if (act === "reset") { const keep = { flow: state.flow, opts: state.opts }; state = Object.assign(fresh(), keep); api.state = state; await store("readwrite", (s) => s.clear()); save(); document.querySelector(".device-options")?.classList.remove("on"); go(flow()[0], "fade"); }
  }

  // ── Starting up ────────────────────────────────────────────────────

  async function start() {
    phone = document.querySelector(".phone");
    screens = phone.querySelector(".screens");
    scrim = phone.querySelector(".scrim");
    toastEl = phone.querySelector(".toast");
    document.body.classList.toggle("bare", bare);
    document.body.classList.toggle("clean", params.has("clean"));
    document.body.classList.toggle("guest", SHARED);                // the shared copy: just the phone
    document.body.classList.toggle("still", params.has("still"));   // no motion: for checking layouts

    // A narrow window (a real phone) shows the screens full size, with no
    // frame. A wide one shows the workbench, the phone scaled to fit.
    const fitPhone = () => {
      const onDevice = !bare && (matchMedia("(max-width: 700px)").matches || navigator.standalone);
      document.body.classList.toggle("on-device", Boolean(onDevice));
      phone.style.transform = "";
      if (onDevice || bare) return;
      const stage = document.querySelector(".stage");
      phone.style.transform = `scale(${Math.min(1, (stage.clientHeight - 50) / 876, (stage.clientWidth - 40) / 417)})`;
    };
    addEventListener("resize", fitPhone); fitPhone();

    document.addEventListener("pointerdown", () => { lastTouch = Date.now(); }, true);
    phone.addEventListener("click", (e) => {
      const set = e.target.closest("[data-set]");
      if (set) { const [k, v] = set.dataset.set.split("="); state[k] = /^-?\d+$/.test(v) ? Number(v) : v === "true" ? true : v === "false" ? false : v; save(); refresh(); Haptics.tick(); }
      const opens = e.target.closest("[data-sheet]");
      if (opens) { sheet(opens.dataset.sheet); Haptics.tap(); }
      if (e.target.closest("[data-close]")) closeSheet();
      const goes = e.target.closest("[data-go]");
      if (goes) go(goes.dataset.go);
    });
    scrim.addEventListener("click", () => closeSheet());
    document.addEventListener("click", benchClick);
    document.addEventListener("change", (e) => { if (e.target.dataset.act === "flow") { state.flow = e.target.value; save(); document.querySelector(".device-options")?.classList.remove("on"); go(flow()[0], "fade"); } });
    document.querySelector(".gear")?.addEventListener("click", () => document.querySelector(".device-options").classList.toggle("on"));

    await Magazine.load(MONTH.key);
    await restorePhotos();
    await document.fonts.ready;
    // Opening the app. An address that names a screen opens that screen
  // (handy while designing). Otherwise it picks up where they left off:
  // the wordmark for a moment, then the screen they were last on. Only a
  // brand-new customer starts at the beginning.
    const wanted = navigator.standalone ? "" : location.hash.slice(1);
    let left = SCREENS[state.screen] ? state.screen : null;
    if (left === "sent") left = "home";                       // the printing has played; they come back to their issue
    if (left === "building" && state.written) left = "edit";  // the writing is done
    if (SCREENS[wanted]) await go(wanted, "fade");
    else if (left && left !== flow()[0] && !bare) { api.resumeTo = left; await go("splash", "fade"); }
    else await go(flow()[0], "fade");

    // Reload when a file is saved (see serve.js). Not on the board: there
    // each small phone would hold a connection open, and a browser only
    // allows a few to one address; the board reloads them itself.
    if (!bare && !SHARED) try {
      const changes = new EventSource("/__changes");
      changes.onmessage = (m) => {
        if (m.data === "css") document.querySelectorAll('link[rel="stylesheet"]').forEach((l) => { l.href = l.href.split("?")[0] + "?" + Date.now(); });
        else location.reload();
      };
    } catch (_) {}
  }

  const api = { state, save, go, later, onLeave, onRefresh, refresh, sheet, closeSheet, toast, opt, vars, money, total,
                another, covered, issuePrice, startAnother, openLeaves, openPages, arriving: (key) => arrivals.has(key), resumeTo: null, resume(to) { resumed = true; return go(to, "fade"); }, issue, photo, word, display, emptyWords, replacePhoto, inside, coverPhoto, setCover, ensureCover, peek, sealed, showcase, wrapped, arrange, still: params.has("still"), ensureIssue, useSample, sampleIssue, pickPhotos, need, start, bare,
                get screen() { return currentName; }, get flow() { return flow(); } };
  return api;
})();

addEventListener("DOMContentLoaded", () => app.start());
