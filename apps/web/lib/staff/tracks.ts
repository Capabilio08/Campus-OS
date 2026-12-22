// The branch learning tracks: what a teacher in each branch should be learning beyond the syllabus they teach.
// Curated here on purpose, so a subject expert can read and change them in one place. Content for each module is generated once and shared.
// Pure and client-safe: no server imports.

export interface TrackModule { key: string; title: string; skills: string[] }
export interface Track { key: string; title: string; why: string; modules: TrackModule[] }

const track = (key: string, title: string, why: string, modules: [string, string[]][]): Track => ({ key, title, why, modules: modules.map(([t, skills], i) => ({ key: `${key}-${i + 1}`, title: t, skills })) });

const AI: Track[] = [
  track("ai-llm", "LLM applications and retrieval (RAG)", "Most new AI products are built on language models over private data; students are asked about it in interviews.", [["How large language models are used", ["Prompting", "Context windows"]], ["Retrieval-augmented generation", ["Embeddings", "Vector search", "Chunking"]], ["Evaluating and securing an LLM app", ["LLM evaluation", "Prompt-injection defence"]]]),
  track("ai-agents", "AI agents and tool use", "Systems that plan and call tools are moving from demos into work.", [["Agent loops and tool calling", ["Tool design", "Agent loops"]], ["Memory, planning and multiple agents", ["Agent memory", "Orchestration"]], ["Reliability, cost and guardrails", ["Agent evaluation", "Guardrails"]]]),
  track("ai-mlops", "MLOps: models in production", "Companies hire people who can keep a model working, not only train it.", [["Data and experiment versioning", ["Experiment tracking", "Data versioning"]], ["Serving and deployment", ["Model serving", "Containers"]], ["Monitoring and drift", ["Drift detection", "Rollback"]]]),
];
const CSE: Track[] = [
  track("cs-cloud", "Cloud-native systems", "Software is built to run in the cloud; the syllabus usually stops before this.", [["Containers and orchestration", ["Containers", "Kubernetes basics"]], ["Services, APIs and data", ["API design", "Managed databases"]], ["Observability and cost", ["Logging and metrics", "Cost control"]]]),
  track("cs-devops", "DevOps and delivery", "Teams expect graduates to ship safely and often.", [["Version control workflows", ["Branching", "Code review"]], ["Continuous integration and delivery", ["CI pipelines", "Automated testing"]], ["Infrastructure as code", ["Infrastructure as code", "Secrets handling"]]]),
  track("cs-security", "Application security", "Every project a student ships can be attacked; teach them to build it safely.", [["Common web risks", ["OWASP risks", "Threat modelling"]], ["Authentication and access control", ["Sessions and tokens", "Authorisation"]], ["Secure delivery", ["Dependency scanning", "Incident response"]]]),
];
const ECE: Track[] = [
  track("ec-edge", "Embedded and edge AI", "Intelligence is moving onto the device.", [["Microcontrollers for sensing", ["Sensor interfacing", "RTOS basics"]], ["Running models on a device", ["Model quantisation", "TinyML"]], ["Power and reliability", ["Power budgeting", "OTA updates"]]]),
  track("ec-vlsi", "Modern VLSI design flow", "Chip design is a growing hiring area in India.", [["From specification to RTL", ["RTL design", "Verilog practice"]], ["Verification", ["Testbenches", "Coverage"]], ["Synthesis and timing", ["Synthesis", "Static timing"]]]),
  track("ec-iot", "Connected systems and 5G", "Devices, networks and the cloud are one system now.", [["IoT protocols", ["MQTT", "BLE and LoRa"]], ["What 5G changes", ["5G architecture", "Network slicing"]], ["Securing devices", ["Device identity", "Secure boot"]]]),
];
const EEE: Track[] = [
  track("ee-ev", "Electric vehicle powertrains", "EV jobs need electrical engineers who understand the whole drive.", [["Motors and inverters for EVs", ["Traction motors", "Inverter control"]], ["Batteries and management systems", ["Cell behaviour", "BMS"]], ["Charging and standards", ["Charging systems", "Safety"]]]),
  track("ee-grid", "Smart grids and renewables", "The grid is being rebuilt around solar, wind and storage.", [["Integrating renewables", ["Grid codes", "Forecasting"]], ["Storage and demand response", ["Energy storage", "Demand response"]], ["Protection and automation", ["SCADA", "Digital protection"]]]),
  track("ee-power", "Digital control of power electronics", "Converters are now controlled in software.", [["Converter modelling", ["Averaged models", "Simulation"]], ["Control on a microcontroller", ["Digital control", "PWM"]], ["Wide-bandgap devices", ["SiC and GaN", "Thermal design"]]]),
];
const MECH: Track[] = [
  track("me-am", "Additive manufacturing", "3D printing is in production, not only prototyping.", [["Processes and materials", ["AM processes", "Material choice"]], ["Design for additive", ["Topology optimisation", "Support design"]], ["Quality and cost", ["Inspection", "Build costing"]]]),
  track("me-twin", "Digital twins and simulation", "Design is tested on a computer model fed by real data.", [["Simulation that can be trusted", ["Meshing", "Validation"]], ["Sensing a physical asset", ["Condition monitoring", "Data acquisition"]], ["Building a simple twin", ["Digital twin", "Predictive maintenance"]]]),
  track("me-robot", "Robotics and automation", "Factories need engineers who can integrate robots.", [["Kinematics in practice", ["Kinematics", "Trajectory planning"]], ["Sensors and control", ["Machine vision basics", "PID tuning"]], ["Industrial integration and safety", ["PLC integration", "Robot safety"]]]),
];
const CIVIL: Track[] = [
  track("ce-bim", "Building information modelling (BIM)", "Large projects are now designed and coordinated in BIM.", [["Modelling a building", ["BIM modelling", "Levels of detail"]], ["Coordination and clashes", ["Clash detection", "Collaboration"]], ["Quantities and schedule", ["4D and 5D", "Quantity take-off"]]]),
  track("ce-sustain", "Sustainable materials and construction", "Clients and codes increasingly ask for lower carbon.", [["Low-carbon cement and concrete", ["Supplementary materials", "Mix design"]], ["Life-cycle thinking", ["Embodied carbon", "Life-cycle assessment"]], ["Green building practice", ["Green ratings", "Waste reduction"]]]),
  track("ce-geo", "GIS, remote sensing and monitoring", "Planning and maintenance run on spatial data and sensors.", [["Working with spatial data", ["GIS", "Coordinate systems"]], ["Drones and satellites", ["Remote sensing", "Photogrammetry"]], ["Structural health monitoring", ["Sensors", "Condition assessment"]]]),
];
export const TEACHING: Track = track("teach", "Teaching craft", "How you teach decides whether any of this reaches students.", [["Outcome-based assessment that tests understanding", ["Outcome mapping", "Question design"]], ["Project-based and active learning", ["Project design", "Active learning"]], ["Using AI in class responsibly", ["AI-assisted teaching", "Academic integrity"]]]);

