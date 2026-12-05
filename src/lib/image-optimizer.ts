const MAX_INPUT_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_OUTPUT_BYTES = 70 * 1024; // 71,680 bytes (70 KB)
const MAX_WIDTH_PX = 1200;

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface OptimizedImageResult {
  blob: Blob;
  file: File;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  summary: string;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode selected image file.'));
    };
    img.src = objectUrl;
  });
}

function canvasToWebpBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Browser could not encode WebP image.'));
          return;
        }
        resolve(blob);
      },
      'image/webp',
      quality
    );
  });
}

export async function optimizeShopImageToWebp(file: File): Promise<OptimizedImageResult> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Please choose a JPG, PNG, or WebP image.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error(`Image is ${formatBytes(file.size)}. Maximum allowed input size is 5 MB.`);
  }

  const img = await loadImage(file);
  let targetWidth = Math.min(img.naturalWidth || img.width, MAX_WIDTH_PX);
  let targetHeight = Math.round(
    ((img.naturalHeight || img.height) * targetWidth) / Math.max(1, img.naturalWidth || img.width)
  );

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  let bestBlob: Blob | null = null;
  let finalWidth = targetWidth;
  let finalHeight = targetHeight;

  const qualitySteps = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25, 0.18];

  for (let dimPass = 0; dimPass < 5; dimPass++) {
    canvas.width = Math.max(1, targetWidth);
    canvas.height = Math.max(1, targetHeight);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    for (const q of qualitySteps) {
      const blob = await canvasToWebpBlob(canvas, q);
      bestBlob = blob;
      finalWidth = canvas.width;
      finalHeight = canvas.height;
      if (blob.size < MAX_OUTPUT_BYTES) {
        const outName = file.name.replace(/\.[^.]+$/, '') + '.webp';
        const outFile = new File([blob], outName, { type: 'image/webp' });
        return {
          blob,
          file: outFile,
          originalBytes: file.size,
          compressedBytes: blob.size,
          width: finalWidth,
          height: finalHeight,
          summary: `${formatBytes(file.size)} → ${formatBytes(blob.size)} WebP`,
        };
      }
    }

    targetWidth = Math.max(320, Math.round(targetWidth * 0.8));
    targetHeight = Math.max(200, Math.round(targetHeight * 0.8));
  }

  if (bestBlob && bestBlob.size < MAX_OUTPUT_BYTES) {
    const outName = file.name.replace(/\.[^.]+$/, '') + '.webp';
    const outFile = new File([bestBlob], outName, { type: 'image/webp' });
    return {
      blob: bestBlob,
      file: outFile,
      originalBytes: file.size,
      compressedBytes: bestBlob.size,
      width: finalWidth,
      height: finalHeight,
      summary: `${formatBytes(file.size)} → ${formatBytes(bestBlob.size)} WebP`,
    };
  }

  throw new Error('Unable to compress image under 70 KB. Try a simpler or lower-resolution photo.');
}
