import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import { storage } from '../lib/firebase';
import type { VendorEvidenceFile } from '../types/marketplace';

export const MAX_EVIDENCE_FILES = 5;
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024; // 5 MB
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

function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 100);
  return cleaned || 'evidence';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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

  const safeName = sanitizeFileName(params.file.name);
  const objectName = `${Date.now()}_${safeName}`;
  const path = `vendor-evidence/${params.userId}/${params.applicationId}/${objectName}`;
  const storageRef = ref(storage, path);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, params.file, {
      contentType: params.file.type,
      customMetadata: {
        ownerUid: params.userId,
        applicationId: params.applicationId,
        originalName: safeName,
      },
    });

    task.on(
      'state_changed',
      (snapshot) => {
        const percent = snapshot.totalBytes
          ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
          : 0;
        params.onProgress?.(percent);
      },
      (err) => reject(err),
      () => resolve()
    );
  });

  return {
    name: params.file.name.slice(0, 160),
    path,
    contentType: params.file.type,
    sizeBytes: params.file.size,
    uploadedAt: new Date().toISOString(),
  };
}

export async function getProtectedEvidenceUrl(storagePath: string): Promise<string> {
  if (!storagePath.startsWith('vendor-evidence/')) {
    throw new Error('Invalid evidence path.');
  }
  return getDownloadURL(ref(storage, storagePath));
}

export async function deleteVendorEvidence(storagePath: string): Promise<void> {
  if (!storagePath.startsWith('vendor-evidence/')) {
    throw new Error('Invalid evidence path.');
  }
  await deleteObject(ref(storage, storagePath));
}
