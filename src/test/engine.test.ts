import { describe, expect, it } from "vitest";
import { nextBall, nextOverSlot, openOverSlots, runBand, winnerSlot, type BallEvent, type SimConfig, type SimState } from "@/lib/cricket/engine";

const cfg: SimConfig = {
  oversPerInnings: 5,
  teamA: { name: "Mumbai Mavericks", short: "MUM" },
  teamB: { name: "Chennai Chargers", short: "CHE" },
};

function simulate(count: number): BallEvent[] {
  const out: BallEvent[] = [];
  let state: SimState | null = null;
  for (let seq = 1; seq <= count; seq++) {
    const ball = nextBall(state, seq, cfg);
    out.push(ball);
    state = ball.state;
  }
  return out;
}

describe("ball simulator", () => {
  const balls = simulate(3000);

  it("gives every ball a monotonic ball_seq", () => {
    balls.forEach((b, i) => expect(b.ballSeq).toBe(i + 1));
  });

  it("is deterministic: the same seq and state always give the same ball", () => {
    expect(simulate(400)).toEqual(balls.slice(0, 400));
  });

  it("produces every outcome type", () => {
    const kinds = new Set(balls.map((b) => b.kind));
    expect([...kinds].sort()).toEqual(["dot", "four", "no_ball", "run", "six", "wicket", "wide"]);
    const runs = new Set(balls.filter((b) => b.kind === "run").map((b) => b.runsBat));
    expect([...runs].sort()).toEqual([1, 2, 3]);
  });

  it("does not count wides and no-balls as legal deliveries", () => {
    for (const b of balls) {
      if (b.kind === "wide" || b.kind === "no_ball") {
        expect(b.isLegal).toBe(false);
        expect(b.extras).toBe(1);
        expect(b.overComplete).toBe(false);
      }
    }
  });

  it("ends an over after exactly six legal balls", () => {
    const perOver = new Map<string, number>();
    for (const b of balls) {
      const key = `${b.matchNo}-${b.innings}-${b.overNo}`;
      if (b.isLegal) perOver.set(key, (perOver.get(key) ?? 0) + 1);
      if (b.overComplete) expect(perOver.get(key)).toBe(6);
    }
    for (const n of perOver.values()) expect(n).toBeLessThanOrEqual(6);
  });

  it("keeps the running score equal to the sum of runs in the innings", () => {
    const totals = new Map<string, number>();
    for (const b of balls) {
      const key = `${b.matchNo}-${b.innings}`;
      const total = (totals.get(key) ?? 0) + b.runsTotal;
      totals.set(key, total);
      expect(b.scoreRuns).toBe(total);
    }
  });

  it("ends an innings on overs, all out or a successful chase, then resets", () => {
    let sawInningsBreak = false;
    let sawNewMatch = false;
    for (let i = 0; i < balls.length - 1; i++) {
      const b = balls[i]!;
      const next = balls[i + 1]!;
      if (b.inningsComplete) {
        const chased = b.innings === 2 && b.target !== null && b.scoreRuns >= b.target;
        expect(chased || b.scoreWickets === 10 || b.state.legalBalls === 30).toBe(true);
        expect(next.scoreRuns).toBe(next.runsTotal);
        if (b.matchComplete) {
          sawNewMatch = true;
          expect(next.matchNo).toBe(b.matchNo + 1);
          expect(next.innings).toBe(1);
        } else {
          sawInningsBreak = true;
          expect(next.innings).toBe(2);
          expect(next.target).toBe(b.scoreRuns + 1);
          expect(next.battingTeam).not.toBe(b.battingTeam);
        }
      } else {
        expect(next.matchNo).toBe(b.matchNo);
        expect(next.innings).toBe(b.innings);
      }
    }
    expect(sawInningsBreak).toBe(true);
    expect(sawNewMatch).toBe(true);
  });

  it("names the winner correctly", () => {
    for (const b of balls.filter((x) => x.matchComplete)) {
      if (b.target !== null && b.scoreRuns >= b.target) expect(b.winner).toBe(b.battingTeam);
      else if (b.target !== null && b.scoreRuns === b.target - 1) expect(b.winner).toBeNull();
      else expect(b.winner).toBe(b.battingTeam === "A" ? "B" : "A");
      expect(b.resultText).toBeTruthy();
    }
  });
});

describe("prediction slots", () => {
  const balls = simulate(600);

  it("only ever accepts an over that has no balls yet", () => {
    for (let i = 0; i < balls.length - 1; i++) {
      for (const slot of openOverSlots(balls[i]!.state, 5)) {
        const started = balls
          .slice(0, i + 1)
          .some((b) => b.matchNo === slot.matchNo && b.innings === slot.innings && b.overNo === slot.overNo);
        expect(started).toBe(false);
      }
    }
  });

  it("shows an over that is at least one full over away, so a pick has time to land", () => {
    for (let i = 0; i < balls.length - 1; i++) {
      const slot = nextOverSlot(balls[i]!.state, 5);
      const next = balls[i + 1]!;
      expect(next.matchNo === slot.matchNo && next.innings === slot.innings && next.overNo === slot.overNo).toBe(false);
    }
  });

  it("opens the first over before any ball is bowled", () => {
    expect(nextOverSlot(null, 5)).toEqual({ matchNo: 1, innings: 1, overNo: 0 });
    expect(winnerSlot(null)).toBe(1);
  });

  it("closes match-winner picks once the first innings ends", () => {
    for (const b of balls) {
      const slot = winnerSlot(b.state);
      if (b.matchComplete) expect(slot).toBe(b.matchNo + 1);
      else if (b.innings === 1 && !b.inningsComplete) expect(slot).toBe(b.matchNo);
      else expect(slot).toBeNull();
    }
  });

  it("bands over runs as 0-5, 6-9 and 10+", () => {
    expect(runBand(0)).toBe("low");
    expect(runBand(5)).toBe("low");
    expect(runBand(6)).toBe("mid");
    expect(runBand(9)).toBe("mid");
    expect(runBand(10)).toBe("high");
  });
});
