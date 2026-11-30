// THE ORDER OF THE SCREENS.
//
// Each flow is a list of screen names, top to bottom, in the order a new
// customer meets them. Every name is a file in the screens folder
// (screens/paywall.html and so on). To move the paywall earlier or later,
// move the word "paywall" in the list. To try a new order, copy a flow,
// give it a new name and label, and rearrange.

const FLOWS = {
  short: {
    label: "Shorter (current pick)",
    about: "The wordmark, then one welcome screen in place of How it works and the name screen. The name is asked once, when it is needed for the cover. Photos are checked on the pages themselves. Everything else as in the longer flow below.",
    screens: ["splash", "welcome", "pick", "cover", "paywall", "paid", "building", "write", "edit", "sent", "home"],
  },
  early: {
    label: "Longer: with How it works and name",
    about: "Photos are picked during onboarding, the magazine assembles itself, they see it, then they pay. Then they choose: have the words written, or write their own (the AI writer only runs if asked, and only for customers). The pages are theirs to change, with anything that needs a look pointed out.",
    // After paying they choose who writes the words: "building" is us writing
    // them, "write" is them writing their own. Only the one they chose is shown.
    screens: ["splash", "how", "name", "pick", "cover", "paywall", "paid", "building", "write", "edit", "sent", "home"],
  },
  first: {
    label: "Paywall straight after onboarding",
    about: "The wall half of today's test: pay before anything is picked, with sample pages.",
    screens: ["splash", "how", "name", "paywall", "pick", "cover", "words", "building", "write", "edit", "sent", "home"],
  },
  last: {
    label: "Paywall at the end (today's order)",
    about: "Pick, write, look through, and only then pay. Closest to the app as it ships today.",
    screens: ["splash", "how", "name", "pick", "cover", "building", "edit", "paywall", "sent", "home"],
  },
};

// What each screen is called in the list on the left.
const SCREENS = {
  welcome: "Welcome",
  splash: "Wordmark",
  how: "How it works",
  name: "Your name",
  pick: "Pick photos",
  cover: "Choose the cover",
  words: "Words: the choice",
  building: "Words: we write them",
  write: "Words: they write their own",
  paywall: "Your magazine, and the price",
  paid: "Paid: now make it perfect",
  edit: "Look through and edit",
  sent: "Sent to print",
  home: "Home: this issue",
  stack: "Stack",
  you: "You",
};

// Screens that aren't a step in a flow but can be opened any time.
const ELSEWHERE = ["home", "stack", "you"];

// THE OPTIONS.
//
// Each one is a switch in the panel on the right. A screen asks which
// choice is on with app.opt("paywall"), or shows a piece of itself only
// for one choice with  data-opt="paywall=plans"  on the element.
// The first choice listed is the one that's on to begin with.

const OPTIONS = [
  { id: "copies", label: "Extra copy offer ($30)",
    choices: { paywall: "On the paywall", after: "Right after paying", both: "Both", off: "Off" },
    note: "A second copy for someone else is the simplest way to raise what one order is worth." },
  { id: "preview", label: "What they see before paying",
    choices: { sealed: "Cover + first pages, rest held back", blur: "First 8 pages, rest blurred" },
    note: "Sealed: their cover and the first pages in full; the rest shown as a small soft mosaic of their own pages, too small and soft to read. Blurred is the earlier version, kept for comparing." },
  { id: "showcase", label: "Inside pages shown before paying",
    choices: { "first 3": "The first 3 pages", "page 1": "Page 1 only", "page 8": "Page 8 only", "page 27": "Page 27 only", "spread 22-23": "Pages 22–23 only" },
    note: "What they can read in full before paying; everything else is held back. The monthly default is MONTH.showcase in js/flows.js (\"first 3\", or any number, or one page's name)." },
  { id: "gift", label: "Ask who it's for",
    choices: { reveal: "Before sending to print", off: "Don't ask" },
    note: "The name goes on the cover line, and sets up the extra-copy offer (\"one for Mom too\")." },
  { id: "assembly", label: "The magazine assembling itself",
    choices: { once: "Once per magazine", always: "Every time", off: "Off" },
    note: "Photos fly from the pile onto their pages, then the cover resolves from dots. Every time: replays whenever the paywall opens, for working on it." },
  { id: "making", label: "How the magazine is made (after the cover)",
    choices: { gather: "Photos gather into the cover", pages: "Photos land on a page, then the book flicks (earlier)" },
    note: "Gather: the cover they just chose glides across and stays put, their photos stream into it from all sides, its pages thicken, and it lands. About four seconds. The earlier version is kept here for comparing." },
  { id: "touch", label: "Touch feedback",
    choices: { on: "On", off: "Off" },
    note: "A light tap felt on a phone at each step, and a firmer one when the cover lands. No sound. On the Mac, a small label under the phone names each one as it fires." },
  { id: "speed", label: "Waiting screens",
    choices: { quick: "Quick", real: "Real length" },
    note: "Real length is closer to how long uploading and writing take." },
];

// Prices, in dollars. Change them here and every screen follows.
//   sub     a subscription, each month (covers one issue a month)
//   single  one issue, bought once
//   copy    an extra copy of an issue
//   second  another issue in the same month, for a subscriber (anyone else pays `single`)
const PRICES = { sub: 35, single: 45, copy: 30, second: 30, canada: 5 };

// The month being made.
const MONTH = { key: "2026-11", name: "November", title: "November 2026", closes: "November 30", closesShort: "Nov 30", next: "December", renews: "December 1",
                // The one inside page shown in full before paying (a page's name in the design file).
                showcase: "first 3",
                // When next month's issue opens (for the countdown on home).
                opensNext: "2026-12-01T00:00:00" };

// Is this the copy shared on the internet (as opposed to the one running on
// your own computer or home network)? The shared copy shows only the phone:
// no workbench panels, no options button, no reloading on save. Add ?guest
// to the address at home to see it the way a visitor does.
const SHARED = new URLSearchParams(location.search).has("guest") ||
  !/^(localhost$|127\.|\[::1\]$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname) && !location.hostname.endsWith(".local") && location.protocol !== "file:";

// The pretend customer: the name a sign-in or a payment sheet "returns",
// and the address on file. Made up. Change them here.
const SAMPLE_PERSON = { name: "Sam Taylor", street: "12 Orchard Lane", apt: "Apt 3", city: "Brooklyn", state: "NY", zip: "11201" };
