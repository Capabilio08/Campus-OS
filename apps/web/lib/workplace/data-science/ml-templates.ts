import { buildPredict, buildPrep, MlRejected, type MlTemplate, type Texts } from "../ml/tickets";
import { hashSeed, makeRng } from "../rng";
import { DatasetSpecSchema } from "../ml/spec";
import { abSignificance, multipleComparisons, sampleSize, simpsons } from "./experiment";
import { encodeAndTransform, trainOnlyScaling } from "./features";
import { costAndCalibration, overfitGap, thresholdMetrics } from "./evaluation";
import { persist } from "./numbers";
import { buildDeliveryTime, buildForecast, buildSegments } from "./predict-more";

/**
 * The Data Scientist's notebook tickets, served by ml_workspace (lib/arena-workstations/tools/ml.ts) for the four areas below. They are fixed templates
 * on fresh random data; the AI scenario generator in lib/workplace/ml/ai.ts knows only the AI/ML Engineer's areas, so ml.ts must skip it for these.
 */
export const DATA_SCIENCE_ML_AREAS: readonly string[] = ["experiment-design", "feature-engineering", "model-building", "model-evaluation"];
export const isDataScienceMlArea = (areaKey: string | undefined): boolean => !!areaKey && DATA_SCIENCE_ML_AREAS.includes(areaKey);

/** An online-learning platform: will a learner finish the course? Balanced outcome, scored on accuracy. */
const COURSE_SPEC = DatasetSpecSchema.parse({
  entity: "learner",
  id_column: "learner_id",
  target: { name: "completed", positive_meaning: "the learner completed the course", prevalence: 0.42 },
  features: [
    { name: "weekly_hours", kind: "float", min: 0, max: 15, effect: 2.4 },
    { name: "videos_watched_pct", kind: "int", min: 0, max: 100, effect: 1.8, missing: 0.05 },
    { name: "quizzes_attempted", kind: "int", min: 0, max: 12, effect: 1.3 },
    { name: "days_since_signup", kind: "int", min: 1, max: 120, effect: -0.4 },
    { name: "device", kind: "category", categories: [{ value: "laptop", weight: 45, effect: 0.5 }, { value: "mobile", weight: 45, effect: -0.4 }, { value: "tablet", weight: 10, effect: 0 }] },
    { name: "city_tier", kind: "category", categories: [{ value: "tier1", weight: 40, effect: 0.1 }, { value: "tier2", weight: 35, effect: 0 }, { value: "tier3", weight: 25, effect: -0.1 }] },
  ],
});

/** A small-loans lender: will a borrower default? Rare outcome, scored on F1, with a column recorded only after default (the leak). */
const DEFAULT_SPEC = DatasetSpecSchema.parse({
  entity: "borrower",
  id_column: "loan_id",
  target: { name: "defaulted", positive_meaning: "the borrower defaulted", prevalence: 0.16 },
  features: [
    { name: "loan_amount", kind: "float", min: 20000, max: 500000, skew: "right", effect: 0.9 },
    { name: "monthly_income", kind: "float", min: 15000, max: 200000, skew: "right", effect: -2.0, missing: 0.06 },
    { name: "missed_emis_last_year", kind: "int", min: 0, max: 6, effect: 2.6 },
    { name: "credit_history_months", kind: "int", min: 0, max: 120, effect: -1.3 },
    { name: "employment", kind: "category", categories: [{ value: "salaried", weight: 55, effect: -0.4 }, { value: "self_employed", weight: 30, effect: 0.3 }, { value: "contract", weight: 15, effect: 0.7 }] },
    { name: "region", kind: "category", categories: ["north", "south", "east", "west"].map((value) => ({ value, weight: 25, effect: 0 })) },
  ],
  leak: { name: "recovery_agent_assigned", description: "a recovery agent assigned after the borrower had already defaulted" },
});

const GROWTH = { name: "Nikhil Bansal", title: "Growth Product Manager" };
const RISK = { name: "Farah Siddiqui", title: "Head of Credit Risk" };
const LEARNING = { name: "Kavya Reddy", title: "Learner Success Lead" };
const texts = (company: string, requester: Texts["requester"], title: string, scenario: string): Texts => ({ company, requester, title, scenario });
const SHOP = (title: string, scenario: string) => texts("Kesar Lane Mart", GROWTH, title, scenario);
const LENDER = (title: string, scenario: string) => texts("Tarangi Credit", RISK, title, scenario);
const COURSES = (title: string, scenario: string) => texts("Gurukosh Learning", LEARNING, title, scenario);

