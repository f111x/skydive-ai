// The skydive-guidance capability runner: the real detection pipeline behind the
// tool. Heuristic layout detection reads the pixels in the visitor's own tab —
// a downsampled greyscale map, a Sobel edge field and a sliding window that
// scores each candidate region for flat fill, a contrasting border and a
// control-like size — so the screenshot never leaves the device and the read
// starts at once, with no model download and no server.

import {
  buildReport,
  filterDetections,
  instructionPhrase,
  normalizeBox,
  nounPhrase,
  type Detection,
} from "@/components/native/skydive-engine";
import type { CapabilityResult, CapabilityRunContext, CapabilityValue } from "./capability-runtime";

export type GuidanceMark = {
  index: number;
  label: string;
  score: number;
  x: number;
  y: number;
  w: number;
  h: number;
};

/** The rich half of the result the tool surface needs: the numbered boxes the
 * markers are drawn on, plus the next-step line and the copyable script. The
 * contract's own `text` / `value` / `diagnostics` fields carry the summary. */
export type GuidanceRaw = {
  marked: GuidanceMark[];
  nextStep: string;
  script: string;
  hasMatch: boolean;
  imgW: number;
  imgH: number;
};

/** Long side of the analysis grid. Bigger buys no accuracy the markers need,
 * and it costs the visitor real time on a 12-megapixel photo. */
const SCAN_MAX = 512;
const MIN_BOX = 12;
/** Regions below this much contrast with what surrounds them are not controls. */
const CONTRAST_FLOOR = 0.02;
const MAX_CANDIDATES = 24;

interface PixelMap {
  w: number;
  h: number;
  scale: number;
  gray: Float32Array;
  mag: Float32Array;
  intGray: Float64Array;
  intSq: Float64Array;
  intMag: Float64Array;
}

interface Candidate {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = url;
  });
}

function boxBlur(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const out = new Float32Array(src.length);
  const taps = radius * 2 + 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy));
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = Math.min(w - 1, Math.max(0, x + dx));
          sum += src[yy * w + xx];
        }
      }
      out[y * w + x] = sum / (taps * taps);
    }
  }
  return out;
}

function sobel(src: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(src.length);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const tl = src[i - w - 1];
      const tc = src[i - w];
      const tr = src[i - w + 1];
      const ml = src[i - 1];
      const mr = src[i + 1];
      const bl = src[i + w - 1];
      const bc = src[i + w];
      const br = src[i + w + 1];
      const gx = -tl - 2 * ml - bl + tr + 2 * mr + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      out[i] = Math.sqrt(gx * gx + gy * gy);
    }
  }
  return out;
}

function integral(src: Float32Array, w: number, h: number): Float64Array {
  const out = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x];
      out[(y + 1) * (w + 1) + (x + 1)] = out[y * (w + 1) + (x + 1)] + row;
    }
  }
  return out;
}

function boxSum(integral: Float64Array, w: number, x0: number, y0: number, x1: number, y1: number): number {
  const ix0 = Math.max(0, x0);
  const iy0 = Math.max(0, y0);
  const ix1 = Math.min(w, x1);
  const iy1 = Math.min(integral.length / (w + 1) - 1, y1);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  return (
    integral[iy1 * (w + 1) + ix1] -
    integral[iy0 * (w + 1) + ix1] -
    integral[iy1 * (w + 1) + ix0] +
    integral[iy0 * (w + 1) + ix0]
  );
}

function boxArea(x0: number, y0: number, x1: number, y1: number): number {
  return Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
}

/** Mean of a small strip, read straight off the grey map. Used to tighten a
 * candidate window onto the control it found. */
function stripMean(map: PixelMap, x0: number, y0: number, x1: number, y1: number): number {
  const ix0 = Math.max(0, x0);
  const iy0 = Math.max(0, y0);
  const ix1 = Math.min(map.w, x1);
  const iy1 = Math.min(map.h, y1);
  if (ix1 <= ix0 || iy1 <= iy0) return 128;
  let sum = 0;
  let n = 0;
  for (let y = iy0; y < iy1; y++) {
    for (let x = ix0; x < ix1; x++) {
      sum += map.gray[y * map.w + x];
      n++;
    }
  }
  return n ? sum / n : 128;
}

