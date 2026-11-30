// Sample photographs and words, so every screen has something real-looking
// in it without anyone picking photos first. These are the same pictures
// and lines the app's onboarding and paywall use.

const SAMPLE_WORDS = [
  ["The pond", "Sat by the water and stayed a while. First bit of colour coming into the trees, and the ducks had the place to themselves. Didn't check the time once. Walked back the long way as the light went.", "Prospect Park"],
  ["Glacier day", "Crampons on, out on the ice, staring up at those blue spires. The guide kept saying not to look down, so of course everyone did. Big day, cold hands, worth every minute of it.", "Juneau"],
  ["Fire night", "Got the fire going down by the lake, marshmallows out, all of us around it. Someone brought a guitar and nobody minded. Stayed until the last log went and the stars came out properly.", "Lake George"],
  ["Saturday market", "Went for bread and came back with flowers, cheese and no bread. The tomato man remembered us from last week. Ate half the cheese on the walk home, which was the plan all along.", "Union Square"],
  ["The long way home", "Took the coast road because the light was doing something. Pulled over three times for photos and once for ice cream. Got in after dark and nobody was sorry about it.", "Montauk"],
  ["Porch evening", "Nobody moved for an hour. Iced tea, the radio on low, the neighbour's dog wandering over to say hello. The best kind of nothing, and the week needed it.", "Hudson"],
  ["Rooftop", "Up on the roof with the leftover cake, the city doing its thing below. Watched the planes line up for the airport like they do. Came down only when the cake was gone.", "Brooklyn"],
  ["Rainy Tuesday", "Stayed in, made soup, watched the street from the window all afternoon. The soup was better than it had any right to be. Read half a book and fell asleep on the other half.", "Home"],
  ["Trailhead", "Started early and had the ridge to ourselves. Legs felt it by lunch, but the view from the top made the argument for it. Sandwiches have never tasted like that in a kitchen.", "Bear Mountain"],
  ["The diner", "Pancakes the size of the plate, coffee that kept coming. We ordered a second round anyway and regretted nothing. The waitress called everyone honey and meant it.", "Kingston"],
  ["Low tide", "Walked out further than we should have, past the sandbar and into the shallows. Found a horseshoe crab and three good shells. Shoes never recovered, which seemed fair.", "Fire Island"],
  ["Birthday", "Thirty-one candles and one very patient cake. The song went on too long, as it should. Opened presents on the floor and kept the wrapping paper, like always.", "Home"],
];

// Sizes of the sample pictures (most are 900 x 675).
const SAMPLE_SIZES = { 1: [676, 900], 3: [665, 900], 14: [900, 599] };

// How big each "original" is taken to be. Most are full phone photos.
// Two are made small on purpose (a photo saved from a chat, and an old
// tiny one) so the photo check has something to find.
const SAMPLE_SMALL = { 7: [1280, 960], 19: [1024, 768] };

function samplePhotos() {
  const out = [];
  for (let n = 1; n <= 36; n++) {
    const [w, h] = SAMPLE_SIZES[n] || [900, 675];
    const words = SAMPLE_WORDS[(n - 1) % SAMPLE_WORDS.length];
    const day = 1 + Math.round((n - 1) * 27 / 35);
    out.push({
      id: "s" + n, src: `assets/photos/onboarding-${n}.jpg`, w, h, fx: 0.5, fy: 0.5, zoom: 1,
      ow: (SAMPLE_SMALL[n] || [w * 4.48])[0], oh: (SAMPLE_SMALL[n] || [0, h * 4.48])[1],
      caption: words[0], note: words[1], place: words[2], written: true,
      takenAt: `2026-11-${String(day).padStart(2, "0")}T${String(9 + (n * 5) % 10).padStart(2, "0")}:${String((n * 17) % 60).padStart(2, "0")}:00`,
    });
  }
  return out;
}

const SAMPLE_COVER = { id: "cover", src: "assets/photos/cover-fan-1.jpg", w: 675, h: 900, ow: 3024, oh: 4032, zoom: 1, fx: 0.5, fy: 0.5, caption: "", note: "", place: "Prospect Park", takenAt: "2026-11-01T10:00:00" };

// Earlier issues, for the Stack.
const SAMPLE_STACK = [
  { title: "September 2026", cover: "assets/photos/cover-fan-3.jpg", status: "Delivered", price: "$35.00" },
  { title: "October 2026", cover: "assets/photos/cover-fan-2.jpg", status: "Delivered", price: "$35.00" },
];