const T = {
  ab: SHOP("Did the new checkout button really lift conversion?", "Hi, we ran the new one-tap checkout (B) against the current page (A) for two weeks. The dashboard shows B ahead, but I have been burnt by noise before. Please test it properly and tell me if I can call it."),
  power: SHOP("How long must the free-delivery test run?", "Hello, before we switch on the free-delivery banner test I need to tell leadership how long it will take. We only care if it lifts conversion by at least the amount below; size the test so we would catch that 80% of the time."),
  many: SHOP("Five new banners: which ones really won?", "Hi, design tested five home-page banners against the current one at once. Several look like winners on the 5% rule, but with so many comparisons some will be flukes. Tell me how many really hold up."),
  simpson: SHOP("B lost overall but the team swears it is better", "Hello, the new product page (B) converts worse than the old one (A) overall, but the team says it is better on every device. Traffic was not split evenly between devices. Work out what is really going on before we bin it."),
  encode: LENDER("Prepare applicant features for the risk model", "Hi, the applicant table goes into the risk model next week. The model needs numbers only, income is heavily skewed, and the credit team wants a flag for high earners. Prepare the features and give me a few numbers to check your work."),
  scaling: LENDER("Scale features the way production will see them", "Hello, our last model looked great offline and drifted on day one because someone fitted the scaler on everything, new customers included. Here is the history the model trains on and a batch of new customers it will score. Set up the scaling and the plan encoding correctly."),
  course: COURSES("Predict which learners will finish the course", "Hi, our mentors can only call a few learners each week. Using last term's learners, build a model that predicts who will complete the course, and give me its call for each learner in the new batch."),
  leak: LENDER("Fix: the default model is perfect on history and poor on new loans", "Hi, an intern's default model scored almost perfectly on past loans but did badly on new applications. The code is below. Find out why, and give me predictions I can trust for the new loans."),
  threshold: LENDER("What does the fraud model catch at our cut-off?", "Hello, the fraud model gives each case a score and we flag anything at 0.5 or more. Before the review I need to know how many flags are right, how much fraud we miss, and how busy the team would be at a lower cut-off."),
  cost: LENDER("Pick the cut-off that costs us least", "Hi, a missed default costs us far more than an unnecessary check, but finance keeps arguing about the cut-off. Use the costs below to find the cheapest threshold, and tell me whether a score of 0.8 really means an 80% chance."),
  overfit: COURSES("Which tree depth should we ship?", "Hello, the team trained the same model at twelve depths. The deepest one looks best on the training data and they want to ship it. Tell me which depth to ship and how much the deep tree is over-fitting."),
};

/**
 * More businesses for the model-building area, so two students rarely get the same story. buildPredict rejects a scenario whose pattern a plain model
 * cannot learn, so each of these is proven playable by lib/arena-workstations/role-coverage.test.ts and ml-templates variety test.
 */
const num = (name: string, min: number, max: number, effect: number, kind: "int" | "float" = "int", missing = 0) => ({ name, kind, min, max, effect, missing });
const cat = (name: string, values: [string, number, number][]) => ({ name, kind: "category" as const, categories: values.map(([value, weight, effect]) => ({ value, weight, effect })) });
const spec = (entity: string, id_column: string, name: string, positive_meaning: string, prevalence: number, features: unknown[]) => DatasetSpecSchema.parse({ entity, id_column, target: { name, positive_meaning, prevalence }, features });

