// Generates the sample-data fixtures bundled with the app.
//
// The fixtures are example responses for every endpoint in ../docs/api.md, built from one
// source of truth below so they always agree with each other. The app uses them for
// previews, tests, and the sample-data fallback when no server is reachable.
//
// Run from mobile/:  node Scripts/generate-fixtures.mjs

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "Loop", "Resources", "Fixtures");

// Every date below is relative to this instant. The app shifts them at load time so the
// sample data always looks recent.
const REFERENCE = new Date("2026-11-28T20:00:00.000Z");
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms) => new Date(REFERENCE.getTime() - ms).toISOString();
const ahead = (ms) => new Date(REFERENCE.getTime() + ms).toISOString();

const weekdayHours = (opens, closes, weekend = null) =>
  [0, 1, 2, 3, 4, 5, 6].map((day) => {
    const isWeekend = day === 0 || day === 6;
    if (isWeekend) {
      return weekend ? { day, opens: weekend[0], closes: weekend[1] } : { day, opens: null, closes: null };
    }
    return { day, opens, closes };
  });

const doubleStamps = {
  id: "off_tidewater_double",
  kind: "double_stamps",
  title: "Double stamps",
  description: "Earn 2 stamps per visit through Friday.",
  endsAt: ahead(5 * DAY),
};
const freeTopping = {
  id: "off_sugar_topping",
  kind: "free_item",
  title: "Free topping",
  description: "Add any topping on us with a double scoop this week.",
  endsAt: ahead(3 * DAY),
};
const studentDiscount = {
  id: "off_lantern_student",
  kind: "percent_off",
  title: "15% off used books",
  description: "Show your card at the till. Ends Sunday.",
  endsAt: ahead(2 * DAY),
};
const bringAFriend = {
  id: "off_pedal_bogo",
  kind: "bogo",
  title: "Bring a friend free",
  description: "Two spots for the price of one in any morning class.",
  endsAt: null,
};

