import type { BillReceiptAttachment } from "@fastflow/domain";
import { IndexedDbReceiptBlobStore } from "@fastflow/storage";
import { isTauriRuntime, readReceiptBlob, saveReceiptBlob } from "../bridge/tauri";

const idbReceiptStore = new IndexedDbReceiptBlobStore();

export interface ProcessedReceiptImage {
  attachment: BillReceiptAttachment;
  archiveDataUrl: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle?.digest) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const hashBuffer = await crypto.subtle.digest("SHA-256", copy.buffer);
    return bytesToHex(new Uint8Array(hashBuffer));
  }
  // Fallback deterministic 64-hex hash if crypto.subtle unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    const v = bytes[i] ?? 0;
    h1 = Math.imul(h1 ^ v, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (v + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`.repeat(4);
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const idx = dataUrl.indexOf(",");
  const base64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToDataUrl(bytes: number[] | Uint8Array, mime: string): string {
  const uint8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < uint8.length; i += chunk) {
    binary += String.fromCharCode(...uint8.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

async function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("无法解析票据图片"));
    img.src = src;
  });
}

function renderResizedDataUrl(
  img: HTMLImageElement,
  maxEdge: number,
  quality: number,
): { dataUrl: string; width: number; height: number; mime: string } {
  const origW = img.naturalWidth || img.width || 640;
  const origH = img.naturalHeight || img.height || 640;
  const scale = Math.min(1, maxEdge / Math.max(origW, origH));
  const width = Math.max(1, Math.round(origW * scale));
  const height = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { dataUrl: img.src, width, height, mime: "image/png" };
  }
  ctx.drawImage(img, 0, 0, width, height);
  let dataUrl = canvas.toDataURL("image/webp", quality);
  let mime = "image/webp";
  if (!dataUrl.startsWith("data:image/webp")) {
    dataUrl = canvas.toDataURL("image/jpeg", quality);
    mime = "image/jpeg";
  }
  return { dataUrl, width, height, mime };
}

export async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("读取图片文件失败"));
    reader.readAsDataURL(file);
  });
}

export async function processAndStoreReceiptImage(source: File | string): Promise<ProcessedReceiptImage> {
  const rawDataUrl = typeof source === "string" ? source : await fileToDataUrl(source);
  const img = await loadHtmlImage(rawDataUrl);

  const archive = renderResizedDataUrl(img, 1280, 0.78);
  const thumb = renderResizedDataUrl(img, 160, 0.65);

  const archiveBytes = dataUrlToBytes(archive.dataUrl);
  const sha256 = await computeSha256Hex(archiveBytes);
  const createdAt = new Date().toISOString();

  let localPath: string | undefined;
  if (isTauriRuntime()) {
    try {
      const savedPath = await saveReceiptBlob(sha256, Array.from(archiveBytes));
      if (savedPath) localPath = savedPath;
    } catch {
      /* Fallback to in-memory / thumb */
    }
  } else {
    try {
      await idbReceiptStore.put({
        sha256,
        mime: archive.mime,
        dataUrl: archive.dataUrl,
        sizeBytes: archiveBytes.byteLength,
        width: archive.width,
        height: archive.height,
        createdAt,
      });
    } catch {
      /* Ignore IDB quota failures */
    }
  }

  return {
    archiveDataUrl: archive.dataUrl,
    attachment: {
      id: `rcpt-${sha256.slice(0, 12)}`,
      sha256,
      mime: archive.mime,
      sizeBytes: archiveBytes.byteLength,
      width: archive.width,
      height: archive.height,
      thumbDataUrl: thumb.dataUrl,
      localPath,
      createdAt,
    },
  };
}

export async function loadReceiptFullDataUrl(attachment: BillReceiptAttachment): Promise<string> {
  if (isTauriRuntime()) {
    try {
      const bytes = await readReceiptBlob(attachment.sha256);
      if (bytes && bytes.length > 0) {
        return bytesToDataUrl(bytes, attachment.mime || "image/webp");
      }
    } catch {
      /* Fall back to thumb */
    }
  } else {
    try {
      const stored = await idbReceiptStore.get(attachment.sha256);
      if (stored?.dataUrl) return stored.dataUrl;
    } catch {
      /* Fall back to thumb */
    }
  }
  return attachment.thumbDataUrl;
}