const MORE: { id: string; difficulty: "easy" | "medium"; spec: ReturnType<typeof spec>; texts: Texts }[] = [
  {
    id: "ds-clinic-no-show", difficulty: "easy",
    spec: spec("patient", "booking_id", "missed", "the patient did not turn up", 0.4, [num("days_booked_ahead", 0, 45, 2.4), num("past_missed_visits", 0, 5, 2.6), num("distance_km", 1, 40, 1.2, "float", 0.06), num("age", 18, 80, -0.8), cat("reminder", [["sms", 50, 0], ["call", 25, -0.8], ["none", 25, 0.9]]), cat("slot", [["morning", 50, -0.2], ["evening", 50, 0.2]])]),
    texts: texts("Sanjeevani Clinics", { name: "Dr. Anita Menon", title: "Operations Director" }, "Which patients will miss their appointment?", "Hi, empty slots cost us every day. Using past bookings, build a model that says who is likely not to turn up, and give me its call for each booking next week."),
  },
  {
    id: "ds-late-delivery", difficulty: "easy",
    spec: spec("order", "order_id", "late", "the order arrived late", 0.4, [num("distance_km", 1, 18, 2.5, "float"), num("items", 1, 12, 0.9), num("prep_minutes", 5, 45, 2.0, "int", 0.05), num("riders_free", 0, 15, -1.9), cat("weather", [["clear", 65, -0.4], ["rain", 35, 1.1]]), cat("area", [["central", 40, 0.2], ["outer", 60, 0]])]),
    texts: texts("Tiffin Trail", { name: "Rohit Sharma", title: "City Operations Lead" }, "Which orders will arrive late?", "Hello, customers get angry when we promise 30 minutes and miss it. Using last month's orders, predict which new orders will be late so we can warn people early."),
  },
  {
    id: "ds-gym-renewal", difficulty: "easy",
    spec: spec("member", "member_id", "renewed", "the member renewed", 0.45, [num("visits_per_month", 0, 24, 2.7), num("months_as_member", 1, 48, 1.1), num("classes_joined", 0, 20, 1.4, "int", 0.05), num("complaints", 0, 4, -1.6), cat("plan", [["monthly", 55, -0.6], ["yearly", 45, 0.7]]), cat("trainer", [["yes", 30, 0.6], ["no", 70, -0.1]])]),
    texts: texts("PulseFit Studios", { name: "Sneha Iyer", title: "Member Experience Manager" }, "Which members will renew?", "Hi, we can only phone some members before their plan ends. Build a model from last year's members and tell me who is likely to renew."),
  },
  {
    id: "ds-product-returns", difficulty: "medium",
    spec: spec("order", "order_id", "returned", "the item was sent back", 0.22, [num("price", 200, 8000, 1.0, "float"), num("past_return_rate_pct", 0, 80, 2.9), num("delivery_days", 1, 12, 1.4), num("reviews_read", 0, 30, -1.2, "int", 0.08), cat("category", [["clothing", 45, 1.1], ["electronics", 25, -0.3], ["home", 30, -0.5]]), cat("payment", [["cash_on_delivery", 40, 0.6], ["prepaid", 60, -0.2]])]),
    texts: texts("Rangoli Fashions", { name: "Imran Qureshi", title: "Head of Supply" }, "Which orders will be returned?", "Hello, returns are eating our margin. They are not that common, so a model that says 'nothing returns' is useless to me. Find the risky orders."),
  },
  {
    id: "ds-machine-failure", difficulty: "medium",
    spec: spec("machine", "reading_id", "failed", "the machine failed within a week", 0.18, [num("temperature_c", 40, 110, 2.6, "float", 0.05), num("vibration_mm_s", 1, 12, 2.8, "float"), num("days_since_service", 0, 180, 1.8), num("load_pct", 20, 100, 1.0), cat("line", [["a", 34, 0], ["b", 33, 0.3], ["c", 33, -0.2]]), cat("shift", [["day", 50, -0.1], ["night", 50, 0.2]])]),
    texts: texts("Vindhya Components", { name: "Meera Joshi", title: "Plant Maintenance Head" }, "Which machines will fail this week?", "Hi, a surprise breakdown stops the whole line. Failures are rare in our sensor history, but I need them caught. Predict which of these readings are trouble."),
  },
  {
    id: "ds-scholarship-dropout", difficulty: "medium",
    spec: spec("student", "student_id", "dropped_out", "the student left the programme", 0.18, [num("attendance_pct", 30, 100, -2.9, "int", 0.05), num("backlogs", 0, 6, 2.5), num("travel_minutes", 5, 150, 1.1), num("fee_delay_days", 0, 90, 1.7), cat("residence", [["hostel", 40, -0.3], ["home", 60, 0.2]]), cat("mentor", [["assigned", 55, -0.5], ["none", 45, 0.5]])]),
    texts: texts("Vidya Setu Foundation", { name: "Prakash Rao", title: "Scholarship Programme Lead" }, "Which scholars are at risk of dropping out?", "Hello, we want to reach students before they leave, not after. Few leave, so finding them matters more than being right about everyone else."),
  },
];