// The source of truth: one entry per business, with everything the detail endpoint returns.
const freeHorchata = {
  id: "off_taqueria_horchata",
  kind: "free_item",
  title: "Free horchata",
  description: "A free horchata with any three tacos, all weekend.",
  endsAt: ahead(1 * DAY),
};
const businesses = [
  {
    id: "biz_library_cafe",
    slug: "the-library-cafe",
    name: "The Library Café",
    category: "coffee",
    tagline: "Slow-bar espresso next to the stacks",
    address: "3297 University Way",
    city: "Kelowna, BC",
    latitude: 49.9404,
    longitude: -119.3953,
    brand: {
      backgroundColor: "#1F3A2E",
      foregroundColor: "#FFFFFF",
      labelColor: "#B9D1C4",
      accentColor: "#E8B04A",
      stampIcon: "cup",
      logoText: "LC",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_library_cafe",
      name: "Coffee card",
      summary: "Buy 9, get your 10th coffee free",
      stampsRequired: 10,
      rewardTitle: "Free coffee",
      rewardValueCents: 550,
    },
    activeOffer: null,
    memberCount: 184,
    isNew: false,
    description:
      "A quiet espresso bar a few steps from the main library. Single-origin beans roasted in Kelowna, oat milk at no extra charge, and plenty of outlets for long study sessions.",
    phone: "+1 250 555 0142",
    website: "https://example.com/the-library-cafe",
    hours: weekdayHours("07:00", "18:00", ["09:00", "16:00"]),
    offers: [],
    terms: "One stamp per visit. Rewards expire 90 days after they're earned.",
  },
  {
    id: "biz_tidewater_tea",
    slug: "tidewater-tea",
    name: "Tidewater Tea",
    category: "bubble_tea",
    tagline: "Hand-shaken bubble tea with house-made pearls",
    address: "3272 University Way",
    city: "Kelowna, BC",
    latitude: 49.9412,
    longitude: -119.3961,
    brand: {
      backgroundColor: "#FFD166",
      foregroundColor: "#2B2118",
      labelColor: "#6B5A3A",
      accentColor: "#EF476F",
      stampIcon: "star",
      logoText: "TT",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_tidewater_tea",
      name: "Tea club",
      summary: "Buy 7, get your 8th drink free",
      stampsRequired: 8,
      rewardTitle: "Free bubble tea",
      rewardValueCents: 725,
    },
    activeOffer: doubleStamps,
    memberCount: 231,
    isNew: false,
    description:
      "Fresh-brewed teas shaken to order, with tapioca pearls cooked in small batches every two hours. Try the roasted oolong milk tea with brown sugar pearls.",
    phone: "+1 250 555 0177",
    website: "https://example.com/tidewater-tea",
    hours: weekdayHours("10:00", "21:00", ["11:00", "22:00"]),
    offers: [doubleStamps],
    terms: "One stamp per drink, up to 4 per day. Rewards expire 60 days after they're earned.",
  },
  {
    id: "biz_rise_crumb",
    slug: "rise-and-crumb-bakery",
    name: "Rise & Crumb Bakery",
    category: "bakery",
    tagline: "Sourdough, croissants and cardamom buns baked at dawn",
    address: "1255 International Mews",
    city: "Kelowna, BC",
    latitude: 49.9418,
    longitude: -119.396,
    brand: {
      backgroundColor: "#F4E9DC",
      foregroundColor: "#4A2C17",
      labelColor: "#9A7B62",
      accentColor: "#C8553D",
      stampIcon: "donut",
      logoText: "R&C",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_rise_crumb",
      name: "Baker's half dozen",
      summary: "Buy 5 pastries, get the 6th free",
      stampsRequired: 6,
      rewardTitle: "Free pastry",
      rewardValueCents: 475,
    },
    activeOffer: null,
    memberCount: 58,
    isNew: true,
    description:
      "A neighbourhood bakery with a wood-fired deck oven. Everything is mixed, shaped and baked on site, and the cardamom buns usually sell out before ten.",
    phone: "+1 250 555 0119",
    website: null,
    hours: weekdayHours("06:30", "15:00", ["07:30", "14:00"]),
    offers: [],
    terms: "One stamp per pastry. Rewards expire 90 days after they're earned.",
  },
  {
    id: "biz_noodle_theory",
    slug: "noodle-theory",
    name: "Noodle Theory",
    category: "restaurant",
    tagline: "Rich tonkotsu ramen and hand-pulled noodles",
    address: "3247 University Way",
    city: "Kelowna, BC",
    latitude: 49.9406,
    longitude: -119.3967,
    brand: {
      backgroundColor: "#B3261E",
      foregroundColor: "#FFFFFF",
      labelColor: "#F6C9C5",
      accentColor: "#FFD54F",
      stampIcon: "bowl",
      logoText: "NT",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_noodle_theory",
      name: "Bowl club",
      summary: "Buy 7 bowls, get the 8th free",
      stampsRequired: 8,
      rewardTitle: "Free ramen bowl",
      rewardValueCents: 1600,
    },
    activeOffer: null,
    memberCount: 142,
    isNew: false,
    description:
      "Broth simmered for eighteen hours, noodles pulled to order, and a counter that looks straight into the kitchen. Vegan miso broth available every day.",
    phone: "+1 250 555 0163",
    website: "https://example.com/noodle-theory",
    hours: weekdayHours("11:00", "21:30", ["12:00", "21:30"]),
    offers: [],
    terms: "One stamp per bowl. Rewards expire 120 days after they're earned.",
  },
  {
    id: "biz_sugar_rush",
    slug: "sugar-rush-gelato",
    name: "Sugar Rush Gelato",
    category: "dessert",
    tagline: "Small-batch gelato churned every morning",
    address: "3187 University Way",
    city: "Kelowna, BC",
    latitude: 49.94,
    longitude: -119.3979,
    brand: {
      backgroundColor: "#1B4965",
      foregroundColor: "#FFFFFF",
      labelColor: "#BEE9E8",
      accentColor: "#FFB4A2",
      stampIcon: "heart",
      logoText: "SR",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_sugar_rush",
      name: "Scoop card",
      summary: "Buy 8 scoops, get the 9th free",
      stampsRequired: 9,
      rewardTitle: "Free scoop",
      rewardValueCents: 500,
    },
    activeOffer: freeTopping,
    memberCount: 97,
    isNew: false,
    description:
      "Sixteen rotating flavours made with BC dairy and whatever fruit is in season. Dairy-free sorbets are always on the board.",
    phone: null,
    website: "https://example.com/sugar-rush-gelato",
    hours: weekdayHours("12:00", "22:00", ["12:00", "23:00"]),
    offers: [freeTopping],
    terms: "One stamp per scoop. Rewards expire 90 days after they're earned.",
  },
  {
    id: "biz_fade_factory",
    slug: "fade-factory-barbers",
    name: "Fade Factory Barbers",
    category: "barber",
    tagline: "Sharp fades and hot-towel shaves, walk-ins welcome",
    address: "1240 International Mews",
    city: "Kelowna, BC",
    latitude: 49.9416,
    longitude: -119.397,
    brand: {
      backgroundColor: "#151515",
      foregroundColor: "#F5F5F5",
      labelColor: "#A3A3A3",
      accentColor: "#D4AF37",
      stampIcon: "scissors",
      logoText: "FF",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_fade_factory",
      name: "Regulars card",
      summary: "Every 6th haircut is on us",
      stampsRequired: 6,
      rewardTitle: "Free haircut",
      rewardValueCents: 3200,
    },
    activeOffer: null,
    memberCount: 76,
    isNew: false,
    description:
      "Four chairs, no appointments needed before noon, and barbers who remember how you like it. Student pricing every weekday.",
    phone: "+1 250 555 0188",
    website: null,
    hours: [
      { day: 0, opens: null, closes: null },
      { day: 1, opens: null, closes: null },
      { day: 2, opens: "10:00", closes: "19:00" },
      { day: 3, opens: "10:00", closes: "19:00" },
      { day: 4, opens: "10:00", closes: "20:00" },
      { day: 5, opens: "10:00", closes: "20:00" },
      { day: 6, opens: "09:00", closes: "17:00" },
    ],
    offers: [],
    terms: "One stamp per haircut. Rewards never expire.",
  },
  {
    id: "biz_pedal_press",
    slug: "pedal-and-press",
    name: "Pedal & Press",
    category: "fitness",
    tagline: "Spin and strength classes before and after lectures",
    address: "3211 Athletics Court",
    city: "Kelowna, BC",
    latitude: 49.9381,
    longitude: -119.3975,
    brand: {
      backgroundColor: "#0B132B",
      foregroundColor: "#FFFFFF",
      labelColor: "#9FB3C8",
      accentColor: "#5BC0BE",
      stampIcon: "dumbbell",
      logoText: "P&P",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_pedal_press",
      name: "Class pass",
      summary: "Take 9 classes, get the 10th free",
      stampsRequired: 10,
      rewardTitle: "Free drop-in class",
      rewardValueCents: 1800,
    },
    activeOffer: bringAFriend,
    memberCount: 41,
    isNew: true,
    description:
      "Forty-five minute classes built to fit between lectures. Bikes, barbells and a coach who will learn your name by the second visit.",
    phone: "+1 250 555 0125",
    website: "https://example.com/pedal-and-press",
    hours: weekdayHours("06:00", "21:00", ["08:00", "14:00"]),
    offers: [bringAFriend],
    terms: "One stamp per class. Rewards expire 60 days after they're earned.",
  },
  {
    id: "biz_paper_lantern",
    slug: "paper-lantern-books",
    name: "Paper Lantern Books",
    category: "retail",
    tagline: "New and used books, zines and stationery",
    address: "1148 Research Road",
    city: "Kelowna, BC",
    latitude: 49.9392,
    longitude: -119.3984,
    brand: {
      backgroundColor: "#3D348B",
      foregroundColor: "#FFFFFF",
      labelColor: "#C9C5EE",
      accentColor: "#F7B801",
      stampIcon: "leaf",
      logoText: "PL",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_paper_lantern",
      name: "Reader's card",
      summary: "Spend 7 visits, get $10 off your 8th",
      stampsRequired: 8,
      rewardTitle: "$10 off",
      rewardValueCents: 1000,
    },
    activeOffer: studentDiscount,
    memberCount: 63,
    isNew: false,
    description:
      "An independent bookshop with a wall of staff picks, a used-textbook exchange, and the best notebook selection on campus.",
    phone: "+1 250 555 0101",
    website: "https://example.com/paper-lantern-books",
    hours: weekdayHours("09:30", "18:30", ["10:00", "17:00"]),
    offers: [studentDiscount],
    terms: "One stamp per visit with a purchase of $10 or more. Rewards expire 180 days after they're earned.",
  },  {
    id: "biz_dumpling_den",
    slug: "dumpling-den",
    name: "Dumpling Den",
    category: "restaurant",
    tagline: "Soup dumplings folded to order",
    address: "1088 Discovery Avenue",
    city: "Kelowna, BC",
    latitude: 49.938,
    longitude: -119.3994,
    brand: {
      backgroundColor: "#7A2E1F",
      foregroundColor: "#FFFFFF",
      labelColor: "#F2C8BE",
      accentColor: "#F4B860",
      stampIcon: "bowl",
      logoText: "DD",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_dumpling_den",
      name: "Basket card",
      summary: "Buy 7 baskets, get the 8th free",
      stampsRequired: 8,
      rewardTitle: "Free basket",
      rewardValueCents: 1250,
    },
    activeOffer: null,
    memberCount: 97,
    isNew: false,
    description:
      "Xiao long bao, pan-fried potstickers and chili wontons, folded at the window while you watch.",
    phone: "+1 250 555 0117",
    website: "https://example.com/dumpling-den",
    hours: weekdayHours("11:30", "21:00", ["11:30", "21:30"]),
    offers: [],
    terms: "One stamp per basket. Rewards expire 90 days after they're earned.",
  },
  {
    id: "biz_slice_society",
    slug: "slice-society",
    name: "Slice Society",
    category: "restaurant",
    tagline: "New York slices, by the slice",
    address: "1138 Alumni Avenue",
    city: "Kelowna, BC",
    latitude: 49.9392,
    longitude: -119.3959,
    brand: {
      backgroundColor: "#D7263D",
      foregroundColor: "#FFFFFF",
      labelColor: "#FBD0D5",
      accentColor: "#FFE066",
      stampIcon: "star",
      logoText: "SS",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_slice_society",
      name: "Slice card",
      summary: "Buy 5 slices, get your 6th free",
      stampsRequired: 6,
      rewardTitle: "Free slice",
      rewardValueCents: 450,
    },
    activeOffer: null,
    memberCount: 211,
    isNew: false,
    description:
      "Thin, foldable slices from a deck oven that runs until late. Square Sicilian on weekends.",
    phone: "+1 250 555 0188",
    website: "https://example.com/slice-society",
    hours: weekdayHours("11:00", "23:00", ["12:00", "23:59"]),
    offers: [],
    terms: "One stamp per slice. Rewards expire 60 days after they're earned.",
  },
  {
    id: "biz_taqueria_luz",
    slug: "taqueria-luz",
    name: "Taqueria Luz",
    category: "restaurant",
    tagline: "Corn tortillas pressed in house",
    address: "1238 Discovery Avenue",
    city: "Kelowna, BC",
    latitude: 49.9413,
    longitude: -119.4001,
    brand: {
      backgroundColor: "#0E7C66",
      foregroundColor: "#FFFFFF",
      labelColor: "#BDE6DC",
      accentColor: "#FFC145",
      stampIcon: "heart",
      logoText: "TL",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_taqueria_luz",
      name: "Taco card",
      summary: "Buy 9 orders, get your 10th free",
      stampsRequired: 10,
      rewardTitle: "Free taco plate",
      rewardValueCents: 1400,
    },
    activeOffer: freeHorchata,
    memberCount: 158,
    isNew: true,
    description:
      "Al pastor off the trompo, fish tacos on Fridays, and salsas made fresh every morning.",
    phone: "+1 250 555 0129",
    website: "https://example.com/taqueria-luz",
    hours: weekdayHours("11:00", "21:00", ["11:00", "22:00"]),
    offers: [freeHorchata],
    terms: "One stamp per order. Rewards expire 90 days after they're earned.",
  },
  {
    id: "biz_kiyomi_sushi",
    slug: "kiyomi-sushi",
    name: "Kiyomi Sushi",
    category: "restaurant",
    tagline: "Nigiri and hand rolls at the counter",
    address: "1137 Alumni Avenue",
    city: "Kelowna, BC",
    latitude: 49.9389,
    longitude: -119.3945,
    brand: {
      backgroundColor: "#1C2541",
      foregroundColor: "#FFFFFF",
      labelColor: "#B8C2DD",
      accentColor: "#F28482",
      stampIcon: "leaf",
      logoText: "KS",
      logoUrl: null,
      heroImageUrl: null,
    },
    program: {
      id: "prg_kiyomi_sushi",
      name: "Roll card",
      summary: "Buy 9 rolls, get your 10th free",
      stampsRequired: 10,
      rewardTitle: "Free hand roll",
      rewardValueCents: 900,
    },
    activeOffer: null,
    memberCount: 124,
    isNew: false,
    description:
      "A twelve-seat counter serving nigiri, hand rolls and a lunch set that changes daily.",
    phone: "+1 250 555 0146",
    website: "https://example.com/kiyomi-sushi",
    hours: weekdayHours("11:30", "21:00", ["12:00", "21:00"]),
    offers: [],
    terms: "One stamp per roll. Rewards expire 90 days after they're earned.",
  },
];

