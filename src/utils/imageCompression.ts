export type MediaBucket = 'product-images' | 'category-images' | 'banner-images';

export const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const BUCKET_MAX_BYTES: Record<MediaBucket, number> = {
  'product-images': 5 * 1024 * 1024, // 5 MiB
  'category-images': 5 * 1024 * 1024, // 5 MiB
  'banner-images': 8 * 1024 * 1024, // 8 MiB
};

export const BUCKET_MAX_DIMENSION: Record<MediaBucket, number> = {
  'product-images': 1600,
  'category-images': 1200,
  'banner-images': 1920,
};

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function validateImageFile(file: File, bucket: MediaBucket): string | null {
  if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
    return 'Format non autorisé. Utilisez JPEG, PNG ou WebP uniquement.';
  }
  if (file.size === 0) {
    return 'Le fichier sélectionné est vide.';
  }
  const maxBytes = BUCKET_MAX_BYTES[bucket];
  if (file.size > maxBytes * 2) {
    return `Fichier source trop volumineux (max ${formatFileSize(maxBytes * 2)} avant compression).`;
  }
  return null;
}

export interface CompressedImageResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

/**
 * Redimensionne et compresse une image côté navigateur via Canvas (WebP prioritaire, repli JPEG)
 * afin d'optimiser la bande passante mobile en Côte d'Ivoire avant l'envoi vers Supabase Storage.
 */
export async function compressImageForBucket(
  file: File,
  bucket: MediaBucket,
  quality = 0.82
): Promise<CompressedImageResult> {
  const maxBytes = BUCKET_MAX_BYTES[bucket];
  const maxDim = BUCKET_MAX_DIMENSION[bucket];

  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    if (file.size > maxBytes) {
      throw new Error(`Fichier trop volumineux (limite ${formatFileSize(maxBytes)}).`);
    }
    return { file, originalBytes: file.size, compressedBytes: file.size, width: 0, height: 0 };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Impossible de décoder l'image sélectionnée."));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      if (file.size > maxBytes) {
        throw new Error(`Fichier trop volumineux (limite ${formatFileSize(maxBytes)}).`);
      }
      return { file, originalBytes: file.size, compressedBytes: file.size, width, height };
    }
    ctx.drawImage(img, 0, 0, width, height);

    const targetMime = file.type === 'image/png' ? 'image/webp' : 'image/webp';
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (b) => {
          if (b && ALLOWED_IMAGE_MIMES.has(b.type)) {
            resolve(b);
          } else {
            canvas.toBlob((fallback) => resolve(fallback), 'image/jpeg', quality);
          }
        },
        targetMime,
        quality
      );
    });

    // Conserver le fichier original s'il est déjà plus léger et dans la limite du bucket
    if (!blob || (blob.size >= file.size && scale === 1 && file.size <= maxBytes)) {
      if (file.size > maxBytes) {
        throw new Error(`Image trop volumineuse après compression (limite ${formatFileSize(maxBytes)}).`);
      }
      return { file, originalBytes: file.size, compressedBytes: file.size, width, height };
    }

    if (blob.size > maxBytes) {
      throw new Error(`Image trop volumineuse (${formatFileSize(blob.size)} > ${formatFileSize(maxBytes)}).`);
    }

    const ext = blob.type === 'image/webp' ? '.webp' : blob.type === 'image/png' ? '.png' : '.jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    const compressedFile = new File([blob], `${baseName}${ext}`, {
      type: blob.type,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalBytes: file.size,
      compressedBytes: compressedFile.size,
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
