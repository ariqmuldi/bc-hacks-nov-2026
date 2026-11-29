import type { HookType, ReelFormat } from "@/types/domain";

// Sample creators for the simulated Instagram connection. Each one supplies
// enough material to fill a believable account: 50 past reels, a competitor
// feed, and sensible defaults for the onboarding questions.

export type PersonaPost = {
  topic: string;
  hookType: HookType;
  format: ReelFormat;
  /** First line of the caption. Doubles as the spoken hook in the transcript. */
  hook: string;
  body: string;
};

export type Persona = {
  key: string;
  label: string;
  handle: string;
  niche: string;
  audience: string;
  feeling: string;
  formats: ReelFormat[];
  cadence: string;
  followers: number;
  medianViews: number;
  competitors: string[];
  posts: PersonaPost[];
  /** Posts in the same niche, worded the way other accounts would. Used for the competitor feed. */
  competitorPosts: PersonaPost[];
  hashtags: string[];
};

const builder: Persona = {
  key: "builder",
  label: "Indie app builder",
  handle: "shipswithsam",
  niche: "Building and launching small apps in public",
  audience: "Developers and designers who want to ship their own product on the side",
  feeling: "That shipping is doable this week, not someday",
  formats: ["talking_head", "broll_text", "list"],
  cadence: "Most days",
  followers: 18400,
  medianViews: 9200,
  competitors: ["buildwithmaya", "indiehackerdan", "shipfastjo", "nocodenina", "devlogleo"],
  hashtags: ["#buildinpublic", "#indiedev", "#appdev", "#solofounder"],
  posts: [
    { topic: "Launching", hookType: "question", format: "talking_head", hook: "Why does nobody tell you launch day is the easy part?", body: "The work starts the week after. Here is the checklist I run for the first seven days." },
    { topic: "Launching", hookType: "number", format: "list", hook: "3 things I'd do before launching my next app", body: "Collect emails early, record the demo first, and set a price before writing code." },
    { topic: "Launching", hookType: "story", format: "story", hook: "I launched to zero users. Here is what I changed.", body: "I stopped building in private and started posting the ugly screenshots." },
    { topic: "Pricing", hookType: "contrarian", format: "talking_head", hook: "Stop making your app free.", body: "Free users give you the least useful feedback. Charge five dollars and watch who stays." },
    { topic: "Pricing", hookType: "bold_claim", format: "talking_head", hook: "Your first price is always too low.", body: "Double it, lose a few signups, and keep the customers who actually need it." },
    { topic: "Pricing", hookType: "how_to", format: "broll_text", hook: "How to pick a price in ten minutes", body: "Find three competitors, price in the middle, and change it after twenty sales." },
    { topic: "Design", hookType: "number", format: "list", hook: "5 small design fixes that make an app feel expensive", body: "Bigger tap targets, fewer colours, real empty states, consistent spacing, and one font." },
    { topic: "Design", hookType: "question", format: "talking_head", hook: "Is your onboarding losing half your users?", body: "Count the screens before the first win. If it is more than three, cut one today." },
    { topic: "Design", hookType: "bold_claim", format: "broll_text", hook: "The best onboarding is no onboarding.", body: "Drop people into a working example and let them edit it." },
    { topic: "Marketing", hookType: "contrarian", format: "talking_head", hook: "You don't need a marketing budget. You need 30 videos.", body: "One short video a day about the thing you're building beats any ad I've run." },
    { topic: "Marketing", hookType: "story", format: "story", hook: "One video brought in more users than a month of ads.", body: "It was a 20 second screen recording with a single sentence on top." },
    { topic: "Marketing", hookType: "how_to", format: "talking_head", hook: "How to find your first 100 users without ads", body: "Go where they already complain, answer the question, and mention the app last." },
    { topic: "Motivation", hookType: "question", format: "talking_head", hook: "What if you only had 2 hours a day to build?", body: "That's all I have. One feature per week, shipped on Friday, no exceptions." },
    { topic: "Motivation", hookType: "bold_claim", format: "talking_head", hook: "Consistency beats talent in app building.", body: "The developers I know who made it are the ones who shipped every single week." },
    { topic: "Motivation", hookType: "story", format: "story", hook: "I almost quit at 40 downloads.", body: "Then one stranger emailed to say it saved them an hour a day." },
    { topic: "Tools", hookType: "number", format: "list", hook: "4 tools I use to ship an app in a weekend", body: "A starter template, a hosted database, a payments link and a screen recorder." },
    { topic: "Tools", hookType: "how_to", format: "broll_text", hook: "How I plan a feature in one page", body: "Problem, the smallest version, what I won't build, and how I'll know it worked." },
    { topic: "Tools", hookType: "contrarian", format: "talking_head", hook: "Stop learning new frameworks.", body: "Pick the boring stack you already know and spend the time on the product." },
  ],
  competitorPosts: [
    { topic: "Launching", hookType: "question", format: "talking_head", hook: "Why did my app get 10,000 downloads with no ads?", body: "One thing changed: I posted the build every single day for a month." },
    { topic: "Launching", hookType: "number", format: "list", hook: "7 launch mistakes that cost me my first 1,000 users", body: "No waitlist, no demo video, launching on a Friday, and four more." },
    { topic: "Pricing", hookType: "contrarian", format: "talking_head", hook: "Lifetime deals are killing your app.", body: "You're trading every future month of revenue for one good week." },
    { topic: "Pricing", hookType: "story", format: "story", hook: "I tripled my price and revenue went up.", body: "Fewer support emails, better customers, and nobody asked for a refund." },
    { topic: "Design", hookType: "bold_claim", format: "broll_text", hook: "This one screen decides if people keep your app.", body: "It's the first screen after signup. Most apps waste it on a tour." },
    { topic: "Design", hookType: "how_to", format: "talking_head", hook: "How to make your app look designed in 15 minutes", body: "Pick one accent colour, one radius, and delete every border you can." },
    { topic: "Marketing", hookType: "question", format: "talking_head", hook: "Are you posting your app the wrong way?", body: "Nobody cares about features. Show the before and after instead." },
    { topic: "Marketing", hookType: "number", format: "list", hook: "3 videos every app founder should post this week", body: "The problem, the ugly first version, and one customer using it." },
    { topic: "Motivation", hookType: "story", format: "story", hook: "I built 9 apps that failed before this one.", body: "What the tenth one had that the others didn't: a customer before the code." },
    { topic: "Tools", hookType: "bold_claim", format: "broll_text", hook: "AI won't build your app. This will.", body: "A clear one-page spec. The tools only work when you know what you want." },
    { topic: "Tools", hookType: "how_to", format: "talking_head", hook: "How I ship a feature every day with a full-time job", body: "I write the plan at lunch and only code what's on the page that night." },
    { topic: "Launching", hookType: "contrarian", format: "talking_head", hook: "Don't launch on Product Hunt.", body: "Launch where your users already are. For me that was a subreddit of 4,000 people." },
  ],
};

