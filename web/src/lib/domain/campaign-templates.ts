// Ready-made automations a business can switch on (PRD §8.5 "Templates").
import type {
  CampaignAudience,
  CampaignTrigger,
  OfferTemplate,
} from "@/lib/db/json-types";

export type CampaignTemplate = {
  key: string;
  name: string;
  /** One line for the owner: what it does and when. */
  description: string;
  /** Shown next to the trigger, e.g. "When someone joins". */
  triggerLabel: string;
  messageKind: "transactional" | "marketing";
  trigger: CampaignTrigger;
  audience: CampaignAudience;
  /** Default message. */
  body: string;
  /** A second wording, offered as the B variant when the owner starts an A/B test. */
  alternateBody: string;
  offerTemplate: OfferTemplate | null;
  priority: number;
  cooldownDays: number;
  /** Part of the one-click "recommended" set in onboarding (PRD §7.6 step 6). */
  recommended: boolean;
  /** Marketing automations keep a holdout group so lift can be measured. */
  usesHoldout: boolean;
};

export const CAMPAIGN_TEMPLATES: CampaignTemplate[] = [
  {
    key: "welcome",
    name: "Welcome",
    description: "Greets new members the moment their card is added.",
    triggerLabel: "When someone joins",
    messageKind: "transactional",
    trigger: { type: "joined" },
    audience: { segment: "all" },
    body: "Welcome to {business} rewards! You're at {stamps}/{required}. {remaining} more for a {reward}.",
    alternateBody: "You're in! {stamps}/{required} at {business}. Your {reward} is {remaining} visits away.",
    offerTemplate: null,
    priority: 100,
    cooldownDays: 0,
    recommended: true,
    usesHoldout: false,
  },
  {
    key: "reward_ready",
    name: "Reward ready",
    description: "Tells members as soon as they've earned their reward.",
    triggerLabel: "When a reward is earned",
    messageKind: "transactional",
    trigger: { type: "reward_earned" },
    audience: { segment: "all" },
    body: "Your {reward} is ready. Grab it anytime.",
    alternateBody: "You did it! Your {reward} is waiting at {business}.",
    offerTemplate: null,
    priority: 100,
    cooldownDays: 0,
    recommended: true,
    usesHoldout: false,
  },
  {
    key: "reward_expiring",
    name: "Reward expiring",
    description: "Reminds members a week before an unused reward expires.",
    triggerLabel: "7 days before a reward expires",
    messageKind: "transactional",
    trigger: { type: "reward_expiring", daysBefore: 7 },
    audience: { segment: "reward_waiting" },
    body: "Your {reward} expires {expiry_date}. Don't let it go to waste.",
    alternateBody: "Heads up: your {reward} at {business} expires {expiry_date}.",
    offerTemplate: null,
    priority: 90,
    cooldownDays: 0,
    recommended: true,
    usesHoldout: false,
  },
  {
    key: "win_back",
    name: "Win-back",
    description: "Brings back regulars who have gone quiet for longer than usual.",
    triggerLabel: "When a member becomes at risk",
    messageKind: "marketing",
    trigger: { type: "at_risk" },
    audience: { segment: "at_risk" },
    body: "We miss you! Double stamps on your next visit this week.",
    alternateBody: "It's been a minute. Come back this week for double stamps.",
    offerTemplate: {
      kind: "double_stamps",
      title: "Double stamps",
      description: "Earn 2 stamps on your next visit.",
      value: 0,
      validDays: 7,
    },
    priority: 70,
    cooldownDays: 30,
    recommended: true,
    usesHoldout: true,
  },
  {
    key: "one_more",
    name: "One more for free",
    description: "Nudges members who are one stamp from a reward and haven't been back in a couple of days.",
    triggerLabel: "1 stamp from a reward",
    messageKind: "marketing",
    trigger: { type: "stamps_from_reward", remaining: 1 },
    audience: { segment: "close_to_reward" },
    body: "Just 1 more visit and your {reward} is free.",
    alternateBody: "So close! One more stamp gets you a {reward}.",
    offerTemplate: null,
    priority: 80,
    cooldownDays: 14,
    recommended: false,
    usesHoldout: true,
  },
  {
    key: "lapsed",
    name: "Lapsed",
    description: "A stronger offer for members who haven't visited in 30 days.",
    triggerLabel: "30 days with no visit",
    messageKind: "marketing",
    trigger: { type: "lapsed", days: 30 },
    audience: { segment: "lapsed" },
    body: "It's been a while. Here's a free treat with any purchase this week.",
    alternateBody: "Come say hi. A free treat is on us with your next purchase this week.",
    offerTemplate: {
      kind: "free_item",
      title: "Free treat",
      description: "A free treat with any purchase.",
      value: 0,
      validDays: 7,
    },
    priority: 60,
    cooldownDays: 60,
    recommended: false,
    usesHoldout: true,
  },
  {
    key: "birthday",
    name: "Birthday",
    description: "A birthday treat for members who shared their birthday.",
    triggerLabel: "On their birthday",
    messageKind: "marketing",
    trigger: { type: "birthday" },
    audience: { segment: "all" },
    body: "Happy birthday from {business}! A free treat is waiting on your card.",
    alternateBody: "It's your day! Stop by {business} for a birthday treat on us.",
    offerTemplate: {
      kind: "free_item",
      title: "Birthday treat",
      description: "A free treat for your birthday.",
      value: 0,
      validDays: 14,
    },
    priority: 85,
    cooldownDays: 300,
    recommended: false,
    usesHoldout: false,
  },
  {
    key: "slow_hours",
    name: "Slow-hours boost",
    description: "Fills a quiet window with a same-day double-stamps offer for regulars.",
    triggerLabel: "Tue and Thu, 2–4pm",
    messageKind: "marketing",
    trigger: { type: "time_window", weekdays: [2, 4], startHour: 14, endHour: 16 },
    audience: { segment: "regular" },
    body: "Today 2–4pm only: double stamps.",
    alternateBody: "Quiet afternoon special: double stamps until 4pm today.",
    offerTemplate: {
      kind: "double_stamps",
      title: "Double stamps",
      description: "Earn 2 stamps per visit until 4pm today.",
      value: 0,
      validDays: 0,
    },
    priority: 40,
    cooldownDays: 6,
    recommended: false,
    usesHoldout: true,
  },
  {
    key: "milestone",
    name: "10th visit",
    description: "Thanks members on their 10th visit with a bonus stamp.",
    triggerLabel: "On the 10th visit",
    messageKind: "marketing",
    trigger: { type: "visit_milestone", visits: 10 },
    audience: { segment: "all" },
    body: "That's 10 visits! Thanks for being a regular. A bonus stamp is waiting for next time.",
    alternateBody: "10 visits and counting. Your next visit earns a bonus stamp.",
    offerTemplate: {
      kind: "bonus_stamps",
      title: "Bonus stamp",
      description: "1 extra stamp on your next visit.",
      value: 1,
      validDays: 30,
    },
    priority: 50,
    cooldownDays: 3650,
    recommended: false,
    usesHoldout: false,
  },
  {
    key: "vip_thanks",
    name: "VIP thank-you",
    description: "Thanks members when they become one of your top regulars.",
    triggerLabel: "When a member becomes a VIP",
    messageKind: "marketing",
    trigger: { type: "became_vip" },
    audience: { segment: "vip" },
    body: "You're one of our top regulars. Thank you! Double stamps on your next visit.",
    alternateBody: "VIP status unlocked at {business}. Enjoy double stamps next time.",
    offerTemplate: {
      kind: "double_stamps",
      title: "VIP double stamps",
      description: "Earn 2 stamps on your next visit.",
      value: 0,
      validDays: 14,
    },
    priority: 55,
    cooldownDays: 180,
    recommended: false,
    usesHoldout: false,
  },
];

export function findTemplate(key: string | null | undefined): CampaignTemplate | undefined {
  return CAMPAIGN_TEMPLATES.find((template) => template.key === key);
}

export function describeTrigger(trigger: CampaignTrigger): string {
  switch (trigger.type) {
    case "joined":
      return "When someone joins";
    case "stamps_from_reward":
      return trigger.remaining === 1 ? "1 stamp from a reward" : `${trigger.remaining} stamps from a reward`;
    case "reward_earned":
      return "When a reward is earned";
    case "reward_expiring":
      return `${trigger.daysBefore} days before a reward expires`;
    case "at_risk":
      return "When a member becomes at risk";
    case "lapsed":
      return `${trigger.days} days with no visit`;
    case "visit_milestone":
      return `On visit number ${trigger.visits}`;
    case "birthday":
      return "On their birthday";
    case "time_window":
      return "During a set time window";
    case "became_vip":
      return "When a member becomes a VIP";
    case "manual":
      return "Sent once";
    case "nearby": {
      const named = trigger.spots.length === 1 ? trigger.spots[0].label : "";
      if (named) return `Near ${named}`;
      return trigger.spots.length === 1 ? "Near a spot on the map" : `Near ${trigger.spots.length} spots on the map`;
    }
  }
}