function makePixelMap(image: HTMLImageElement, onProgress?: (pct: number) => void): PixelMap {
  const natW = image.naturalWidth || image.width;
  const natH = image.naturalHeight || image.height;
  const scale = Math.min(1, SCAN_MAX / Math.max(1, Math.max(natW, natH)));
  const w = Math.max(MIN_BOX + 4, Math.round(natW * scale));
  const h = Math.max(MIN_BOX + 4, Math.round(natH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(image, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const n = w * h;
  const gray = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    gray[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
  }
  onProgress?.(22);
  const edge = sobel(boxBlur(gray, w, h, 1), w, h);
  onProgress?.(46);
  const sq = new Float32Array(n);
  for (let i = 0; i < n; i++) sq[i] = gray[i] * gray[i];
  return {
    w,
    h,
    scale,
    gray,
    mag: edge,
    intGray: integral(gray, w, h),
    intSq: integral(sq, w, h),
    intMag: integral(edge, w, h),
  };
}

/** Score one candidate window: flat inside, a border that reads as an edge,
 * a fill that differs from what is around it, and a size a control has. */
function scoreWindow(map: PixelMap, x: number, y: number, ww: number, hh: number, t: number): Candidate | null {
  const inArea = boxArea(x, y, x + ww, y + hh);
  if (inArea <= 0) return null;
  const sumIn = boxSum(map.intGray, map.w, x, y, x + ww, y + hh);
  const sqIn = boxSum(map.intSq, map.w, x, y, x + ww, y + hh);
  const meanIn = sumIn / inArea;
  const stdIn = Math.sqrt(Math.max(0, sqIn / inArea - meanIn * meanIn));

  const oxA = boxArea(x - t, y - t, x + ww + t, y + hh + t);
  const ringArea = oxA - inArea;
  if (ringArea <= 0) return null;
  const sumRing = boxSum(map.intGray, map.w, x - t, y - t, x + ww + t, y + hh + t) - sumIn;
  const magRing =
    (boxSum(map.intMag, map.w, x - t, y - t, x + ww + t, y + hh + t) -
      boxSum(map.intMag, map.w, x, y, x + ww, y + hh)) /
    ringArea;
  const contrast = Math.abs(meanIn - sumRing / ringArea) / 255;
  if (contrast < CONTRAST_FLOOR) return null;

  const edge = Math.min(1, magRing / 150);
  const flat = 1 / (1 + stdIn / 45);
  const frac = inArea / (map.w * map.h);
  let sizeFactor = 1;
  if (frac < 0.004) sizeFactor = 0.25 + 0.75 * (frac / 0.004);
  else if (frac > 0.3) sizeFactor = Math.max(0.15, 1 - (frac - 0.3) / 0.4);

  return {
    x,
    y,
    w: ww,
    h: hh,
    score: (0.45 * contrast + 0.3 * edge + 0.25 * flat) * sizeFactor,
  };
}

function windowScores(map: PixelMap): Candidate[] {
  const { w: W, h: H } = map;
  const short = Math.min(W, H);
  const out: Candidate[] = [];
  const fractions = [1 / 17, 1 / 13, 1 / 10, 1 / 7.5, 1 / 5.5, 1 / 4];
  const aspects: Array<[number, number]> = [
    [1, 1],
    [1.9, 1],
    [1, 1.7],
  ];
  for (const frac of fractions) {
    for (const [ax, ay] of aspects) {
      const base = Math.max(MIN_BOX, Math.min(short - 4, Math.round(short * frac)));
      const ww = Math.max(MIN_BOX, Math.round(base * ax));
      const hh = Math.max(MIN_BOX, Math.round(base * ay));
      if (ww > W - 2 || hh > H - 2) continue;
      const stride = Math.max(2, Math.round(Math.min(ww, hh) / 5));
      const t = Math.max(1, Math.round(Math.min(ww, hh) / 14));
      for (let y = 0; y + hh <= H; y += stride) {
        for (let x = 0; x + ww <= W; x += stride) {
          const c = scoreWindow(map, x, y, ww, hh, t);
          if (c) out.push(c);
        }
      }
    }
  }
  return out;
}

/** Pull the window edges in while the edge strip still looks like the
 * background, so the marker hugs the control rather than the neighbourhood. */
function tighten(map: PixelMap, c: Candidate): Candidate {
  let { x, y, w, h } = c;
  const depth = Math.min(6, Math.floor(Math.min(w, h) / 4));
  if (depth < 1) return c;
  for (let d = 0; d < depth; d++) {
    const left = stripMean(map, x, y, x + d + 1, y + h);
    const outLeft = stripMean(map, x - d * 2 - 2, y, x - d, y + h);
    if (x - d - 1 > 0 && Math.abs(left - outLeft) < 12) x += d + 1;
    else break;
  }
  for (let d = 0; d < depth; d++) {
    const right = stripMean(map, x + w - d - 1, y, x + w, y + h);
    const outRight = stripMean(map, x + w + d, y, x + w + d * 2 + 2, y + h);
    if (x + w + d + 1 < map.w && Math.abs(right - outRight) < 12) w -= d + 1;
    else break;
  }
  for (let d = 0; d < depth; d++) {
    const top = stripMean(map, x, y, x + w, y + d + 1);
    const outTop = stripMean(map, x, y - d * 2 - 2, x + w, y - d);
    if (y - d - 1 > 0 && Math.abs(top - outTop) < 12) y += d + 1;
    else break;
  }
  for (let d = 0; d < depth; d++) {
    const bottom = stripMean(map, x, y + h - d - 1, x + w, y + h);
    const outBottom = stripMean(map, x, y + h + d, x + w, y + h + d * 2 + 2);
    if (y + h + d + 1 < map.h && Math.abs(bottom - outBottom) < 12) h -= d + 1;
    else break;
  }
  return { x, y, w: Math.max(MIN_BOX, w), h: Math.max(MIN_BOX, h), score: c.score };
}

function overlap(a: Candidate, b: Candidate): number {
  const iw = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const ih = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = iw * ih;
  const ar = Math.min(a.w * a.h, b.w * b.h);
  return ar ? inter / ar : 0;
}

function suppress(candidates: Candidate[]): Candidate[] {
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  const kept: Candidate[] = [];
  for (const c of sorted) {
    if (kept.every((k) => overlap(k, c) < 0.45)) {
      kept.push(tighten(mapCache, c));
      if (kept.length >= MAX_CANDIDATES) break;
    }
  }
  return kept;
}

let mapCache: PixelMap = null as unknown as PixelMap;

/** The heuristic read: candidate windows, deduplicated, then tightened. */
function detectRegions(map: PixelMap, phrase: string, onProgress?: (pct: number) => void): Detection[] {
  mapCache = map;
  const candidates = suppress(windowScores(map));
  onProgress?.(92);
  return candidates.map((c) => ({
    label: phrase,
    score: Math.max(0, Math.min(0.99, c.score)),
    box: normalizeBox(
      {
        x: c.x / map.scale,
        y: c.y / map.scale,
        width: c.w / map.scale,
        height: c.h / map.scale,
      },
      map.w / map.scale,
      map.h / map.scale,
    ),
  }));
}

export async function runSkydiveGuidance(
  values: Record<string, CapabilityValue>,
  context: CapabilityRunContext,
): Promise<CapabilityResult> {
  const file = values.screenshot instanceof File ? values.screenshot : null;
  const instruction =
    typeof values.instruction === "string" && values.instruction.trim()
      ? values.instruction
      : String(context.params.instruction ?? "");
  const threshold = Number(
    typeof values.threshold === "string" ? values.threshold : context.params.threshold ?? 0.3,
  );
  const keptThreshold = Number.isFinite(threshold) ? threshold : 0.3;

  if (!file) {
    return {
      status: "error",
      message: "A screenshot is required.",
      detail: "Choose a PNG or JPEG screenshot of the screen you are stuck on.",
    };
  }
  if (!instruction.trim()) {
    return {
      status: "error",
      message: "An instruction is required.",
      detail: "Type one line naming the control you need, like “find the Save button”.",
    };
  }

  const url = URL.createObjectURL(file);
  let image: HTMLImageElement;
  try {
    image = await loadImage(url);
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
  const imgW = image.naturalWidth || image.width;
  const imgH = image.naturalHeight || image.height;

  context.onProgress?.("detect", 6);
  let kept: Detection[];
  let phrase: string;
  try {
    const map = makePixelMap(image, (pct) => context.onProgress?.("detect", pct));
    URL.revokeObjectURL(url);
    phrase = instructionPhrase(instruction) || "the control you need";
    const label = nounPhrase(instruction) || phrase;
    const raw = detectRegions(
      map,
      label,
      (pct) => context.onProgress?.("detect", pct),
    );
    kept = filterDetections(raw, keptThreshold);
  } finally {
    URL.revokeObjectURL(url);
  }

  const report = buildReport(instruction, kept);
  const marked: GuidanceMark[] = kept.map((d, index) => ({
    index: index + 1,
    label: d.label,
    score: d.score,
    x: d.box.x,
    y: d.box.y,
    w: d.box.w,
    h: d.box.h,
  }));

  const next: GuidanceRaw = {
    marked,
    nextStep: report.nextStep,
    script: report.script,
    hasMatch: report.hasMatch,
    imgW,
    imgH,
  };
  return {
    status: "success",
    text: report.script,
    value: { label: "Next step", value: report.nextStep },
    diagnostics: [
      { label: "Markers", value: String(marked.length) },
      { label: "Threshold", value: keptThreshold.toFixed(2) },
      { label: "Reading", value: "in your browser" },
    ],
    raw: next,
  };
}