// The same company as the statistics and storytelling tickets (lib/workplace/worlds/brightcart.ts), so a Proof Session reads as one project.
const BC = "BrightCart";
const at = (requester: Texts["requester"], title: string, scenario: string) => texts(BC, requester, title, scenario);
const PM = { name: "Nikhil Bansal", title: "Product Manager" };
const CRM = { name: "Sneha Iyer", title: "Customer Retention Lead" };
const REPEAT_SPEC = spec("customer", "customer_id", "reordered", "the customer ordered again within a month", 0.42, [num("orders_last_90_days", 0, 15, 2.7), num("avg_order_value", 150, 4000, 0.7, "float"), num("days_since_last_order", 1, 90, -2.2), num("late_deliveries", 0, 5, -1.5, "int", 0.04), cat("signup_channel", [["app", 55, 0.4], ["web", 45, -0.3]]), cat("city_tier", [["tier1", 40, 0.1], ["tier2", 35, 0], ["tier3", 25, -0.1]])]);
const B = {
  ab: at(PM, "BrightCart: did the new checkout button lift conversion?", "Hi, BrightCart ran a one-tap checkout (B) against the current page (A) for two weeks. B looks ahead on the dashboard. Test it properly before we roll it out to the whole store."),
  power: at(PM, "BrightCart: how long must the free-delivery test run?", "Hello, leadership wants a date for the free-delivery banner result on BrightCart. We only care about a lift of at least the amount below; size the test to catch it 80% of the time."),
  scaling: at(CRM, "BrightCart: prepare membership features the way production sees them", "Hi, our last retention model looked fine offline and drifted at once because the scaler saw new customers. Here is the history to learn from and a new batch to score. Set the preparation up correctly."),
  repeat: at(CRM, "BrightCart: who will order again this month?", "Hello, we can send a coupon to only some customers. Using past customers, predict who will order again, and give me the call for each customer in the new list."),
  threshold: at(CRM, "BrightCart: what does the order-risk model catch at our cut-off?", "Hi, the order-risk model scores every order and we review anything at 0.5 or more. Tell me how many reviews are right, what we miss and how busy the team would be at a lower cut-off."),
  overfit: at(CRM, "BrightCart: which tree depth should we ship?", "Hello, the same model was trained at twelve depths for BrightCart. The deepest looks best on training data. Tell me which depth to ship and how much the deep one is over-fitting."),
};
/**
 * One BrightCart customer table per student. Rows are generated one after another from a seed, so the preparation stage (first 240 customers) and the model
 * stage (all of them) read the same customers. The seed is the first one for this student on which a winnable model task exists, so both stages agree.
 */
export function customerSeed(worldSeed: number): number {
  for (let i = 0; i < 8; i++) {
    const seed = hashSeed(worldSeed, "bc-customers", i);
    try {
      buildPredict(REPEAT_SPEC, makeRng(seed), "easy", B.repeat);
      return seed;
    } catch (e) {
      if (!(e instanceof MlRejected)) throw e;
    }
  }
  throw new MlRejected("no usable customer table for this student");
}
const PREP = at(CRM, "BrightCart: audit the customer export before modelling", "Hi, this is the raw customer export from the CRM, with the data dictionary the platform team keeps for it. We build the repeat-order model on these same customers next week, and last time bad data cost us a month. Please check it against the dictionary, prepare it to the team standard and tell me what is wrong with it.");
const prepare: MlTemplate = { id: "ds-bc-prep", title: PREP.title, areas: ["feature-engineering"], company: BC, shared: true, difficulty: "easy", minLevel: "fresher", build: (rng, worldSeed) => buildPrep(REPEAT_SPEC, worldSeed === undefined ? rng : makeRng(customerSeed(worldSeed)), PREP) };
const connectedModel: MlTemplate = { id: "ds-bc-repeat-connected", title: B.repeat.title, areas: ["model-building"], company: BC, shared: true, difficulty: "easy", minLevel: "fresher", build: (rng, worldSeed) => buildPredict(REPEAT_SPEC, worldSeed === undefined ? rng : makeRng(customerSeed(worldSeed)), "easy", B.repeat) };
const bc = (id: string, texts_: Texts, area: string, difficulty: "easy" | "medium", build: MlTemplate["build"]): MlTemplate => ({ id, title: texts_.title, areas: [area], company: BC, difficulty, minLevel: "fresher", build });

