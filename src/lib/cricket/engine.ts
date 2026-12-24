// Pure, deterministic ball-by-ball simulator.
// ball N+1 is a function of (state after ball N, seq N+1): two servers generating the
// same seq always produce the same row, so concurrent ticks are safe without locks.

export type TeamKey = "A" | "B";

export type BallKind = "dot" | "run" | "four" | "six" | "wide" | "no_ball" | "wicket";

export interface SimConfig {
  oversPerInnings: number;
  teamA: { name: string; short: string };
  teamB: { name: string; short: string };
}

export interface BatterScore {
  r: number;
  b: number;
}

/** State AFTER a ball. Stored with every ball so the next ball needs nothing else. */
export interface SimState {
  matchNo: number;
  innings: 1 | 2;
  battingTeam: TeamKey;
  runs: number;
  wickets: number;
  legalBalls: number;
  striker: number;
  nonStriker: number;
  nextBatter: number;
  bowler: number;
  target: number | null;
  firstInningsRuns: number | null;
  thisOver: string[];
  bat: Record<string, BatterScore>;
  inningsComplete: boolean;
  matchComplete: boolean;
}

export interface BallEvent {
  ballSeq: number;
  matchNo: number;
  innings: 1 | 2;
  overNo: number;
  ballNo: number;
  kind: BallKind;
  runsBat: number;
  extras: number;
  runsTotal: number;
  isLegal: boolean;
  isWicket: boolean;
  wicketKind: string | null;
  batter: string;
  nonStriker: string;
  bowler: string;
  battingTeam: TeamKey;
  commentary: string;
  scoreRuns: number;
  scoreWickets: number;
  target: number | null;
  overComplete: boolean;
  inningsComplete: boolean;
  matchComplete: boolean;
  winner: TeamKey | null;
  resultText: string | null;
  state: SimState;
}

export const SQUADS: Record<TeamKey, string[]> = {
  A: [
    "R. Kulkarni",
    "I. Deshmukh",
    "S. Varma",
    "T. Naidu",
    "H. Pathan",
    "K. Fernandes",
    "A. Solanki",
    "J. Bhatia",
    "P. Rane",
    "M. Qureshi",
    "D. Thakur",
  ],
  B: [
    "V. Subramaniam",
    "N. Iyengar",
    "R. Pillai",
    "S. Chettiar",
    "A. Ranganathan",
    "M. Dorai",
    "K. Vasudevan",
    "B. Arumugam",
    "T. Natarajan",
    "G. Balaji",
    "L. Krishnan",
  ],
};

const BOWLER_SLOTS = [10, 9, 8, 7, 6] as const;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngForSeq(seq: number): () => number {
  return mulberry32(Math.imul(seq, 2654435761) ^ 0x9e3779b9);
}

function other(team: TeamKey): TeamKey {
  return team === "A" ? "B" : "A";
}

function playerName(team: TeamKey, idx: number): string {
  return SQUADS[team][idx] ?? `Player ${idx + 1}`;
}

function pick<T>(rng: () => number, items: readonly [T, ...T[]]): T {
  return items[Math.floor(rng() * items.length)] ?? items[0];
}

function freshInnings(matchNo: number, innings: 1 | 2, battingTeam: TeamKey, target: number | null): SimState {
  return {
    matchNo,
    innings,
    battingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    striker: 0,
    nonStriker: 1,
    nextBatter: 2,
    bowler: 0,
    target,
    firstInningsRuns: target === null ? null : target - 1,
    thisOver: [],
    bat: { "0": { r: 0, b: 0 }, "1": { r: 0, b: 0 } },
    inningsComplete: false,
    matchComplete: false,
  };
}

/** The state the next ball starts from: handles first ball, innings change and match reset. */
export function startingState(prev: SimState | null): SimState {
  if (!prev) return freshInnings(1, 1, "A", null);
  if (prev.matchComplete) {
    const matchNo = prev.matchNo + 1;
    return freshInnings(matchNo, 1, matchNo % 2 === 1 ? "A" : "B", null);
  }
  if (prev.inningsComplete) {
    return freshInnings(prev.matchNo, 2, other(prev.battingTeam), prev.runs + 1);
  }
  return prev;
}

