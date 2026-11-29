// Fictional demo businesses around the UBC Okanagan campus in Kelowna, where the demo runs.
// Names and phone numbers are made up; any resemblance to a real business is unintended.
// Each shop is placed at a real campus building and uses that building's street address,
// so the map looks right on site.
import type { BusinessHours, CardDesign, Category, OfferKind, StampIcon } from "./json-types";

export type SeedBusiness = {
  key: string;
  name: string;
  category: Category;
  tagline: string;
  description: string;
  address: string;
  latitude: number;
  longitude: number;
  phone: string;
  /** Days since the business joined Loop. */
  ageDays: number;
  members: number;
  palette: Pick<CardDesign, "backgroundColor" | "foregroundColor" | "labelColor" | "accentColor">;
  stampIcon: StampIcon;
  logoText: string;
  program: {
    name: string;
    stampsRequired: number;
    rewardTitle: string;
    rewardValueCents: number;
    rewardCostCents: number;
    avgOrderValueCents: number;
  };
  rewardLine: string;
  hours: BusinessHours;
  offer?: { kind: OfferKind; title: string; description: string; value: number; days: number };
};

const weekdays = (opens: string, closes: string, satSun: [string, string] | null): BusinessHours => {
  const weekend = satSun ? { opens: satSun[0], closes: satSun[1] } : { opens: null, closes: null };
  const weekday = { opens, closes };
  return [weekend, weekday, weekday, weekday, weekday, weekday, weekend];
};

export const CAMPUS_CENTER = { latitude: 49.9404, longitude: -119.3966 };
export const DEMO_CITY = "Kelowna, BC";