// The caller's cards. Everything else about a card is derived from these rows.
const cardSeeds = [
  {
    id: "crd_library_cafe",
    businessId: "biz_library_cafe",
    stamps: 7,
    rewards: [
      {
        id: "rwd_library_1",
        title: "Free coffee",
        valueCents: 550,
        earnedAt: ago(8 * DAY + 2 * HOUR),
        expiresAt: ahead(82 * DAY),
      },
    ],
    lifetimeVisits: 37,
    totalSavedCents: 1650,
    rewardsRedeemed: 3,
    savedThisMonthCents: 550,
    joinedAt: ago(86 * DAY),
    lastVisitAt: ago(2 * DAY + 3 * HOUR),
    marketingOptIn: true,
    scanCode: "LP-7K2M-9QXD",
    // Two friends joined through this card's invite link, and one has visited so far.
    referral: { code: "K7QX2MPA", friendStamps: 1, referrerStamps: 1, friendsJoined: 2, friendsRewarded: 1 },
    activity: [
      { type: "stamp", title: "+1 stamp", detail: null, stampsDelta: 1, occurredAt: ago(2 * DAY + 3 * HOUR) },
      {
        type: "referral",
        title: "+1 stamp",
        detail: "A friend you invited made their first visit",
        stampsDelta: 1,
        occurredAt: ago(3 * DAY + 6 * HOUR),
      },
      { type: "stamp", title: "+1 stamp", detail: null, stampsDelta: 1, occurredAt: ago(4 * DAY + 5 * HOUR) },
      { type: "stamp", title: "+1 stamp", detail: null, stampsDelta: 1, occurredAt: ago(6 * DAY + 2 * HOUR) },
      {
        type: "reward_earned",
        title: "Reward earned",
        detail: "Free coffee",
        stampsDelta: 0,
        occurredAt: ago(8 * DAY + 2 * HOUR),
      },
      { type: "stamp", title: "+1 stamp", detail: null, stampsDelta: 1, occurredAt: ago(8 * DAY + 2 * HOUR) },
      {
        type: "redeem",
        title: "Reward used",
        detail: "Free coffee",
        stampsDelta: 0,
        occurredAt: ago(11 * DAY + 4 * HOUR),
      },
      { type: "stamp", title: "+1 stamp", detail: null, stampsDelta: 1, occurredAt: ago(13 * DAY + 1 * HOUR) },
      {
        type: "join",
        title: "Joined Coffee card",
        detail: "Welcome stamp added",
        stampsDelta: 1,
        occurredAt: ago(86 * DAY),
      },
    ],
    messages: [
      { kind: "transactional", body: "7/10. 3 more for a free coffee.", sentAt: ago(2 * DAY + 3 * HOUR), offer: null },
      {
        kind: "transactional",
        body: "Your free coffee is ready. Grab it anytime.",
        sentAt: ago(8 * DAY + 2 * HOUR),
        offer: null,
      },
      {
        kind: "marketing",
        body: "New this week: maple oat latte, made with syrup from a farm in Langley.",
        sentAt: ago(15 * DAY),
        offer: null,
      },
    ],
  },
  {
    id: "crd_noodle_theory",
    businessId: "biz_noodle_theory",
    stamps: 6,
    rewards: [],
    lifetimeVisits: 14,
    totalSavedCents: 1600,
    rewardsRedeemed: 1,
    savedThisMonthCents: 0,
    joinedAt: ago(61 * DAY),
    lastVisitAt: ago(5 * DAY + 1 * HOUR),
    marketingOptIn: true,
    scanCode: "LP-3FVT-8HNA",
    // A bigger welcome for friends, and nobody invited yet.
    referral: { code: "N3BWL8TR", friendStamps: 2, referrerStamps: 1, friendsJoined: 0, friendsRewarded: 0 },
    activity: [
      { type: "stamp", title: "+1 stamp", detail: null, stampsDelta: 1, occurredAt: ago(5 * DAY + 1 * HOUR) },
      { type: "stamp", title: "+1 stamp", detail: null, stampsDelta: 1, occurredAt: ago(12 * DAY + 2 * HOUR) },
      { type: "stamp", title: "+1 stamp", detail: null, stampsDelta: 1, occurredAt: ago(19 * DAY + 3 * HOUR) },
      {
        type: "redeem",
        title: "Reward used",
        detail: "Free ramen bowl",
        stampsDelta: 0,
        occurredAt: ago(40 * DAY),
      },
      {
        type: "join",
        title: "Joined Bowl club",
        detail: "Welcome stamp added",
        stampsDelta: 1,
        occurredAt: ago(61 * DAY),
      },
    ],
    messages: [
      {
        kind: "marketing",
        body: "Just 2 more bowls and your next ramen is free.",
        sentAt: ago(1 * DAY + 4 * HOUR),
        offer: null,
      },
      { kind: "transactional", body: "6/8. 2 more for a free ramen bowl.", sentAt: ago(5 * DAY + 1 * HOUR), offer: null },
    ],
  },
  {
    id: "crd_tidewater_tea",
    businessId: "biz_tidewater_tea",
    stamps: 2,
    rewards: [],
    lifetimeVisits: 2,
    totalSavedCents: 0,
    rewardsRedeemed: 0,
    savedThisMonthCents: 0,
    joinedAt: ago(19 * DAY),
    lastVisitAt: ago(16 * DAY + 6 * HOUR),
    marketingOptIn: true,
    scanCode: "LP-Q4WZ-2RBC",
    // A promotion that fires near two spots the business picked on the map, at any time.
    nearbyPromotions: [
      {
        id: "cmp_tidewater_nearby",
        spots: [
          { id: "spot_campus_library", latitude: 49.94, longitude: -119.3954, radiusMeters: 200 },
          { id: "spot_residences", latitude: 49.9433, longitude: -119.395, radiusMeters: 150 },
        ],
        activeHours: null,
      },
    ],
    // This business has referrals turned off.
    referral: null,
    activity: [
      { type: "offer", title: "Offer added", detail: "Double stamps", stampsDelta: 0, occurredAt: ago(3 * HOUR) },
      { type: "stamp", title: "+1 stamp", detail: null, stampsDelta: 1, occurredAt: ago(16 * DAY + 6 * HOUR) },
      {
        type: "join",
        title: "Joined Tea club",
        detail: "Welcome stamp added",
        stampsDelta: 1,
        occurredAt: ago(19 * DAY),
      },
    ],
    messages: [
      {
        kind: "marketing",
        body: "We miss you! Double stamps through Friday.",
        sentAt: ago(3 * HOUR),
        offer: doubleStamps,
      },
      { kind: "transactional", body: "2/8. 6 more for a free bubble tea.", sentAt: ago(16 * DAY + 6 * HOUR), offer: null },
    ],
  },
];

