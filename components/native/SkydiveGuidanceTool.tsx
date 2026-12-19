"use client";

// The skydive-guidance tool surface: the screenshot, the instruction, the one
// primary action and the numbered result, all in one bounded frame. The model
// (Xenova/owlvit-base-patch32) runs entirely in the browser; the screenshot
// never leaves the device.
//
// The kit's ToolFrame owns the frame, the data-operation/data-state contract
// and the event reporting; this component owns the tool's own state and the
// rendering of input, progress and result. Every word a visitor reads here
// comes from the `t` (UiStrings) prop the page passes.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dropzone, Field, Fields, PrimaryAction, ToolFrame } from "@/components/Layout";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import {
  buildReport,
  filterDetections,
  instructionPhrase,
  makeLabels,
  modelBoxToDetectionBox,
  type Detection,
} from "./skydive-engine";

const MODEL_URL = "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2";
const MODEL_NAME = "Xenova/owlvit-base-patch32";

type Phase = "idle" | "working" | "success" | "error";

type Marked = { index: number; label: string; score: number; x: number; y: number; w: number; h: number };

type Result = {
  marked: Marked[];
  nextStep: string;
  script: string;
  hasMatch: boolean;
  imgW: number;
  imgH: number;
};

export default function SkydiveGuidanceTool({ t }: { t: UiStrings }) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [instruction, setInstruction] = useState("");
  const [threshold, setThreshold] = useState(0.05);
  const [phase, setPhase] = useState<Phase>("idle");
  const [stage, setStage] = useState<"model" | "detect">("model");
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [emptyTarget, setEmptyTarget] = useState<"file" | "instruction" | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const instructionRef = useRef<HTMLInputElement>(null);
  const runRef = useRef(false);

  const hasFile = Boolean(file);
  const hasInstruction = instruction.trim().length > 0;
  const ready = hasFile && hasInstruction;

  // Keep the object URL of the chosen screenshot alive for the image's lifetime.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const onPickFile = useCallback(
    (picked: File | null) => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (picked && /^image\/(png|jpeg)$/i.test(picked.type)) {
        setFile(picked);
        setPreviewUrl(URL.createObjectURL(picked));
        setResult(null);
        setPhase("idle");
        setErrorCode(null);
        setEmptyTarget(null);
      } else {
        setFile(null);
        setPreviewUrl(null);
        setResult(null);
        setEmptyTarget("file");
      }
    },
    [previewUrl],
  );

  const loadImage = useCallback((url: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("image"));
      img.src = url;
    });
  }, []);

  const run = useCallback(async () => {
    if (phase === "working") return;
    if (!hasFile) {
      setEmptyTarget("file");
      fileRef.current?.focus();
      return;
    }
    if (!hasInstruction) {
      setEmptyTarget("instruction");
      instructionRef.current?.focus();
      return;
    }
    runRef.current = true;
    setCopied(false);
    setEmptyTarget(null);
    setStage("model");
    setProgress(null);
    setPhase("working");
    try {
      // The model and its ~155 MB weights load into the browser on this first
      // run (the cached copy serves later runs). Never on the server.
      const mod = (await import(/* webpackIgnore: true */ /* @vite-ignore */ MODEL_URL)) as {
        pipeline: (task: string, model: string, options?: Record<string, unknown>) => Promise<(image: HTMLImageElement, opts: Record<string, unknown>) => Promise<Array<{ score: number; label: string; bbox: Record<string, number> }>>>;
      };
      const model = await mod.pipeline("object-detection", MODEL_NAME, {
        progress_callback: (p: { status?: string; loaded?: number; total?: number }) => {
          if (p.status === "progress" && p.total && p.loaded != null) {
            setProgress(Math.max(1, Math.min(99, Math.round((p.loaded / p.total) * 100))));
          }
        },
      });
      const image = await loadImage(previewUrl as string);
      setStage("detect");
      setProgress(null);
      const labels = makeLabels(instruction);
      const raw = await model(image, { text_labels: labels, threshold });
      const imgW = image.naturalWidth || image.width;
      const imgH = image.naturalHeight || image.height;
      const detections: Detection[] = (raw || [])
        .filter((d) => d && typeof d.score === "number")
        .map((d) => ({
          label: String(d.label ?? ""),
          score: d.score,
          box: modelBoxToDetectionBox(d.bbox || {}, imgW, imgH),
        }));
      const kept = filterDetections(detections, threshold);
      const report = buildReport(instruction, kept);
      setResult({
        marked: kept.map((d, index) => ({ index: index + 1, label: d.label, score: d.score, x: d.box.x, y: d.box.y, w: d.box.w, h: d.box.h })),
        nextStep: report.nextStep,
        script: report.script,
        hasMatch: report.hasMatch,
        imgW,
        imgH,
      });
      setPhase("success");
    } catch {
      setPhase("error");
      setErrorCode("provider_error");
    } finally {
      runRef.current = false;
    }
  }, [phase, hasFile, hasInstruction, instruction, threshold, previewUrl, loadImage]);

  const copyScript = useCallback(async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.script);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, [result]);

  const startAgain = useCallback(() => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setInstruction("");
    setResult(null);
    setPhase("idle");
    setErrorCode(null);
    setCopied(false);
  }, [previewUrl]);

  const primaryLabel = phase === "working" ? t.toolWorking : ready ? t.toolPrimaryReady : t.toolPrimaryMissing;
  const primaryHint = phase === "working"
    ? stage === "model" ? t.toolStageModel : t.toolStageDetect
    : !hasFile ? t.toolScreenshotHint
    : !hasInstruction ? t.toolInstructionHint
    : null;

  const resultEl = result ? (
    <div className="skydive-result" data-tool-output="">
      <div className="skydive-canvas">
        {/* The visitor's own screenshot, with the numbered markers on it. */}
        <img src={previewUrl ?? ""} alt={t.toolScreenshotLabel} />
        {result.marked.map((m) => (
          <span
            key={m.index}
            className="skydive-marker"
            style={{
              left: `${(m.x / Math.max(1, result.imgW)) * 100}%`,
              top: `${(m.y / Math.max(1, result.imgH)) * 100}%`,
              width: `${(m.w / Math.max(1, result.imgW)) * 100}%`,
              height: `${(m.h / Math.max(1, result.imgH)) * 100}%`,
            }}
            aria-hidden="true"
          >
            <b>{m.index}</b>
          </span>
        ))}
      </div>
      <div className="skydive-next">
        <h3 className="ss-h3">{t.toolResultHeading}</h3>
        <p className="skydive-next-line">
          <strong>{t.toolNextStep}:</strong> {result.nextStep}
        </p>
      </div>
      <div className="skydive-script">
        <div className="skydive-script-head">
          <h4>{t.toolScriptHeading}</h4>
          <button type="button" className="ss-secondary" onClick={copyScript} aria-live="polite">
            {copied ? t.toolCopied : t.toolCopyScript}
          </button>
        </div>
        <pre>{result.script}</pre>
      </div>
      <div className="skydive-again">
        <button type="button" className="ss-secondary" onClick={startAgain}>{t.toolStartAgain}</button>
      </div>
    </div>
  ) : null;

  const inputEl = (
    <div className="skydive-inputs">
      <Dropzone
        over={dragging}
        choose={t.toolChooseFile}
        file={
          <input
            ref={fileRef}
            id="screenshot"
            type="file"
            accept="image/png,image/jpeg"
            aria-describedby="screenshot-hint"
            onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); onPickFile(e.dataTransfer.files?.[0] ?? null); }}
          />
        }
      >
        <svg className="skydive-drop-icon" aria-hidden="true" width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="22" height="16" rx="2" />
          <circle cx="9" cy="9" r="1.6" />
          <path d="M3 17l6-5 4 3 5-4 7 6" />
        </svg>
        <p className="skydive-drop-text" id="screenshot-hint">
          {file ? formatMessage(t.toolFileChosen, { name: file.name }) : t.toolScreenshotHint}
        </p>
        {emptyTarget === "file" && !hasFile ? <p className="ss-hint ss-error">{t.toolNoFileError}</p> : null}
      </Dropzone>

      <Fields>
        <Field label={t.toolInstructionLabel} htmlFor="instruction" className="skydive-instruction">
          <input
            ref={instructionRef}
            id="instruction"
            type="text"
            value={instruction}
            placeholder={t.toolInstructionPlaceholder}
            onChange={(e) => { setInstruction(e.target.value); if (e.target.value.trim()) setEmptyTarget(null); }}
            aria-invalid={emptyTarget === "instruction" ? true : undefined}
          />
        </Field>
      </Fields>

      <PrimaryAction
        hint={primaryHint}
        aria-disabled={ready && phase !== "working" ? undefined : "true"}
        aria-busy={phase === "working" ? true : undefined}
        onClick={run}
      >
        {primaryLabel}
      </PrimaryAction>

      <p className="skydive-smallprint">{t.toolPrivacyNote}</p>
    </div>
  );

  const optionsEl = (
    <Field label={t.toolThresholdLabel} htmlFor="threshold" value={threshold.toFixed(2)}>
      <input
        id="threshold"
        type="range"
        min="0"
        max="0.5"
        step="0.05"
        value={threshold}
        aria-describedby="threshold-hint"
        onChange={(e) => setThreshold(Number(e.target.value))}
      />
      <span className="skydive-threshold-hint" id="threshold-hint">{t.toolThresholdHint}</span>
      <p className="skydive-smallprint">{t.toolModelSizeNote}</p>
    </Field>
  );

  const progressEl = phase === "working" ? (
    <div className="skydive-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress ?? undefined} aria-valuetext={stage === "model" ? t.toolStageModel : t.toolStageDetect}>
      <div className="skydive-progress-track">
        <span className="skydive-progress-fill" style={{ width: `${progress ?? (stage === "model" ? 8 : 20)}%` }} />
      </div>
      <p>{stage === "model" ? t.toolStageModel : t.toolStageDetect}</p>
    </div>
  ) : null;

  return (
    <div className="skydive-tool-wrap" data-capability="skydive-guidance" data-operation="">
      <ToolFrame
        id="guidance"
        label={t.toolScreenshotLabel}
        input={inputEl}
        result={resultEl}
        options={optionsEl}
        optionsLabel={t.toolMoreOptions}
        state={phase}
        error={errorCode ?? undefined}
      >
        {progressEl}
        {phase === "error" ? <p className="ss-hint ss-error" role="alert">{t.toolModelError}</p> : null}
        {result && !result.hasMatch ? <p className="ss-hint">{t.toolNoMatch}</p> : null}
      </ToolFrame>
    </div>
  );
}