const fitness: Persona = {
  key: "fitness",
  label: "Strength coach",
  handle: "coachriley.lifts",
  niche: "Strength training for busy people",
  audience: "People in their 30s with a desk job and 45 minutes, three times a week",
  feeling: "Capable, and a bit called out",
  formats: ["talking_head", "list", "broll_text"],
  cadence: "Most days",
  followers: 42600,
  medianViews: 15800,
  competitors: ["liftwithlena", "strongdadsam", "minimalistmuscle", "deskbodfix", "coachtori"],
  hashtags: ["#strengthtraining", "#fitover30", "#gymtips", "#homeworkout"],
  posts: [
    { topic: "Progressive overload", hookType: "question", format: "talking_head", hook: "Why does nobody explain progressive overload properly?", body: "It isn't more weight every week. It's one more rep, then one more plate, in that order." },
    { topic: "Progressive overload", hookType: "number", format: "list", hook: "3 ways to progress when the weights stop going up", body: "Add a rep, slow the lowering, or shorten the rest by fifteen seconds." },
    { topic: "Progressive overload", hookType: "contrarian", format: "talking_head", hook: "Stop adding weight every session.", body: "Earn the next plate by owning the top of your rep range first." },
    { topic: "Protein", hookType: "bold_claim", format: "talking_head", hook: "You are eating half the protein you think you are.", body: "Weigh one day of food and you'll see it. Here's the easy fix for breakfast." },
    { topic: "Protein", hookType: "how_to", format: "broll_text", hook: "How to hit 140 grams of protein without shakes", body: "Greek yoghurt at breakfast, double meat at lunch, eggs as the snack." },
    { topic: "Protein", hookType: "number", format: "list", hook: "4 high-protein lunches I make in ten minutes", body: "Tuna rice bowl, chicken wrap, cottage cheese toast and a turkey chilli I batch on Sunday." },
    { topic: "Short workouts", hookType: "question", format: "talking_head", hook: "Only have 30 minutes? Do this.", body: "Two compound lifts, one accessory, and you're done. No circuit, no finisher." },
    { topic: "Short workouts", hookType: "contrarian", format: "talking_head", hook: "You don't need five gym days.", body: "Three full-body sessions beat a six-day split you skip half of." },
    { topic: "Short workouts", hookType: "story", format: "story", hook: "I cut my workouts to 35 minutes and got stronger.", body: "Less junk volume, longer rests, and I finally recovered between sessions." },
    { topic: "Form", hookType: "how_to", format: "talking_head", hook: "How to fix your squat depth in one session", body: "Elevate your heels, pause at the bottom, and film it from the side." },
    { topic: "Form", hookType: "bold_claim", format: "broll_text", hook: "Your deadlift isn't a back exercise.", body: "Push the floor away with your legs and the bar follows." },
    { topic: "Form", hookType: "number", format: "list", hook: "3 cues that fixed my bench press", body: "Squeeze the bar, feet back, and bring the bar to your lower chest." },
    { topic: "Mindset", hookType: "story", format: "story", hook: "I skipped the gym for a year. Here's how I came back.", body: "I made the session so small I couldn't say no: ten minutes, two lifts." },
    { topic: "Mindset", hookType: "question", format: "talking_head", hook: "What if motivation was never the problem?", body: "You don't need to want to go. You need a time, a plan and shoes by the door." },
    { topic: "Mindset", hookType: "bold_claim", format: "talking_head", hook: "The best program is the one you don't quit.", body: "Pick the plan you can do on your worst week and run it for six months." },
    { topic: "Recovery", hookType: "contrarian", format: "talking_head", hook: "Stop stretching before you lift.", body: "Warm up with the lift itself. Save the long holds for after." },
    { topic: "Recovery", hookType: "how_to", format: "broll_text", hook: "How to sleep better on training days", body: "Lift earlier, eat carbs at dinner, and get out of bed at the same time every day." },
    { topic: "Recovery", hookType: "number", format: "list", hook: "3 signs you need a lighter week", body: "Your warm-ups feel heavy, your sleep is off, and small joints start to ache." },
  ],
  competitorPosts: [
    { topic: "Progressive overload", hookType: "question", format: "talking_head", hook: "Why are you still lifting the same weights as last year?", body: "You aren't tracking. Write down one number per lift and beat it next week." },
    { topic: "Protein", hookType: "number", format: "list", hook: "5 protein sources that cost under two dollars a serving", body: "Eggs, tinned tuna, lentils, chicken thighs and cottage cheese." },
    { topic: "Protein", hookType: "contrarian", format: "talking_head", hook: "You don't need protein within 30 minutes.", body: "Total for the day is what matters. Stop racing home from the gym." },
    { topic: "Short workouts", hookType: "bold_claim", format: "broll_text", hook: "Two sets is enough.", body: "If they are hard sets taken close to failure, the third one adds almost nothing." },
    { topic: "Short workouts", hookType: "how_to", format: "talking_head", hook: "How to train your whole body in 25 minutes", body: "Squat, push, pull, done. Supersets with a timer, and no phone." },
    { topic: "Form", hookType: "question", format: "talking_head", hook: "Does your lower back hurt after rows?", body: "You're standing too upright. Hinge, brace, and pull to your hip." },
    { topic: "Form", hookType: "number", format: "list", hook: "4 squat mistakes I see every single day", body: "Heels lifting, knees caving, bar too high, and rushing the bottom." },
    { topic: "Mindset", hookType: "story", format: "story", hook: "I trained for 10 years. This is what I'd skip.", body: "Program hopping, fasted cardio, and every supplement except creatine." },
    { topic: "Mindset", hookType: "contrarian", format: "talking_head", hook: "Discipline is overrated.", body: "Make it easy instead: same days, same time, same three lifts." },
    { topic: "Recovery", hookType: "bold_claim", format: "broll_text", hook: "Walking is the most underrated fat loss tool.", body: "Eight thousand steps does more than the cardio you're dreading." },
    { topic: "Recovery", hookType: "how_to", format: "talking_head", hook: "How to deload without losing progress", body: "Keep the weight, halve the sets, and leave three reps in the tank." },
    { topic: "Progressive overload", hookType: "story", format: "story", hook: "I added 40 kilos to my squat in a year. Here's the plan.", body: "Three days a week, one top set, two back-off sets, and a logbook." },
  ],
};