export const SEED_BUSINESSES: SeedBusiness[] = [
  {
    key: "library-cafe",
    name: "The Library Café",
    category: "coffee",
    tagline: "Slow-bar espresso next to the stacks",
    description:
      "A student-run espresso bar in The Commons, next to the library. Single-origin pour-overs, oat-milk everything, and the quietest corner tables on campus. Open early for 8am lectures.",
    address: "3297 University Way",
    latitude: 49.9404,
    longitude: -119.3953,
    phone: "+1 250 555 0142",
    ageDays: 150,
    members: 240,
    palette: { backgroundColor: "#1F3A2E", foregroundColor: "#FFFFFF", labelColor: "#B9D1C4", accentColor: "#E8B04A" },
    stampIcon: "cup",
    logoText: "LC",
    program: {
      name: "Coffee card",
      stampsRequired: 10,
      rewardTitle: "Free coffee",
      rewardValueCents: 550,
      rewardCostCents: 120,
      avgOrderValueCents: 675,
    },
    rewardLine: "Buy 9, get your 10th coffee free",
    hours: weekdays("07:00", "18:00", ["09:00", "16:00"]),
  },
  {
    key: "tidewater-tea",
    name: "Tidewater Tea Bar",
    category: "bubble_tea",
    tagline: "Brown sugar boba, shaken to order",
    description:
      "Hand-shaken milk teas and fruit teas with house-made tapioca. Adjustable sweetness and ice on every drink.",
    address: "3272 University Way",
    latitude: 49.9412,
    longitude: -119.3961,
    phone: "+1 250 555 0187",
    ageDays: 95,
    members: 86,
    palette: { backgroundColor: "#3B2A63", foregroundColor: "#FFFFFF", labelColor: "#CBBEEA", accentColor: "#FFB3D1" },
    stampIcon: "cup",
    logoText: "TT",
    program: {
      name: "Tea card",
      stampsRequired: 8,
      rewardTitle: "Free bubble tea",
      rewardValueCents: 700,
      rewardCostCents: 160,
      avgOrderValueCents: 780,
    },
    rewardLine: "Buy 7, your 8th tea is on us",
    hours: weekdays("11:00", "21:00", ["12:00", "21:00"]),
    offer: {
      kind: "double_stamps",
      title: "Double stamps week",
      description: "Earn 2 stamps on every visit this week.",
      value: 0,
      days: 5,
    },
  },
  {
    key: "rise-and-crumb",
    name: "Rise & Crumb Bakehouse",
    category: "bakery",
    tagline: "Sourdough and croissants baked at 5am",
    description:
      "Small-batch bakery turning out croissants, cardamom buns and sourdough loaves every morning. When the racks are empty, we close.",
    address: "1255 International Mews",
    latitude: 49.9418,
    longitude: -119.396,
    phone: "+1 250 555 0119",
    ageDays: 80,
    members: 64,
    palette: { backgroundColor: "#F3E3C8", foregroundColor: "#3A2415", labelColor: "#8A6A4D", accentColor: "#C8553D" },
    stampIcon: "donut",
    logoText: "RC",
    program: {
      name: "Bakery card",
      stampsRequired: 8,
      rewardTitle: "Free pastry",
      rewardValueCents: 475,
      rewardCostCents: 130,
      avgOrderValueCents: 920,
    },
    rewardLine: "Collect 8 stamps, get a free pastry",
    hours: weekdays("06:30", "15:00", ["07:30", "14:00"]),
    offer: {
      kind: "free_item",
      title: "Free cookie before 9am",
      description: "A free cookie with any coffee before 9am.",
      value: 0,
      days: 9,
    },
  },
  {
    key: "noodle-theory",
    name: "Noodle Theory",
    category: "restaurant",
    tagline: "Hand-pulled noodles, ten-minute lunches",
    description:
      "Biang biang noodles, cumin lamb and chili oil made in-house. Built for the gap between two lectures.",
    address: "3247 University Way",
    latitude: 49.9406,
    longitude: -119.3967,
    phone: "+1 250 555 0163",
    ageDays: 70,
    members: 72,
    palette: { backgroundColor: "#B5341C", foregroundColor: "#FFFFFF", labelColor: "#F6C7BC", accentColor: "#FFD166" },
    stampIcon: "bowl",
    logoText: "NT",
    program: {
      name: "Lunch card",
      stampsRequired: 8,
      rewardTitle: "Free noodle bowl",
      rewardValueCents: 1450,
      rewardCostCents: 430,
      avgOrderValueCents: 1580,
    },
    rewardLine: "8 bowls and the next one's free",
    hours: weekdays("11:00", "20:00", ["11:30", "20:00"]),
  },
  {
    key: "sugar-pine",
    name: "Sugar Pine Scoops",
    category: "dessert",
    tagline: "Small-batch ice cream, weird flavors welcome",
    description:
      "Rotating flavors like miso caramel and London fog, scooped into waffle cones pressed while you wait.",
    address: "3187 University Way",
    latitude: 49.94,
    longitude: -119.3979,
    phone: "+1 250 555 0131",
    ageDays: 55,
    members: 41,
    palette: { backgroundColor: "#FFD9E4", foregroundColor: "#4A1730", labelColor: "#9C4F6E", accentColor: "#E0457B" },
    stampIcon: "heart",
    logoText: "SP",
    program: {
      name: "Scoop card",
      stampsRequired: 6,
      rewardTitle: "Free scoop",
      rewardValueCents: 525,
      rewardCostCents: 110,
      avgOrderValueCents: 850,
    },
    rewardLine: "Every 6th scoop is free",
    hours: weekdays("12:00", "21:00", ["12:00", "22:00"]),
  },
  {
    key: "fade-lab",
    name: "Fade Lab Barbers",
    category: "barber",
    tagline: "Sharp fades, no small talk required",
    description: "Walk-ins and bookings. Skin fades, tapers, beard trims and student pricing on weekdays.",
    address: "1240 International Mews",
    latitude: 49.9416,
    longitude: -119.397,
    phone: "+1 250 555 0176",
    ageDays: 60,
    members: 38,
    palette: { backgroundColor: "#16181D", foregroundColor: "#FFFFFF", labelColor: "#9BA1AD", accentColor: "#D4A24C" },
    stampIcon: "scissors",
    logoText: "FL",
    program: {
      name: "Cut card",
      stampsRequired: 6,
      rewardTitle: "Free haircut",
      rewardValueCents: 3500,
      rewardCostCents: 1200,
      avgOrderValueCents: 3800,
    },
    rewardLine: "5 cuts, your 6th is free",
    hours: weekdays("10:00", "19:00", ["10:00", "17:00"]),
  },
  {
    key: "summit-cycle",
    name: "Summit Cycle Studio",
    category: "fitness",
    tagline: "45-minute rides, loud playlists",
    description: "Indoor cycling classes from 6:30am. First ride is free, shoes included.",
    address: "3211 Athletics Court",
    latitude: 49.9381,
    longitude: -119.3975,
    phone: "+1 250 555 0158",
    ageDays: 45,
    members: 33,
    palette: { backgroundColor: "#0B2545", foregroundColor: "#FFFFFF", labelColor: "#9DB4D6", accentColor: "#35E0A1" },
    stampIcon: "dumbbell",
    logoText: "SC",
    program: {
      name: "Ride card",
      stampsRequired: 10,
      rewardTitle: "Free class",
      rewardValueCents: 2200,
      rewardCostCents: 400,
      avgOrderValueCents: 2200,
    },
    rewardLine: "Ride 10 times, the 11th is free",
    hours: weekdays("06:30", "20:30", ["08:00", "14:00"]),
  },
  {
    key: "paper-crane",
    name: "Paper Crane Books & Gifts",
    category: "retail",
    tagline: "Used textbooks, new stationery",
    description:
      "Independent bookshop with secondhand course texts, Japanese stationery and a wall of staff picks.",
    address: "1148 Research Road",
    latitude: 49.9392,
    longitude: -119.3984,
    phone: "+1 250 555 0104",
    ageDays: 38,
    members: 29,
    palette: { backgroundColor: "#22333B", foregroundColor: "#FFFFFF", labelColor: "#A9BCC4", accentColor: "#F2C14E" },
    stampIcon: "star",
    logoText: "PC",
    program: {
      name: "Reader card",
      stampsRequired: 8,
      rewardTitle: "$10 off",
      rewardValueCents: 1000,
      rewardCostCents: 1000,
      avgOrderValueCents: 3200,
    },
    rewardLine: "8 visits earns $10 off",
    hours: weekdays("09:30", "18:30", ["11:00", "17:00"]),
  },
  {
    key: "grindstone",
    name: "Grindstone Espresso Bar",
    category: "coffee",
    tagline: "Fast flat whites for the south campus crowd",
    description: "Walk-up window near the engineering buildings. Espresso, drip and a rotating cold brew on tap.",
    address: "1137 Alumni Avenue",
    latitude: 49.9389,
    longitude: -119.3945,
    phone: "+1 250 555 0195",
    ageDays: 28,
    members: 47,
    palette: { backgroundColor: "#2B2118", foregroundColor: "#FFF6EA", labelColor: "#C9AE93", accentColor: "#FF8A3D" },
    stampIcon: "bolt",
    logoText: "GE",
    program: {
      name: "Espresso card",
      stampsRequired: 9,
      rewardTitle: "Free espresso drink",
      rewardValueCents: 600,
      rewardCostCents: 130,
      avgOrderValueCents: 640,
    },
    rewardLine: "Buy 8 drinks, the 9th is free",
    hours: weekdays("07:00", "17:00", null),
  },
  {
    key: "matcha-hour",
    name: "Matcha Hour",
    category: "dessert",
    tagline: "Ceremonial matcha, soft serve and mochi",
    description: "A new matcha bar with whisked-to-order lattes, hojicha soft serve and fresh daifuku.",
    address: "1267 Discovery Avenue",
    latitude: 49.942,
    longitude: -119.3983,
    phone: "+1 250 555 0127",
    ageDays: 6,
    members: 14,
    palette: { backgroundColor: "#DCE8C8", foregroundColor: "#22331A", labelColor: "#5F7550", accentColor: "#4E8B3A" },
    stampIcon: "leaf",
    logoText: "MH",
    program: {
      name: "Matcha card",
      stampsRequired: 7,
      rewardTitle: "Free matcha latte",
      rewardValueCents: 675,
      rewardCostCents: 170,
      avgOrderValueCents: 790,
    },
    rewardLine: "6 visits, then a latte on us",
    hours: weekdays("10:00", "19:00", ["10:00", "19:00"]),
    offer: {
      kind: "bonus_stamps",
      title: "Opening week bonus",
      description: "1 extra stamp on your first visit.",
      value: 1,
      days: 8,
    },
  },
];

