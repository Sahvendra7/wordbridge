// Phase 2: Optional 100% local visual cue helper (HTML5 Canvas preprocessing + graceful multimodal Nano check).
// Photos are NEVER uploaded to any cloud server; they stay in local browser memory only.

export type LocalVisualCue = {
  previewUrl: string;
  width: number;
  height: number;
  caption?: string;
  multimodalUsed: boolean;
  note: string;
};

/** Resizes an image file locally on an offscreen Canvas to keep memory small (max 512px) without network calls. */
export async function preprocessLocalImage(file: File, maxDim = 512): Promise<{ previewUrl: string; blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode local image"))), "image/jpeg", 0.82),
  );
  return { previewUrl: canvas.toDataURL("image/jpeg", 0.82), blob, width, height };
}

type MultimodalLM = {
  availability?: (opts: unknown) => Promise<string>;
  create?: (opts: unknown) => Promise<{ prompt(input: unknown): Promise<string>; destroy?(): void }>;
};

/** True only when this browser actually supports on-device multimodal image input. */
export async function hasLocalMultimodalNano(): Promise<boolean> {
  const LM = (globalThis as { LanguageModel?: MultimodalLM }).LanguageModel;
  if (!LM?.availability || !LM?.create) return false;
  try {
    return (await LM.availability({ expectedInputs: [{ type: "image" }, { type: "text", languages: ["en"] }] })) === "available";
  } catch {
    return false;
  }
}

/**
 * Attempts local-only image captioning with Chrome's multimodal Gemini Nano if enabled.
 * Degrades gracefully on browsers without multimodal Nano — never sends the photo to the cloud.
 */
export async function describeImageLocally(file: File): Promise<LocalVisualCue> {
  const { previewUrl, blob, width, height } = await preprocessLocalImage(file);
  const LM = (globalThis as { LanguageModel?: MultimodalLM }).LanguageModel;
  if (LM?.availability && LM?.create) {
    try {
      const avail = await LM.availability({ expectedInputs: [{ type: "image" }, { type: "text", languages: ["en"] }] });
      if (avail === "available") {
        const session = await LM.create({ expectedInputs: [{ type: "image" }, { type: "text", languages: ["en"] }] });
        try {
          const out = await session.prompt([
            {
              role: "user",
              content: [
                { type: "text", value: "Describe the main object or scene in 10 simple everyday words so someone can name it." },
                { type: "image", value: blob },
              ],
            },
          ]);
          const caption = out.trim().replace(/^["']+|["']+$/g, "");
          if (caption) {
            return {
              previewUrl,
              width,
              height,
              caption,
              multimodalUsed: true,
              note: "Photo described locally on this device (never uploaded).",
            };
          }
        } finally {
          session.destroy?.();
        }
      }
    } catch {
      // Multimodal Nano not enabled in this browser: fall through cleanly.
    }
  }
  return {
    previewUrl,
    width,
    height,
    multimodalUsed: false,
    note: "Photo kept locally on this device as a visual reference (multimodal Gemini Nano isn't enabled in this browser — photo is never sent to the cloud).",
  };
}
