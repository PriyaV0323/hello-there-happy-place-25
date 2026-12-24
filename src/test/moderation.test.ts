import { describe, expect, it } from "vitest";
import { moderateMessage } from "@/lib/moderation";

describe("fan chat moderation", () => {
  it("allows friendly cricket chat", () => {
    for (const msg of ["What a six!", "Come on Mumbai", "That bowler has real skill", "He died laughing at that drop"]) {
      expect(moderateMessage(msg).ok).toBe(true);
    }
  });

  it("blocks abusive words, including disguised ones", () => {
    for (const msg of ["you idiot", "1d10t umpire", "stuuuupid shot", "i d i o t", "what a L0SER"]) {
      expect(moderateMessage(msg).ok).toBe(false);
    }
  });

  it("blocks empty, overlong, shouting and link messages", () => {
    expect(moderateMessage("   ").ok).toBe(false);
    expect(moderateMessage("a".repeat(281)).ok).toBe(false);
    expect(moderateMessage("THIS IS ALL SHOUTING AT YOU").ok).toBe(false);
    expect(moderateMessage("free tickets at http://spam.example").ok).toBe(false);
  });
});