type Outcome =
  | { kind: "dot" }
  | { kind: "run"; runs: 1 | 2 | 3 }
  | { kind: "four" }
  | { kind: "six" }
  | { kind: "wide" }
  | { kind: "no_ball"; runs: 0 | 1 | 4 | 6 }
  | { kind: "wicket"; how: string };

function rollOutcome(rng: () => number): Outcome {
  const r = rng();
  if (r < 0.27) return { kind: "dot" };
  if (r < 0.57) return { kind: "run", runs: 1 };
  if (r < 0.65) return { kind: "run", runs: 2 };
  if (r < 0.67) return { kind: "run", runs: 3 };
  if (r < 0.8) return { kind: "four" };
  if (r < 0.87) return { kind: "six" };
  if (r < 0.915) return { kind: "wide" };
  if (r < 0.94) {
    const n = rng();
    return { kind: "no_ball", runs: n < 0.5 ? 0 : n < 0.75 ? 1 : n < 0.9 ? 4 : 6 };
  }
  return { kind: "wicket", how: pick(rng, ["bowled", "caught", "lbw", "run out", "stumped"]) };
}

function commentaryFor(rng: () => number, o: Outcome, bowler: string, batter: string): string {
  const lead = `${bowler} to ${batter}`;
  switch (o.kind) {
    case "dot":
      return `${lead}, no run. ${pick(rng, [
        "Tight line outside off, left alone.",
        "Defended solidly back down the pitch.",
        "Beaten! That one zipped past the outside edge.",
        "Straight to the fielder at cover, no single on offer.",
      ])}`;
    case "run":
      return `${lead}, ${o.runs} run${o.runs > 1 ? "s" : ""}. ${
        o.runs === 1
          ? pick(rng, ["Nudged into the gap and they stroll through.", "Dropped with soft hands, quick single.", "Worked off the pads to square leg."])
          : o.runs === 2
            ? pick(rng, ["Pushed wide of long-on, great running.", "Clipped through midwicket, they come back for the second."])
            : "Timed into the deep and they run three hard ones!"
      }`;
    case "four":
      return `${lead}, FOUR! ${pick(rng, [
        "Cracked through the covers, no need to run.",
        "Short and pulled away to the fence.",
        "Threaded between point and gully, races away.",
        "Driven straight back past the bowler.",
      ])}`;
    case "six":
      return `${lead}, SIX! ${pick(rng, [
        "Launched over long-on, that's into the stands!",
        "Picked up off the pads and it sails over square leg.",
        "Dances down and lofts it straight, enormous hit.",
      ])}`;
    case "wide":
      return `${lead}, wide. ${pick(rng, ["Sprays it down the leg side.", "Too far outside off, umpire stretches the arms."])}`;
    case "no_ball":
      return `${lead}, no-ball${o.runs > 0 ? ` and ${o.runs} off the bat` : ""}. ${pick(rng, [
        "Overstepped, free hit coming up.",
        "Front foot is over the line.",
      ])}`;
    case "wicket":
      return `${lead}, OUT! ${
        o.how === "bowled"
          ? "Bowled him! Through the gate and the stumps are shattered."
          : o.how === "caught"
            ? "Caught! Skied it and the fielder holds on in the deep."
            : o.how === "lbw"
              ? "LBW! Trapped right in front, the finger goes up."
              : o.how === "run out"
                ? "Run out! Direct hit and he's well short of the crease."
                : "Stumped! Dragged out of the crease and the bails are off in a flash."
      }`;
  }
}

