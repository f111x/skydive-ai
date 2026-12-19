// The skydive-guidance capability runner: the real detection pipeline behind the
// tool. The model (Xenova/owlvit-base-patch32) loads in the visitor's own
// browser and the screenshot never leaves the device. The tool surface calls
// this runner through the capabilityRunners map in lib/capabilities.ts, so the
// capability contract and the product share one implementation.

import {
  buildReport,
  filterDetections,
  makeLabels,
  modelBoxToDetectionBox,
  type Detection,
} from "@/components/native/skydive-engine";
import type { CapabilityResult, CapabilityRunContext, CapabilityValue } from "./capability-runtime";

const MODEL_URL = "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2";
const MODEL_NAME = "Xenova/owlvit-base-patch32";

type Detect = (
  image: HTMLImageElement,
  opts: Record<string, unknown>,
) => Promise<Array<{ score: number; label: string; bbox: Record<string, number> }>>;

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

let modelPromise: Promise<Detect> | null = null;

// The model and its ~155 MB of weights load into the browser on the first run
// (the cached copy serves later runs). Never on a server.
function loadModel(onProgress: (pct: number) => void): Promise<Detect> {
  if (!modelPromise) {
    modelPromise = (async () => {
      const mod = (await import(/* webpackIgnore: true */ /* @vite-ignore */ MODEL_URL)) as {
        pipeline: (
          task: string,
          model: string,
          options?: Record<string, unknown>,
        ) => Promise<Detect>;
      };
      return mod.pipeline("object-detection", MODEL_NAME, {
        progress_callback: (p: { status?: string; loaded?: number; total?: number }) => {
          if (p.status === "progress" && p.total && p.loaded != null) {
            onProgress(Math.max(1, Math.min(99, Math.round((p.loaded / p.total) * 100))));
          }
        },
      });
    })();
  }
  return modelPromise;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = url;
  });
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
    typeof values.threshold === "string" ? values.threshold : context.params.threshold ?? 0.05,
  );
  const keptThreshold = Number.isFinite(threshold) ? threshold : 0.05;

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

  context.onProgress?.("model", null);
  const detect = await loadModel((pct) => context.onProgress?.("model", pct));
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

  context.onProgress?.("detect", null);
  const labels = makeLabels(instruction);
  const raw = await detect(image, { text_labels: labels, threshold: keptThreshold });
  URL.revokeObjectURL(url);

  const detections: Detection[] = (raw || [])
    .filter((d) => d && typeof d.score === "number")
    .map((d) => ({
      label: String(d.label ?? ""),
      score: d.score,
      box: modelBoxToDetectionBox(d.bbox || {}, imgW, imgH),
    }));
  const kept = filterDetections(detections, keptThreshold);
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
    ],
    raw: next,
  };
}