const SERVER = "http://localhost:3000";
// Every new card starts with one welcome stamp; a referral adds `friendStamps` on top.
const WELCOME_STAMPS = 1;
const detailOnlyKeys = ["description", "phone", "website", "hours", "offers", "terms"];

function membershipFor(businessId) {
  const seed = cardSeeds.find((card) => card.businessId === businessId);
  if (!seed) return null;
  const business = businesses.find((item) => item.id === businessId);
  return {
    cardId: seed.id,
    stamps: seed.stamps,
    stampsRequired: business.program.stampsRequired,
    rewardsAvailable: seed.rewards.length,
  };
}

function summaryOf(business) {
  const summary = {};
  for (const [key, value] of Object.entries(business)) {
    if (!detailOnlyKeys.includes(key)) summary[key] = value;
  }
  // Sample data has no caller location, and opening status is computed on the device.
  return {
    ...summary,
    distanceMeters: null,
    isOpenNow: null,
    todayHours: null,
    membership: membershipFor(business.id),
  };
}

function detailOf(business) {
  const detail = { ...summaryOf(business) };
  for (const key of detailOnlyKeys) detail[key] = business[key];
  return detail;
}

function referralOf(seed) {
  if (!seed.referral) return null;
  const { code, friendStamps, referrerStamps, friendsJoined, friendsRewarded } = seed.referral;
  return {
    url: `${SERVER}/r/${code}`,
    friendStamps,
    friendStartStamps: WELCOME_STAMPS + friendStamps,
    referrerStamps,
    friendsJoined,
    friendsRewarded,
  };
}