const BY_BRANCH: [RegExp, Track[]][] = [
  [/artificial intelligence|machine learning|data science|ai\s*(&|\/|and)\s*(ml|ds)/i, [...AI, CSE[0]]],
  [/electronics and communication|\bece\b/i, ECE],
  [/electrical|\beee\b/i, EEE],
  [/mechanical|automobile|mechatronics|production/i, MECH],
  [/civil|structural|construction/i, CIVIL],
  [/computer|information technology|\bcse\b|\bit\b|software|cyber|cloud/i, [...CSE, AI[0]]],
];

/** Pure. The tracks for a branch: its own, then teaching craft, which everyone gets. A branch we have no tracks for gets teaching craft only. */
export function tracksFor(branch: string | null | undefined): Track[] {
  const own = BY_BRANCH.find(([re]) => re.test(branch ?? ""))?.[1] ?? [];
  return [...own, TEACHING];
}

export const ALL_TRACKS: Track[] = [...AI, ...CSE, ...ECE, ...EEE, ...MECH, ...CIVIL, TEACHING];

/** Pure. A module and its track, only if this branch may take it. */
export function findModule(branch: string | null | undefined, moduleKey: string): { track: Track; module: TrackModule; index: number } | null {
  for (const t of tracksFor(branch)) {
    const index = t.modules.findIndex((m) => m.key === moduleKey);
    if (index >= 0) return { track: t, module: t.modules[index], index };
  }
  return null;
}

/** Pure. The track to suggest first: one already started and unfinished, else the first not finished. */
export function suggestTrack(tracks: Track[], passed: ReadonlySet<string>): Track | null {
  const open = tracks.filter((t) => t.modules.some((m) => !passed.has(m.key)));
  return open.find((t) => t.modules.some((m) => passed.has(m.key))) ?? open[0] ?? null;
}

/** Pure. Skills of the branch's tracks, split into those a passed module gave and those still to gain. */
export function skillsOf(tracks: Track[], passed: ReadonlySet<string>): { gained: string[]; toGain: string[] } {
  const gained = new Set<string>();
  const all = new Set<string>();
  for (const t of tracks) for (const m of t.modules) for (const s of m.skills) { all.add(s); if (passed.has(m.key)) gained.add(s); }
  return { gained: [...gained], toGain: [...all].filter((s) => !gained.has(s)) };
}