// More businesses for the areas whose files are company neutral (variant/converted, plan/spend/renewed, score/actual, depth/accuracy): the same builder and
// grader, a different story, so two students rarely read the same request.
const lead = (company: string, name: string, role: string) => (title: string, scenario: string) => texts(company, { name, title: role }, title, scenario);
const clinic = lead("Sanjeevani Clinics", "Dr. Anita Menon", "Operations Director");
const food = lead("Tiffin Trail", "Rohit Sharma", "City Operations Lead");
const gym = lead("PulseFit Studios", "Sneha Iyer", "Member Experience Manager");
const learn = lead("Gurukosh Learning", "Kavya Reddy", "Learner Success Lead");
const bank = lead("Tarangi Credit", "Farah Siddiqui", "Head of Credit Risk");
type Story = { id: string; area: string; difficulty: "easy" | "medium"; texts: Texts; make: (t: Texts) => MlTemplate["build"] };
const ab = (t: Texts) => persist((rng) => abSignificance(rng, t));
const size = (t: Texts) => persist((rng) => sampleSize(rng, t));
const scale = (t: Texts) => persist((rng) => trainOnlyScaling(rng, t));
const cut = (t: Texts) => persist((rng) => thresholdMetrics(rng, t));
const depth = (t: Texts) => persist((rng) => overfitGap(rng, t));
const STORIES: Story[] = [
  { id: "ds-clinic-reminder-test", area: "experiment-design", difficulty: "easy", make: ab, texts: clinic("Did the new reminder message bring more patients in?", "Hi, half our patients got the new reminder (B) and half the old one (A). B looks better. Before we change it for everyone, test whether the difference is real.") },
  { id: "ds-food-offer-test", area: "experiment-design", difficulty: "easy", make: ab, texts: food("Does the new offer banner sell more orders?", "Hello, we showed the new banner (B) to half our visitors and the old one (A) to the rest. Tell me whether B really converts better or if we got lucky.") },
  { id: "ds-gym-trial-size", area: "experiment-design", difficulty: "medium", make: size, texts: gym("How long should the free-trial test run?", "Hi, we want to try a longer free trial. Before we start, tell me how many visitors and how many days we need to catch the lift below.") },
  { id: "ds-learn-signup-size", area: "experiment-design", difficulty: "medium", make: size, texts: learn("How big must the sign-up page test be?", "Hello, the team wants to test a shorter sign-up page. Size it so we would notice the change that matters, and say how long it takes.") },
  { id: "ds-gym-scaling", area: "feature-engineering", difficulty: "medium", make: scale, texts: gym("Prepare renewal features without peeking at new members", "Hi, our renewal model failed on new members because the scaling learnt from them too. Here is past data and a new batch. Prepare both the right way.") },
  { id: "ds-learn-scaling", area: "feature-engineering", difficulty: "medium", make: scale, texts: learn("Prepare subscription features the way production will see them", "Hello, the new term's learners will be scored by a model trained on last term. Set up the scaling and plan encoding from last term only.") },
  { id: "ds-clinic-threshold", area: "model-evaluation", difficulty: "easy", make: cut, texts: clinic("What does the no-show model catch at our cut-off?", "Hi, we call every patient scored 0.5 or higher. How many of those calls are right, how many no-shows do we miss, and what changes at a lower cut-off?") },
  { id: "ds-bank-threshold", area: "model-evaluation", difficulty: "easy", make: cut, texts: bank("How good are our default flags?", "Hello, we review every loan scored 0.5 or above. Before the audit I need the share of flags that are right, what slips through and the workload at a lower cut-off.") },
  { id: "ds-food-depth", area: "model-evaluation", difficulty: "easy", make: depth, texts: food("Which late-delivery model should we ship?", "Hi, we trained the same tree at twelve depths. The deepest looks great in training. Pick the depth to ship and show how far the deep one over-fits.") },
];

const OPS = { name: "Ravi Menon", title: "Head of Delivery Operations" };
const FORECAST = at(OPS, "BrightCart: how many orders should we staff for next fortnight?", "Hi, I roster delivery riders two weeks ahead, and last month we were short at the weekend and idle midweek. You have the last 16 weeks of daily orders. Forecast the next fortnight day by day; the promotion calendar for it is already fixed.");
const SEGMENTS = at(CRM, "BrightCart: who is worth a win-back offer?", "Hello, marketing has the budget for one win-back offer and I do not want to send it to everyone. Here is the customer file. Find the natural customer groups and tell me which one the offer is for, and how many customers are in it.");
const DELIVERY = lead("Tiffin Trail", "Rohit Sharma", "City Operations Lead")("Tiffin Trail: predict the delivery time we show customers", "Hi, the app promises a delivery time at checkout and we keep getting it wrong. Using last month's deliveries, predict how long each new order will take.");
const MORE_SKILLS: MlTemplate[] = [
  { id: "ds-bc-forecast", title: FORECAST.title, areas: ["model-building"], company: BC, difficulty: "medium", minLevel: "junior", build: persist((rng) => buildForecast(rng, FORECAST)) },
  { id: "ds-bc-segments", title: SEGMENTS.title, areas: ["model-building"], company: BC, difficulty: "medium", minLevel: "junior", build: persist((rng) => buildSegments(rng, SEGMENTS)) },
  { id: "ds-food-delivery-time", title: DELIVERY.title, areas: ["model-building"], difficulty: "easy", minLevel: "fresher", build: persist((rng) => buildDeliveryTime(rng, DELIVERY)) },
];