export const FIRST_NAMES = [
  "Aiden", "Maya", "Liam", "Sofia", "Noah", "Priya", "Ethan", "Mei", "Lucas", "Zara",
  "Omar", "Hana", "Leo", "Ava", "Kai", "Nina", "Ravi", "Chloe", "Mateo", "Yuki",
  "Sam", "Ines", "Dev", "Lena", "Theo", "Amara", "Jun", "Elena", "Felix", "Tara",
  "Hugo", "Mina", "Arjun", "Ruby", "Niko", "Layla", "Owen", "Sana", "Ezra", "Iris",
  "Tomas", "Anika", "Jonah", "Farah", "Cole", "Naomi", "Idris", "Clara", "Bo", "Esme",
  "Rohan", "Vera", "Milo", "Alma", "Kian", "Dara", "Luca", "Noor", "Pablo", "Wren",
];

export const LAST_INITIALS = "ABCDGHJKLMNOPRSTWY";

export const DEMO_OWNER = { email: "demo@loop.app", password: "loopdemo", name: "Jamie Rivera" };
export const DEMO_ADMIN = { email: "admin@loop.app", password: "loopadmin", name: "Loop Admin" };
export const DEMO_STAFF = [
  { name: "Maya", pin: "1234" },
  { name: "Jordan", pin: "2468" },
];