const money: Persona = {
  key: "money",
  label: "Personal finance",
  handle: "paydaywithpriya",
  niche: "Personal finance for your first decade of work",
  audience: "People in their twenties with a first real salary and no plan for it",
  feeling: "Calm and in control of their money",
  formats: ["talking_head", "list", "story"],
  cadence: "Most days",
  followers: 31200,
  medianViews: 12400,
  competitors: ["budgetwithben", "moneymoveskai", "savewithsofia", "thefirstsalary", "investingamy"],
  hashtags: ["#personalfinance", "#moneytips", "#budgeting", "#investing101"],
  posts: [
    { topic: "Budgeting", hookType: "question", format: "talking_head", hook: "Where does your salary actually go?", body: "Track one month with three buckets and you'll find the leak in a week." },
    { topic: "Budgeting", hookType: "number", format: "list", hook: "3 accounts everyone should open on their first payday", body: "Bills, spending and savings. Automate the transfers the day you get paid." },
    { topic: "Budgeting", hookType: "contrarian", format: "talking_head", hook: "Stop tracking every coffee.", body: "Fix the big three: rent, transport and food. The rest is noise." },
    { topic: "Saving", hookType: "how_to", format: "broll_text", hook: "How to save your first 1,000 without noticing", body: "Move it the morning you're paid, into an account with no card." },
    { topic: "Saving", hookType: "story", format: "story", hook: "I saved 10,000 on an average salary. Here's how.", body: "I kept my student rent for two more years and banked every raise." },
    { topic: "Saving", hookType: "bold_claim", format: "talking_head", hook: "An emergency fund is the best investment you'll make.", body: "It's what stops one bad month turning into a year of debt." },
    { topic: "Investing", hookType: "question", format: "talking_head", hook: "Are you waiting for the right time to invest?", body: "There isn't one. A small monthly amount beats a perfect entry." },
    { topic: "Investing", hookType: "number", format: "list", hook: "3 investing rules I wish I knew at 22", body: "Start small, buy the whole market, and don't look for a year." },
    { topic: "Investing", hookType: "contrarian", format: "talking_head", hook: "Stop picking stocks.", body: "Most professionals lose to the index. Buy it and get on with your life." },
    { topic: "Debt", hookType: "how_to", format: "talking_head", hook: "How to pay off a credit card twice as fast", body: "Pay weekly instead of monthly, and put every refund straight onto it." },
    { topic: "Debt", hookType: "story", format: "story", hook: "I paid off 14,000 of debt in 18 months.", body: "One spreadsheet, one side job, and I told a friend the number." },
    { topic: "Debt", hookType: "bold_claim", format: "broll_text", hook: "Minimum payments are a trap.", body: "On a typical card they keep you in debt for more than ten years." },
    { topic: "Salary", hookType: "question", format: "talking_head", hook: "When did you last ask for a raise?", body: "Bring three numbers: what you shipped, the market rate, and what you want." },
    { topic: "Salary", hookType: "how_to", format: "talking_head", hook: "How to negotiate your first job offer", body: "Say thank you, ask for the range, and name a number ten percent above it." },
    { topic: "Salary", hookType: "number", format: "list", hook: "4 things to do with every raise", body: "Raise your savings first, then your investing, then one thing you'll enjoy." },
    { topic: "Habits", hookType: "contrarian", format: "talking_head", hook: "Budgets don't work. Systems do.", body: "Automate the good decision once and you never need willpower again." },
    { topic: "Habits", hookType: "bold_claim", format: "talking_head", hook: "Your 20s set up your 40s.", body: "The first ten years of saving do more than the next twenty combined." },
    { topic: "Habits", hookType: "story", format: "story", hook: "I checked my bank balance every day for a month.", body: "I spent less without trying. Looking at the number was the whole trick." },
  ],
  competitorPosts: [
    { topic: "Budgeting", hookType: "number", format: "list", hook: "5 expenses quietly eating your paycheck", body: "Subscriptions, delivery fees, bank charges, unused memberships and impulse upgrades." },
    { topic: "Budgeting", hookType: "question", format: "talking_head", hook: "Why are you broke two weeks after payday?", body: "Your bills and your spending live in the same account. Split them." },
    { topic: "Saving", hookType: "contrarian", format: "talking_head", hook: "Saving 10% isn't enough anymore.", body: "Aim for twenty and start with the raise you haven't spent yet." },
    { topic: "Saving", hookType: "how_to", format: "broll_text", hook: "How to save for a house on one income", body: "Fix the deposit number, split it by month, and move it before rent." },
    { topic: "Investing", hookType: "bold_claim", format: "talking_head", hook: "The best investors do almost nothing.", body: "They buy the same fund every month and forget the password." },
    { topic: "Investing", hookType: "story", format: "story", hook: "I invested 100 a month for five years. Here's the total.", body: "It's less about the return and more about never missing a month." },
    { topic: "Debt", hookType: "number", format: "list", hook: "3 debts to pay off first", body: "Anything over fifteen percent, anything with a fee, then the smallest balance." },
    { topic: "Debt", hookType: "question", format: "talking_head", hook: "Should you invest or pay off debt first?", body: "Compare the rates. Above seven percent, the debt wins every time." },
    { topic: "Salary", hookType: "contrarian", format: "talking_head", hook: "Loyalty is costing you 20% of your salary.", body: "People who move every three years out-earn the ones who stay." },
    { topic: "Salary", hookType: "how_to", format: "talking_head", hook: "How to ask for a raise in one email", body: "What you delivered, what the market pays, and the number you're asking for." },
    { topic: "Habits", hookType: "bold_claim", format: "broll_text", hook: "One habit made me a saver.", body: "I pay myself the same day I get paid, before I can look at the balance." },
    { topic: "Habits", hookType: "story", format: "story", hook: "I did a no-spend month. It changed two things.", body: "I cook now, and I stopped shopping when I'm bored." },
  ],
};

