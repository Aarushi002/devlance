import type { FilePurpose } from '@devlance/shared';

/**
 * Explicit allowlist of file types per upload purpose. Types are decided by the file's magic
 * bytes (detected server-side after upload), never by the browser-supplied MIME type or the
 * extension alone. SVG, HTML, scripts, executables and macro-enabled Office formats are never
 * allowed.
 */
export interface AllowedType {
  mime: string;
  extensions: string[];
  /** Images that are safe to render inline (raster only). */
  inline: boolean;
}

const PNG: AllowedType = { mime: 'image/png', extensions: ['png'], inline: true };
const JPEG: AllowedType = { mime: 'image/jpeg', extensions: ['jpg', 'jpeg'], inline: true };
const WEBP: AllowedType = { mime: 'image/webp', extensions: ['webp'], inline: true };
const PDF: AllowedType = { mime: 'application/pdf', extensions: ['pdf'], inline: false };
const DOCX: AllowedType = {
  mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  extensions: ['docx'],
  inline: false,
};
const XLSX: AllowedType = {
  mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  extensions: ['xlsx'],
  inline: false,
};
const PPTX: AllowedType = {
  mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  extensions: ['pptx'],
  inline: false,
};
const ZIP: AllowedType = { mime: 'application/zip', extensions: ['zip'], inline: false };
/** Text has no magic bytes; it is accepted only if it decodes as UTF-8 without NUL bytes. */
const TEXT: AllowedType = {
  mime: 'text/plain',
  extensions: ['txt', 'md', 'csv', 'log'],
  inline: false,
};

const IMAGES = [PNG, JPEG, WEBP];
const DOCUMENTS = [PDF, DOCX, XLSX, PPTX, TEXT];

export const allowedTypes: Record<FilePurpose, AllowedType[]> = {
  AVATAR: IMAGES,
  PORTFOLIO: [...IMAGES, PDF],
  JOB_ATTACHMENT: [...IMAGES, ...DOCUMENTS],
  PROPOSAL_ATTACHMENT: [...IMAGES, ...DOCUMENTS],
  MESSAGE_ATTACHMENT: [...IMAGES, ...DOCUMENTS],
  // Deliverables may be archives; ClamAV scans inside them with size/recursion limits.
  DELIVERABLE: [...IMAGES, ...DOCUMENTS, ZIP],
};

/**
 * Types accepted for a purpose. Without a malware scanner (free hosting, FILE_SCANNING=disabled)
 * only raster images are accepted: documents and archives are the usual malware carriers, and
 * images are still verified by their magic bytes.
 */
export function typesFor(purpose: FilePurpose, scanningEnabled: boolean): AllowedType[] {
  return scanningEnabled ? allowedTypes[purpose] : allowedTypes[purpose].filter((t) => t.inline);
}

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot === -1 ? '' : fileName.slice(dot + 1).toLowerCase();
}

/** Pre-upload check on declared metadata (cheap early rejection; not trusted for security). */
export function isDeclaredTypeAllowed(
  purpose: FilePurpose,
  fileName: string,
  scanningEnabled = true,
): boolean {
  const ext = extensionOf(fileName);
  return typesFor(purpose, scanningEnabled).some((t) => t.extensions.includes(ext));
}

/** Post-upload check on the detected type and the extension together. */
export function matchDetectedType(
  purpose: FilePurpose,
  fileName: string,
  detectedMime: string,
  scanningEnabled = true,
): AllowedType | null {
  const ext = extensionOf(fileName);
  return (
    typesFor(purpose, scanningEnabled).find(
      (t) => t.mime === detectedMime && t.extensions.includes(ext),
    ) ?? null
  );
}

/**
 * Display-safe file name: no directories (path traversal), no control or reserved characters,
 * bounded length. Storage keys never use this value; they are random UUIDs.
 */
export function sanitizeFileName(input: string): string {
  const base = input.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex -- deliberately strips control and reserved characters from file names
    .replace(/[\u0000-\u001F\u007F<>:"|?*]/g, '')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'file';
  const ext = extensionOf(cleaned);
  const stem = ext ? cleaned.slice(0, -(ext.length + 1)) : cleaned;
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem);
  const safeStem = (reserved ? `_${stem}` : stem).slice(0, 140) || 'file';
  return ext ? `${safeStem}.${ext}` : safeStem;
}
