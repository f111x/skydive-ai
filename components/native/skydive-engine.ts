// The Skydive guidance engine: pure functions that turn the visitor's
// instruction into the zero-shot label set, and the model's detections into
// the next-step line and the copyable click script. The model call itself
// lives in the client component (it needs the browser + a dynamic import of
// Transformers.js); everything here is deterministic and unit-testable.

export interface DetectionBox {
  x: number; // column from the left, in px of the original image
  y: number; // row from the top, in px
  w: number;
  h: number;
}

export interface Detection {
  label: string;
  score: number; // 0..1
  box: DetectionBox;
}

export interface MarkedResult {
  instruction: string;
  threshold: number;
  detections: Detection[];
  nextStep: string;
  script: string;
  hasMatch: boolean;
}

export const MAX_MARKERS = 6;

const LONG_INSTRUCTION_WORDS = 12;

/** The phrase the model really searches for. A whole novel pasted into the
 * instruction field is not a label; the tool searches the sentence's own first
 * line (or its first 12 words) and says so. */
export function instructionPhrase(text: string): string {
  const clean = text.trim().replace(/\s+/g, " ").replace(/^["']|["']$/g, "");
  if (!clean) return "";
  const firstLine = clean.split(/(?<=[.!?])\s+/)[0] ?? clean;
  const words = firstLine.split(" ");
  if (words.length > LONG_INSTRUCTION_WORDS) {
    return words.slice(0, LONG_INSTRUCTION_WORDS).join(" ");
  }
  return firstLine;
}

/** The noun phrase the tool really searches for: the instruction with its polite
 * and verb prefixes removed ("please find the Save button" -> "Save button"). */
export function nounPhrase(text: string): string {
  const phrase = instructionPhrase(text);
  if (!phrase) return "";
  const stripped = stripPolite(phrase).trim();
  return stripped || phrase;
}

/** The zero-shot label set for an instruction. The original text is always
 * the first label, so a verbatim instruction ("find the red square") is one
 * of the candidates. Polite and verb prefixes are stripped to make the noun
 * phrase itself a candidate too. */
export function makeLabels(text: string): string[] {
  const clean = instructionPhrase(text);
  if (!clean) return [];
  const stripped = stripPolite(clean);
  const set = new Set<string>();
  for (const candidate of [
    clean,
    stripped,
    "the " + stripped,
    stripped + " button",
    stripped + " icon",
    stripped + " control",
  ]) {
    const c = candidate.trim().replace(/\s+/g, " ").replace(/^(the|a|an)\s+(the|a|an)\s+/i, "$1 ");
    if (c) set.add(c);
  }
  return [...set].slice(0, 6);
}

function stripPolite(text: string): string {
  let s = text;
  s = s.replace(/^(please|can you|could you|would you|help me|i need to|i want to|i'd like to)\s+/i, "");
  s = s.replace(/^(please|can you|could you|would you|help me)\s+/i, "");
  s = s.replace(/^(find|locate|get|show me|give me|look for|search for|identify|detect|find the|locate the|click on|click|press|tap)\s+/i, "");
  s = s.replace(/^(the|a|an)\s+/i, "");
  return s.trim();
}

/** Keep only detections at or above the floor, best first, capped. */
export function filterDetections(detections: Detection[], threshold: number): Detection[] {
  const floor = Number.isFinite(threshold) && threshold >= 0 && threshold <= 1 ? threshold : 0.15;
  return [...detections]
    .filter((d) => d.score >= floor)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_MARKERS);
}

/** Round a box to whole px and clamp to the image bounds. */
export function normalizeBox(raw: { x: number; y: number; width: number; height: number }, width: number, height: number): DetectionBox {
  const x = Math.max(0, Math.min(width, Math.round(raw.x)));
  const y = Math.max(0, Math.min(height, Math.round(raw.y)));
  return {
    x,
    y,
    w: Math.max(1, Math.min(width - x, Math.round(raw.width))),
    h: Math.max(1, Math.min(height - y, Math.round(raw.height))),
  };
}

/** Normalize a model box (xmin/ymin/xmax/ymax or x/y/w/h) to DetectionBox. */
export function modelBoxToDetectionBox(raw: Record<string, number>, width: number, height: number): DetectionBox {
  const xmin = raw.xmin ?? raw.x ?? 0;
  const ymin = raw.ymin ?? raw.y ?? 0;
  const xmax = raw.xmax ?? (raw.x ?? 0) + (raw.width ?? 0);
  const ymax = raw.ymax ?? (raw.y ?? 0) + (raw.height ?? 0);
  return normalizeBox({ x: xmin, y: ymin, width: xmax - xmin, height: ymax - ymin }, width, height);
}

/** The next-step line and the copyable click script for a result. */
export function buildReport(instruction: string, detections: Detection[]): Pick<MarkedResult, "nextStep" | "script" | "hasMatch"> {
  const phrase = instructionPhrase(instruction);
  const instr = phrase || "the control you need";
  const wasTruncated = phrase !== instruction.trim().replace(/\s+/g, " ");
  if (!detections.length) {
    const nextStep = `No control matched “${instr}” above the confidence floor. Lower the threshold and run again, or click once at the control you mean and read the number beside it.`;
    const script = `Target: ${instr}\nNo match above the floor.\n\nNext: lower the Detection threshold and run the tool again. Until then, click once at the control you mean and read the number beside it.`;
    return { nextStep, script, hasMatch: false };
  }
  const best = detections[0];
  const confidence = Math.round(best.score * 100);
  const col = best.box.x;
  const row = best.box.y;
  const nextStep = `Marker 1 is the best match: “${best.label}” at ${confidence}% confidence, column ${col}px, row ${row}px — click once there.`;
  const lines = [
    `Target: ${instr}`,
    "Screen: the screenshot you uploaded",
    "",
    "Steps:",
    `  1. Open the app or page shown in the screenshot.`,
    `  2. Click once at column ${col}px, row ${row}px — the “${best.label}” control.`,
    "  3. Check the next screen shows what you expected.",
    "",
    "Matches:",
  ];
  for (const [i, d] of detections.entries()) {
    lines.push(`  Marker ${i + 1}: ${d.label} (${Math.round(d.score * 100)}%) at column ${d.box.x}px, row ${d.box.y}px`);
  }
  if (wasTruncated) {
    lines.push("", `Note: the instruction was long, so the tool searched its first line: “${instr}”.`);
  }
  return { nextStep, script: lines.join("\n"), hasMatch: true };
}