function cardOf(seed) {
  const business = businesses.find((item) => item.id === seed.businessId);
  const latest = seed.messages[0] ?? null;
  return {
    id: seed.id,
    businessId: seed.businessId,
    business: summaryOf(business),
    stamps: seed.stamps,
    stampsRequired: business.program.stampsRequired,
    rewardsAvailable: seed.rewards.length,
    rewards: seed.rewards,
    lifetimeVisits: seed.lifetimeVisits,
    totalSavedCents: seed.totalSavedCents,
    joinedAt: seed.joinedAt,
    lastVisitAt: seed.lastVisitAt,
    marketingOptIn: seed.marketingOptIn,
    scanCode: seed.scanCode,
    latestMessage: latest ? { body: latest.body, sentAt: latest.sentAt } : null,
    activeOffer: business.activeOffer,
    walletPassAvailable: false,
    webCardUrl: `${SERVER}/c/act_sample_${seed.id.replace("crd_", "")}`,
    nearbyPromotions: seed.nearbyPromotions ?? [],
    referral: referralOf(seed),
  };
}

function messagesOf(seed) {
  const business = businesses.find((item) => item.id === seed.businessId);
  return seed.messages.map((message, index) => ({
    id: `msg_${seed.id.replace("crd_", "")}_${index + 1}`,
    cardId: seed.id,
    businessId: seed.businessId,
    businessName: business.name,
    kind: message.kind,
    body: message.body,
    sentAt: message.sentAt,
    offer: message.offer,
    shownAsNearbyAlert: false,
  }));
}