const cooking: Persona = {
  key: "cooking",
  label: "Weeknight cooking",
  handle: "weeknightwithnoor",
  niche: "Fast, high-protein weeknight dinners",
  audience: "People who get home at seven and still want a real dinner",
  feeling: "Hungry, and sure they can pull it off tonight",
  formats: ["broll_text", "list", "talking_head"],
  cadence: "Most days",
  followers: 56800,
  medianViews: 21500,
  competitors: ["dinnerin20", "mealprepmilo", "proteinpantry", "onepanolivia", "budgetbitesjay"],
  hashtags: ["#weeknightdinner", "#highprotein", "#easyrecipes", "#mealprep"],
  posts: [
    { topic: "One-pan dinners", hookType: "question", format: "broll_text", hook: "What if dinner only used one pan?", body: "Chicken thighs, tinned tomatoes, butter beans. Twenty minutes, one pan to wash." },
    { topic: "One-pan dinners", hookType: "number", format: "list", hook: "3 one-pan dinners I make every single week", body: "Harissa chicken and chickpeas, sausage and peppers, and a lemony orzo." },
    { topic: "One-pan dinners", hookType: "how_to", format: "broll_text", hook: "How to make crispy chicken thighs every time", body: "Dry them, start skin-side down in a cold pan, and don't touch them for ten minutes." },
    { topic: "Meal prep", hookType: "contrarian", format: "talking_head", hook: "Stop meal prepping full meals.", body: "Prep parts instead: a grain, a protein, a sauce. Mix them differently every night." },
    { topic: "Meal prep", hookType: "number", format: "list", hook: "4 sauces that make any leftovers taste new", body: "Chilli crisp yoghurt, green tahini, miso butter and a quick peanut sauce." },
    { topic: "Meal prep", hookType: "story", format: "story", hook: "I prepped for 30 minutes on Sunday and ate well all week.", body: "A tray of chicken, a pot of rice and two sauces. That was all of it." },
    { topic: "High protein", hookType: "bold_claim", format: "broll_text", hook: "This pasta has 50 grams of protein.", body: "Blend cottage cheese into the sauce and nobody will know." },
    { topic: "High protein", hookType: "how_to", format: "broll_text", hook: "How to add 30 grams of protein to any dinner", body: "A tin of beans, a handful of edamame, or an egg on top." },
    { topic: "High protein", hookType: "question", format: "talking_head", hook: "Still hungry an hour after dinner?", body: "There wasn't enough protein on the plate. Here's what a filling one looks like." },
    { topic: "Budget", hookType: "number", format: "list", hook: "5 dinners that cost under three dollars a plate", body: "Lentil dal, egg fried rice, bean chilli, tuna pasta and a potato curry." },
    { topic: "Budget", hookType: "contrarian", format: "talking_head", hook: "Chicken breast is a waste of money.", body: "Thighs are cheaper, harder to overcook, and taste better. Switch this week." },
    { topic: "Budget", hookType: "story", format: "story", hook: "I fed two people for a week on forty dollars.", body: "One shop, seven dinners, and nothing went in the bin." },
    { topic: "Technique", hookType: "how_to", format: "broll_text", hook: "How to cook rice that never sticks", body: "Rinse it, use the knuckle rule, lid on, and leave it alone for ten minutes after." },
    { topic: "Technique", hookType: "bold_claim", format: "broll_text", hook: "You're under-salting your pasta water.", body: "It should taste like the sea. That's where most of the flavour comes from." },
    { topic: "Technique", hookType: "question", format: "talking_head", hook: "Why does restaurant food taste better?", body: "More salt, more acid, and a hotter pan than you're brave enough to use." },
    { topic: "Fast meals", hookType: "number", format: "list", hook: "3 dinners faster than ordering in", body: "Garlic butter prawns, a ten-minute noodle bowl and loaded eggs on toast." },
    { topic: "Fast meals", hookType: "contrarian", format: "talking_head", hook: "You don't need a recipe.", body: "Protein, veg, starch, sauce. Learn four sauces and you can cook anything." },
    { topic: "Fast meals", hookType: "story", format: "story", hook: "I cooked dinner in 12 minutes after a 10-hour day.", body: "It works because I only decide once: the same five dinners on a rota." },
  ],
  competitorPosts: [
    { topic: "One-pan dinners", hookType: "bold_claim", format: "broll_text", hook: "This is the laziest dinner I know.", body: "Gnocchi straight from the packet onto a tray with sausage and tomatoes." },
    { topic: "One-pan dinners", hookType: "question", format: "broll_text", hook: "Have you tried baking your orzo?", body: "Everything goes in raw. Thirty minutes later it's a full dinner." },
    { topic: "Meal prep", hookType: "number", format: "list", hook: "5 things I prep on Sunday that save my week", body: "Washed greens, cooked grains, a marinade, boiled eggs and one big sauce." },
    { topic: "Meal prep", hookType: "how_to", format: "talking_head", hook: "How to meal prep without eating the same thing", body: "Keep the base plain and change the sauce every night." },
    { topic: "High protein", hookType: "contrarian", format: "talking_head", hook: "Stop buying protein bars.", body: "Greek yoghurt and a spoon of peanut butter does the same job for a third of the price." },
    { topic: "High protein", hookType: "story", format: "story", hook: "I ate 120 grams of protein a day for a month.", body: "The trick was breakfast. Once that was thirty grams, the rest was easy." },
    { topic: "Budget", hookType: "question", format: "talking_head", hook: "Why is your food shop so expensive?", body: "You're shopping for recipes. Shop for a week of parts instead." },
    { topic: "Budget", hookType: "bold_claim", format: "broll_text", hook: "The freezer aisle is the best value in the shop.", body: "Frozen spinach, peas, prawns and berries. Cheaper, and nothing goes off." },
    { topic: "Technique", hookType: "number", format: "list", hook: "3 knife skills that make cooking twice as fast", body: "The claw grip, the rocking chop, and cutting onions the flat way." },
    { topic: "Technique", hookType: "how_to", format: "broll_text", hook: "How to get a proper sear at home", body: "Dry the meat, heat the pan until it smokes, and don't crowd it." },
    { topic: "Fast meals", hookType: "story", format: "story", hook: "I stopped ordering takeaway for 30 days.", body: "I saved two hundred dollars and found five dinners I actually prefer." },
    { topic: "Fast meals", hookType: "contrarian", format: "talking_head", hook: "Air fryers are overrated.", body: "A hot oven and a wire rack do the same thing for four people at once." },
  ],
};

export const PERSONAS: Persona[] = [builder, fitness, money, cooking];

export function personaByKey(key: string | null | undefined): Persona {
  return PERSONAS.find((persona) => persona.key === key) ?? builder;
}

/** Guesses how a caption opens, for reels that arrive without that label. */
export function classifyHook(text: string): HookType {
  const first = text.trim().split(/(?<=[.?!])\s/)[0]?.toLowerCase() ?? "";
  if (first.includes("?")) return "question";
  if (/^(how to|how i)\b/.test(first)) return "how_to";
  if (/^(stop|don't|you don't|never|nobody|quit)\b/.test(first) || /\b(overrated|a trap|waste of)\b/.test(first)) {
    return "contrarian";
  }
  if (/^\d+\b/.test(first) || /^(three|four|five|six|seven)\b/.test(first)) return "number";
  if (/^i\b/.test(first) || /\bi (was|did|tried|spent|built|saved|paid|cut|almost)\b/.test(first)) return "story";
  return "bold_claim";
}
