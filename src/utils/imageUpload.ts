const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const MAX_OUTPUT_CHARS = 220_000;
const MAX_DIMENSION = 720;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode this image file.'));
    img.src = src;
  });
}

export async function compressListingImage(file: File): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_TYPES)[number])) {
    throw new Error('Only JPG, PNG, or WebP images are supported.');
  }
  if (file.size <= 0) {
    throw new Error('The selected image file is empty.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Image must be 8 MB or smaller before compression.');
  }

  const rawUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawUrl);

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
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
    { scale: 0.7, quality: 0.56 },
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
    if (dataUrl.length <= MAX_OUTPUT_CHARS) {
      return dataUrl;
    }
  }

  throw new Error('Image is still too large after compression. Try a smaller photo.');
}