function activityOf(seed) {
  return seed.activity.map((item, index) => ({
    id: `evt_${seed.id.replace("crd_", "")}_${index + 1}`,
    ...item,
  }));
}

// GET /cards order: reward waiting first, then fewest stamps left.
const stampsLeft = (card) => card.stampsRequired - card.stamps;
const cards = cardSeeds
  .map(cardOf)
  .sort((a, b) => b.rewardsAvailable - a.rewardsAvailable || stampsLeft(a) - stampsLeft(b));

const allMessages = cardSeeds
  .flatMap(messagesOf)
  .sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());

const savings = {
  currency: "CAD",
  totalSavedCents: cardSeeds.reduce((sum, seed) => sum + seed.totalSavedCents, 0),
  thisMonthCents: cardSeeds.reduce((sum, seed) => sum + seed.savedThisMonthCents, 0),
  rewardsRedeemed: cardSeeds.reduce((sum, seed) => sum + seed.rewardsRedeemed, 0),
  byBusiness: cardSeeds
    .filter((seed) => seed.rewardsRedeemed > 0)
    .map((seed) => ({
      businessId: seed.businessId,
      businessName: businesses.find((item) => item.id === seed.businessId).name,
      savedCents: seed.totalSavedCents,
      rewardsRedeemed: seed.rewardsRedeemed,
    }))
    .sort((a, b) => b.savedCents - a.savedCents),
};