export const DATA_SCIENCE_ML_TEMPLATES: MlTemplate[] = [
  ...MORE_SKILLS,
  ...STORIES.map((s): MlTemplate => ({ id: s.id, title: s.texts.title, areas: [s.area], difficulty: s.difficulty, minLevel: "fresher", build: s.make(s.texts) })),
  bc("ds-bc-ab", B.ab, "experiment-design", "easy", persist((rng) => abSignificance(rng, B.ab))),
  bc("ds-bc-sample-size", B.power, "experiment-design", "medium", persist((rng) => sampleSize(rng, B.power))),
  bc("ds-bc-scaling", B.scaling, "feature-engineering", "medium", persist((rng) => trainOnlyScaling(rng, B.scaling))),
  prepare,
  connectedModel,
  bc("ds-bc-threshold", B.threshold, "model-evaluation", "easy", persist((rng) => thresholdMetrics(rng, B.threshold))),
  bc("ds-bc-overfit", B.overfit, "model-evaluation", "easy", persist((rng) => overfitGap(rng, B.overfit))),
  ...MORE.map((m): MlTemplate => ({ id: m.id, title: m.texts.title, areas: ["model-building"], difficulty: m.difficulty, minLevel: "fresher", build: persist((rng) => buildPredict(m.spec, rng, m.difficulty, m.texts)) })),
  { id: "ds-ab-significance", title: T.ab.title, areas: ["experiment-design"], difficulty: "easy", minLevel: "fresher", build: persist((rng) => abSignificance(rng, T.ab)) },
  { id: "ds-sample-size", title: T.power.title, areas: ["experiment-design"], difficulty: "medium", minLevel: "fresher", build: persist((rng) => sampleSize(rng, T.power)) },
  { id: "ds-simpsons-paradox", title: T.simpson.title, areas: ["experiment-design"], difficulty: "medium", minLevel: "fresher", build: persist((rng) => simpsons(rng, T.simpson)) },
  { id: "ds-multiple-comparisons", title: T.many.title, areas: ["experiment-design"], difficulty: "medium", minLevel: "junior", build: persist((rng) => multipleComparisons(rng, T.many)) },
  { id: "ds-encode-transform", title: T.encode.title, areas: ["feature-engineering"], difficulty: "easy", minLevel: "fresher", build: persist((rng) => encodeAndTransform(rng, T.encode)) },
  { id: "ds-train-only-scaling", title: T.scaling.title, areas: ["feature-engineering"], difficulty: "medium", minLevel: "fresher", build: persist((rng) => trainOnlyScaling(rng, T.scaling)) },
  { id: "ds-course-completion", title: T.course.title, areas: ["model-building"], difficulty: "easy", minLevel: "fresher", build: persist((rng) => buildPredict(COURSE_SPEC, rng, "easy", T.course)) },
  { id: "ds-default-leakage", title: T.leak.title, areas: ["model-building"], difficulty: "medium", minLevel: "junior", build: persist((rng) => buildPredict(DEFAULT_SPEC, rng, "medium", T.leak, { leak: true })) },
  { id: "ds-threshold-metrics", title: T.threshold.title, areas: ["model-evaluation"], difficulty: "easy", minLevel: "fresher", build: persist((rng) => thresholdMetrics(rng, T.threshold)) },
  { id: "ds-overfit-gap", title: T.overfit.title, areas: ["model-evaluation"], difficulty: "easy", minLevel: "fresher", build: persist((rng) => overfitGap(rng, T.overfit)) },
  { id: "ds-cost-calibration", title: T.cost.title, areas: ["model-evaluation"], difficulty: "medium", minLevel: "junior", build: persist((rng) => costAndCalibration(rng, T.cost)) },
];
