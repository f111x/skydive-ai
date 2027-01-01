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
import { runSkydiveGuidance, type GuidanceRaw } from "@/lib/skydive-guidance-runner";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";

const CAPABILITY_ID = "screen-read";
const OPERATION = "detect-and-mark";

type Phase = "idle" | "working" | "success" | "error";

// The rich half of the result the runner returns, read back from CapabilityResult.raw:
// the numbered boxes the markers are drawn on, plus the next-step line and the script.
type Result = GuidanceRaw;

export default function SkydiveGuidanceTool({ t }: { t: UiStrings }) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [instruction, setInstruction] = useState("");
  const [threshold, setThreshold] = useState(0.05);
  const [phase, setPhase] = useState<Phase>("idle");
  const [stage, setStage] = useState<"model" | "detect">("detect");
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

  const run = useCallback(async () => {
    if (phase === "working") return;
    if (!hasFile) {
      setEmptyTarget("file");
      setErrorCode("missing_file");
      setPhase("error");
      fileRef.current?.focus();
      return;
    }
    if (!hasInstruction) {
      setEmptyTarget("instruction");
      setErrorCode("missing_instruction");
      setPhase("error");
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
      // The whole pipeline runs through the capability runner, so the product
      // and the capability contract share one implementation. The model loads
      // in the visitor's browser and nothing runs on a server.
      const res = await runSkydiveGuidance(
        { screenshot: file, instruction, threshold: String(threshold) },
        {
          params: { instruction, threshold: String(threshold) },
          onProgress: (stage, pct) => {
            if (stage === "model" || stage === "detect") setStage(stage);
            setProgress(pct);
          },
        },
      );
      const marked = res.raw as Result | undefined;
      if (res.status === "success" && marked) {
        setResult(marked);
        setPhase("success");
      } else {
        setPhase("error");
        setErrorCode("provider_error");
      }
    } catch {
      setPhase("error");
      setErrorCode("provider_error");
    } finally {
      runRef.current = false;
    }
  }, [phase, hasFile, hasInstruction, instruction, threshold, file]);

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
    : !hasFile ? t.toolFileLimitHint
    : !hasInstruction ? t.toolInstructionHint
    : null;

  // One error line per cause, inside the result area the contract reads. A file
  // error renders beside the drop zone; an instruction or model error renders
  // here, where the result would be.
  const errorMessage = phase === "error"
    ? emptyTarget === "file" ? null
      : emptyTarget === "instruction" ? t.toolNoInstructionError
        : t.toolModelError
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
        <ol className="skydive-marker-list">
          {result.marked.map((m) => (
            <li key={m.index}>
              <strong>Marker {m.index}</strong> — {m.label} ({Math.round(m.score * 100)}%)
            </li>
          ))}
        </ol>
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
  ) : errorMessage ? (
    <div className="skydive-result skydive-result-error" data-tool-output="" role="alert">
      <p className="ss-hint ss-error">{errorMessage}</p>
    </div>
  ) : null;

  const inputEl = (
    <div className="skydive-inputs">
      <Dropzone
        over={dragging}
        className={hasFile ? undefined : "skydive-pick"}
        choose={t.toolChooseFile}
        file={
          <input
            ref={fileRef}
            id="sdaFile"
            data-tool-input="sdafile"
            name="sdaFile"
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
            data-tool-input="instruction"
            type="text"
            value={instruction}
            placeholder={t.toolInstructionPlaceholder}
            onChange={(e) => { const v = e.target.value; setInstruction(v); if (v.trim()) { setEmptyTarget(null); if (phase === "error") { setErrorCode(null); setPhase("idle"); } } }}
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
    <div className="skydive-tool-wrap" data-tool="screen-read" data-capability={CAPABILITY_ID} data-operation={OPERATION} data-state={phase === "success" ? "ready" : phase}>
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
        {result && !result.hasMatch ? <p className="ss-hint">{t.toolNoMatch}</p> : null}
      </ToolFrame>
    </div>
  );
}
