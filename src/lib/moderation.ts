// Basic toxicity filter for fan chat: a normalised word-list check.
// It runs on the server before a message is stored, and is deliberately simple
// (see ARCHITECTURE.md for the trade-off against a model-based classifier).

const BLOCKED = [
  "idiot",
  "stupid",
  "moron",
  "loser",
  "dumb",
  "trash",
  "garbage",
  "hate",
  "kill",
  "die",
  "fuck",
  "shit",
  "bitch",
  "bastard",
  "asshole",
  "dick",
  "slut",
  "whore",
  "retard",
  "cheater",
  "chutiya",
  "madarchod",
  "bhenchod",
  "gandu",
  "harami",
  "kamina",
  "saala",
];

// Words that contain a blocked term but are harmless.
const ALLOWED = ["diet", "died", "diesel", "skill", "skills", "skilled", "killer", "hated", "dickens", "shitake", "dumbbell"];

const LEET: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
  "!": "i",
};

function normalise(text: string): string[] {
  const mapped = text
    .toLowerCase()
    .split("")
    .map((ch) => LEET[ch] ?? ch)
    .join("");
  return mapped
    .replace(/[^a-z\s]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.replace(/(.)\1{2,}/g, "$1"));
}

export interface ModerationResult {
  ok: boolean;
  reason: string | null;
}

export const CHAT_MAX_LENGTH = 280;

export function moderateMessage(raw: string): ModerationResult {
  const text = raw.trim();
  if (text.length === 0) return { ok: false, reason: "Message is empty." };
  if (text.length > CHAT_MAX_LENGTH) {
    return { ok: false, reason: `Keep it under ${CHAT_MAX_LENGTH} characters.` };
  }
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (letters.length >= 12 && letters === letters.toUpperCase()) {
    return { ok: false, reason: "Easy on the caps lock." };
  }
  if (/(https?:\/\/|www\.)/i.test(text)) {
    return { ok: false, reason: "Links are not allowed in fan chat." };
  }
  const words = normalise(text);
  for (const word of words) {
    if (ALLOWED.includes(word)) continue;
    if (BLOCKED.some((bad) => word === bad || word === `${bad}s` || (bad.length >= 5 && word.includes(bad)))) {
      return { ok: false, reason: "That message breaks the fan chat rules. Keep it friendly." };
    }
  }
  // Catches spaced-out evasion such as "i d i o t".
  const squashed = words.filter((w) => w.length === 1).join("");
  if (squashed.length >= 4 && BLOCKED.some((bad) => squashed.includes(bad))) {
    return { ok: false, reason: "That message breaks the fan chat rules. Keep it friendly." };
  }
  return { ok: true, reason: null };
}