function token(o: Outcome): string {
  switch (o.kind) {
    case "dot":
      return "0";
    case "run":
      return String(o.runs);
    case "four":
      return "4";
    case "six":
      return "6";
    case "wide":
      return "wd";
    case "no_ball":
      return o.runs > 0 ? `nb+${o.runs}` : "nb";
    case "wicket":
      return "W";
  }
}

export function teamShort(cfg: SimConfig, team: TeamKey): string {
  return team === "A" ? cfg.teamA.short : cfg.teamB.short;
}

export function teamName(cfg: SimConfig, team: TeamKey): string {
  return team === "A" ? cfg.teamA.name : cfg.teamB.name;
}

/** Generates ball `seq` from the state after ball `seq - 1`. */
export function nextBall(prev: SimState | null, seq: number, cfg: SimConfig): BallEvent {
  const rng = rngForSeq(seq);
  const start = startingState(prev);
  const s: SimState = {
    ...start,
    thisOver: start.legalBalls % 6 === 0 && lastWasLegalOverEnd(start) ? [] : [...start.thisOver],
    bat: { ...start.bat },
  };

  const battingTeam = s.battingTeam;
  const bowlingTeam = other(battingTeam);
  const overNo = Math.floor(s.legalBalls / 6);
  const ballNo = (s.legalBalls % 6) + 1;
  const strikerIdx = s.striker;
  const batter = playerName(battingTeam, strikerIdx);
  const nonStriker = playerName(battingTeam, s.nonStriker);
  const bowler = playerName(bowlingTeam, BOWLER_SLOTS[s.bowler % BOWLER_SLOTS.length] ?? 10);

  const o = rollOutcome(rng);
  const commentary = commentaryFor(rng, o, bowler, batter);

  let runsBat = 0;
  let extras = 0;
  let isLegal = true;
  let isWicket = false;
  let wicketKind: string | null = null;

  const strikerKey = String(strikerIdx);
  const strikerScore: BatterScore = { ...(s.bat[strikerKey] ?? { r: 0, b: 0 }) };

  switch (o.kind) {
    case "dot":
      break;
    case "run":
      runsBat = o.runs;
      break;
    case "four":
      runsBat = 4;
      break;
    case "six":
      runsBat = 6;
      break;
    case "wide":
      extras = 1;
      isLegal = false;
      break;
    case "no_ball":
      extras = 1;
      runsBat = o.runs;
      isLegal = false;
      break;
    case "wicket":
      isWicket = true;
      wicketKind = o.how;
      break;
  }

  strikerScore.r += runsBat;
  if (o.kind !== "wide") strikerScore.b += 1;
  s.bat[strikerKey] = strikerScore;

  const runsTotal = runsBat + extras;
  s.runs += runsTotal;
  s.thisOver.push(token(o));

  if (isWicket) {
    s.wickets += 1;
    s.striker = s.nextBatter;
    s.bat[String(s.nextBatter)] = { r: 0, b: 0 };
    s.nextBatter += 1;
  } else if (runsBat % 2 === 1) {
    [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
  }

  let overComplete = false;
  if (isLegal) {
    s.legalBalls += 1;
    if (s.legalBalls % 6 === 0) {
      overComplete = true;
      [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
      s.bowler = (s.bowler + 1) % BOWLER_SLOTS.length;
    }
  }

  const chased = s.innings === 2 && s.target !== null && s.runs >= s.target;
  const allOut = s.wickets >= 10;
  const oversDone = s.legalBalls >= cfg.oversPerInnings * 6;
  s.inningsComplete = chased || allOut || oversDone;

  let winner: TeamKey | null = null;
  let resultText: string | null = null;
  if (s.inningsComplete && s.innings === 2 && s.target !== null) {
    s.matchComplete = true;
    if (chased) {
      winner = battingTeam;
      resultText = `${teamName(cfg, battingTeam)} won by ${10 - s.wickets} wicket${10 - s.wickets === 1 ? "" : "s"}`;
    } else if (s.runs === s.target - 1) {
      resultText = "Match tied";
    } else {
      winner = bowlingTeam;
      const margin = s.target - 1 - s.runs;
      resultText = `${teamName(cfg, bowlingTeam)} won by ${margin} run${margin === 1 ? "" : "s"}`;
    }
  }

  return {
    ballSeq: seq,
    matchNo: s.matchNo,
    innings: s.innings,
    overNo,
    ballNo,
    kind: o.kind,
    runsBat,
    extras,
    runsTotal,
    isLegal,
    isWicket,
    wicketKind,
    batter,
    nonStriker,
    bowler,
    battingTeam,
    commentary,
    scoreRuns: s.runs,
    scoreWickets: s.wickets,
    target: s.target,
    overComplete,
    inningsComplete: s.inningsComplete,
    matchComplete: s.matchComplete,
    winner,
    resultText,
    state: s,
  };
}

// An over has just ended when the last recorded token closed a 6-ball over: the
// "this over" strip restarts on the next delivery.
function lastWasLegalOverEnd(s: SimState): boolean {
  if (s.legalBalls === 0) return true;
  const legalInStrip = s.thisOver.filter((t) => t !== "wd" && !t.startsWith("nb")).length;
  return legalInStrip >= 6;
}

export interface OverSlot {
  matchNo: number;
  innings: 1 | 2;
  overNo: number;
}

function sameInningsOrNext(state: SimState, overNo: number, oversPerInnings: number): OverSlot {
  if (overNo < oversPerInnings) return { matchNo: state.matchNo, innings: state.innings, overNo };
  if (state.innings === 1) return { matchNo: state.matchNo, innings: 2, overNo: overNo - oversPerInnings };
  return { matchNo: state.matchNo + 1, innings: 1, overNo: overNo - oversPerInnings };
}

/**
 * Overs fans can still predict, the one to show first.
 * [0] is the over after the one in progress (or about to start), so a pick always has
 * time to land. Between overs, the over about to start is also still accepted ([1]):
 * no ball of it exists yet, and a fan whose screen is a ball behind is not refused.
 */
export function openOverSlots(state: SimState | null, oversPerInnings: number): [OverSlot, ...OverSlot[]] {
  if (!state) return [{ matchNo: 1, innings: 1, overNo: 0 }];
  if (state.matchComplete) {
    return [
      { matchNo: state.matchNo + 1, innings: 1, overNo: 1 },
      { matchNo: state.matchNo + 1, innings: 1, overNo: 0 },
    ];
  }
  if (state.inningsComplete) {
    return [
      { matchNo: state.matchNo, innings: 2, overNo: 1 },
      { matchNo: state.matchNo, innings: 2, overNo: 0 },
    ];
  }
  const inProgress = Math.floor(state.legalBalls / 6);
  const next = sameInningsOrNext(state, inProgress + 1, oversPerInnings);
  // Exactly between overs: the over numbered `inProgress` has no ball yet.
  const betweenOvers = state.legalBalls % 6 === 0 && state.legalBalls > 0 && state.thisOver.filter((t) => t !== "wd" && !t.startsWith("nb")).length >= 6;
  return betweenOvers ? [next, { matchNo: state.matchNo, innings: state.innings, overNo: inProgress }] : [next];
}

/** The over shown in the predictions panel. */
export function nextOverSlot(state: SimState | null, oversPerInnings: number): OverSlot {
  return openOverSlots(state, oversPerInnings)[0];
}

/** Match-winner picks are open until the first innings ends. Null means closed. */
export function winnerSlot(state: SimState | null): number | null {
  if (!state) return 1;
  if (state.matchComplete) return state.matchNo + 1;
  if (state.innings === 1 && !state.inningsComplete) return state.matchNo;
  return null;
}

export type RunBand = "low" | "mid" | "high";

export function runBand(runs: number): RunBand {
  if (runs <= 5) return "low";
  if (runs <= 9) return "mid";
  return "high";
}

export const POINTS = { over_runs: 10, match_winner: 25 } as const;

export function oversText(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}