const stampedCard = { ...cards[0], stamps: cards[0].stamps + 1 };
stampedCard.business = {
  ...stampedCard.business,
  membership: { ...stampedCard.business.membership, stamps: stampedCard.stamps },
};

const files = {
  "fixtures-meta.json": { referenceDate: REFERENCE.toISOString() },
  "health.json": { ok: true, name: "loop", version: "0.1.0", walletPassesEnabled: false },
  "device-registration.json": { deviceToken: "ldt_sample_3f9c2b7a", consumerId: "con_sample_01" },
  "businesses.json": { businesses: businesses.map(summaryOf).sort((a, b) => a.name.localeCompare(b.name)) },
  "business-details.json": { businesses: businesses.map(detailOf) },
  "cards.json": { cards },
  "card-details.json": {
    details: cardSeeds.map((seed) => ({
      card: cardOf(seed),
      activity: activityOf(seed),
      messages: messagesOf(seed),
    })),
  },
  "messages.json": { messages: allMessages },
  "savings.json": { savings },
  "tap-result.json": {
    result: {
      outcome: "stamped",
      message: "8/10. 2 more for a free coffee.",
      card: stampedCard,
      stampsEarned: 1,
      rewardEarned: false,
      retryAfterSeconds: null,
    },
  },
  "error.json": { error: { code: "not_found", message: "That business doesn't exist." } },
};

mkdirSync(outDir, { recursive: true });
for (const [name, value] of Object.entries(files)) {
  writeFileSync(join(outDir, name), `${JSON.stringify(value, null, 2)}\n`);
}
console.log(`Wrote ${Object.keys(files).length} fixtures to ${outDir}`);
