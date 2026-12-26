import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref } from 'firebase/storage';
import { db, storage } from '../lib/firebase';
import type { VendorEvidenceFile } from '../types/marketplace';
import { createSafeId } from '../utils/format';

export const MAX_EVIDENCE_FILES = 5;
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024; // 5 MB raw input limit
const MAX_COMPRESSED_BYTES = 280 * 1024; // Fits comfortably under Firestore rule & 1 MB doc limits
const MAX_IMAGE_DIM = 1080;
export const ALLOWED_EVIDENCE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export function validateEvidenceFile(file: File): string | null {
  if (!ALLOWED_EVIDENCE_TYPES.includes(file.type as (typeof ALLOWED_EVIDENCE_TYPES)[number])) {
    return 'Only JPG, PNG, WebP images or PDF files are allowed.';
  }
  if (file.size <= 0) {
    return 'The selected file is empty.';
  }
  if (file.size > MAX_EVIDENCE_BYTES) {
    return 'Each file must be 5 MB or smaller.';
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not process this image file.'));
    img.src = src;
  });
}

async function compressImageToDataUrl(file: File): Promise<{
  dataUrl: string;
  contentType: string;
  sizeBytes: number;
}> {
  const rawUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawUrl);

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > MAX_IMAGE_DIM || height > MAX_IMAGE_DIM) {
    const ratio = Math.min(MAX_IMAGE_DIM / width, MAX_IMAGE_DIM / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image compression is not supported in this browser.');
  }

  const attempts = [
    { scale: 1, quality: 0.78 },
    { scale: 0.85, quality: 0.68 },
    { scale: 0.7, quality: 0.58 },
    { scale: 0.55, quality: 0.48 },
  ];

  for (const attempt of attempts) {
    const targetW = Math.max(1, Math.round(width * attempt.scale));
    const targetH = Math.max(1, Math.round(height * attempt.scale));
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
    const sizeBytes = estimateBase64Bytes(dataUrl);
    if (sizeBytes > 0 && sizeBytes <= MAX_COMPRESSED_BYTES && dataUrl.length <= 440000) {
      return { dataUrl, contentType: 'image/jpeg', sizeBytes };
    }
  }

  throw new Error('This image is too large even after compression. Try a smaller photo or screenshot.');
}

function parseFirestoreEvidencePath(path: string): { applicationId: string; evidenceId: string } | null {
  if (!path.startsWith('firestore-evidence/')) return null;
  const parts = path.split('/');
  if (parts.length !== 3 || !parts[1] || !parts[2]) return null;
  return { applicationId: parts[1], evidenceId: parts[2] };
}

export async function uploadVendorEvidence(params: {
  userId: string;
  applicationId: string;
  file: File;
  onProgress?: (percent: number) => void;
}): Promise<VendorEvidenceFile> {
  const validationError = validateEvidenceFile(params.file);
  if (validationError) {
    throw new Error(validationError);
  }

  params.onProgress?.(15);

  let dataUrl: string;
  let contentType: string;
  let sizeBytes: number;

  if (params.file.type === 'application/pdf') {
    if (params.file.size > MAX_COMPRESSED_BYTES) {
      throw new Error(
        'PDFs must be 280 KB or smaller on the free plan. For larger portfolios, upload JPG/PNG screenshots instead.'
      );
    }
    dataUrl = await readFileAsDataUrl(params.file);
    contentType = 'application/pdf';
    sizeBytes = estimateBase64Bytes(dataUrl);
  } else {
    const compressed = await compressImageToDataUrl(params.file);
    dataUrl = compressed.dataUrl;
    contentType = compressed.contentType;
    sizeBytes = compressed.sizeBytes;
  }

  if (sizeBytes <= 0 || sizeBytes > 300000 || dataUrl.length > 450000) {
    throw new Error('Processed file exceeds the free-tier upload limit (280 KB).');
  }

  params.onProgress?.(65);

  const evidenceId = createSafeId('ev');
  await setDoc(doc(db, 'vendorApplications', params.applicationId, 'evidence', evidenceId), {
    id: evidenceId,
    ownerUid: params.userId,
    name: params.file.name.slice(0, 160),
    contentType,
    sizeBytes,
    dataUrl,
    createdAt: serverTimestamp(),
  });

  params.onProgress?.(100);

  return {
    name: params.file.name.slice(0, 160),
    path: `firestore-evidence/${params.applicationId}/${evidenceId}`,
    contentType,
    sizeBytes,
    uploadedAt: new Date().toISOString(),
  };
}

export async function getProtectedEvidenceUrl(storagePath: string): Promise<string> {
  const parsed = parseFirestoreEvidencePath(storagePath);
  if (parsed) {
    const snap = await getDoc(
      doc(db, 'vendorApplications', parsed.applicationId, 'evidence', parsed.evidenceId)
    );
    if (!snap.exists()) {
      throw new Error('Evidence file not found.');
    }
    const dataUrl = snap.data()?.dataUrl;
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
      throw new Error('Evidence file data is unavailable.');
    }
    return dataUrl;
  }
  if (storagePath.startsWith('vendor-evidence/')) {
    return getDownloadURL(ref(storage, storagePath));
  }
  throw new Error('Invalid evidence path.');
}

export async function deleteVendorEvidence(storagePath: string): Promise<void> {
  const parsed = parseFirestoreEvidencePath(storagePath);
  if (parsed) {
    await deleteDoc(
      doc(db, 'vendorApplications', parsed.applicationId, 'evidence', parsed.evidenceId)
    );
    return;
  }
  if (storagePath.startsWith('vendor-evidence/')) {
    await deleteObject(ref(storage, storagePath));
    return;
  }
  throw new Error('Invalid evidence path.');
}
