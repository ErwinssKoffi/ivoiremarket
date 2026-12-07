import { useId, useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import {
  BUCKET_MAX_BYTES,
  compressImageForBucket,
  formatFileSize,
  validateImageFile,
  type MediaBucket,
} from '../../utils/imageCompression';
import { Button } from './index';

interface UploadedMediaResponse {
  url: string;
  bucket: string;
  path: string;
  content_type: string;
  size: number;
}

interface ImageUploadFieldProps {
  label: string;
  bucket: MediaBucket;
  prefix?: string;
  value: string;
  onChange: (url: string) => void;
  required?: boolean;
  placeholder?: string;
}

export function ImageUploadField({
  label,
  bucket,
  prefix = '',
  value,
  onChange,
  required = false,
  placeholder = 'https://... ou /src/assets/images/...',
}: ImageUploadFieldProps) {
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [lastStats, setLastStats] = useState<string | null>(null);
  const [uploadedPath, setUploadedPath] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const validationErr = validateImageFile(file, bucket);
    if (validationErr) {
      toast.error(validationErr);
      return;
    }

    setUploading(true);
    try {
      const compressed = await compressImageForBucket(file, bucket);
      const formData = new FormData();
      formData.append('file', compressed.file);
      formData.append('bucket', bucket);
      if (prefix) formData.append('prefix', prefix);

      const uploaded = await apiRequest<UploadedMediaResponse>('/admin/media', {
        method: 'POST',
        auth: true,
        body: formData,
      });

      onChange(uploaded.url);
      setUploadedPath(uploaded.path);
      const savedPct =
        compressed.originalBytes > compressed.compressedBytes
          ? Math.round((1 - compressed.compressedBytes / compressed.originalBytes) * 100)
          : 0;
      setLastStats(
        savedPct > 0
          ? `${formatFileSize(compressed.originalBytes)} → ${formatFileSize(compressed.compressedBytes)} (-${savedPct}%)`
          : formatFileSize(compressed.compressedBytes)
      );
      toast.success(`Image téléversée vers ${bucket}`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Échec du téléversement. Vérifiez Supabase Storage ou saisissez une URL d'image."
      );
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleRemove = async () => {
    if (uploadedPath) {
      try {
        await apiRequest('/admin/media', {
          method: 'DELETE',
          auth: true,
          body: JSON.stringify({ bucket, path: uploadedPath }),
        });
      } catch {
        // Ne bloque pas la suppression côté formulaire si l'objet distant n'existe plus
      }
      setUploadedPath(null);
    }
    setLastStats(null);
    onChange('');
  };

  const maxMbLabel = formatFileSize(BUCKET_MAX_BYTES[bucket]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="block text-sm font-medium text-slate-700">
          {label}
          {required ? ' *' : ''}
        </label>
        <span className="text-[11px] font-mono text-slate-400">
          {bucket} · max {maxMbLabel} (JPEG/PNG/WebP)
        </span>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          void handleFile(e.dataTransfer.files?.[0]);
        }}
        className={`rounded-xl border border-dashed p-3 transition-colors ${
          dragActive ? 'border-[#0F172A] bg-slate-50' : 'border-slate-300 bg-slate-50/50'
        }`}
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
          {value ? (
            <div className="relative w-24 h-18 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
              <img
                src={value}
                alt="Aperçu"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div className="w-24 h-18 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-400 shrink-0">
              <ImagePlus className="w-5 h-5" />
            </div>
          )}

          <div className="flex-1 min-w-0 space-y-1.5 w-full">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                aria-label={`Téléverser une image vers ${bucket}`}
                onChange={(e) => void handleFile(e.target.files?.[0])}
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{uploading ? 'Compression & envoi...' : 'Téléverser une image'}</span>
              </Button>
              {value && (
                <Button type="button" size="sm" variant="ghost" onClick={() => void handleRemove()}>
                  <Trash2 className="w-3.5 h-3.5 text-red-600" />
                  <span>Retirer</span>
                </Button>
              )}
              {lastStats && (
                <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                  Optimisée : {lastStats}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Glissez-déposez un fichier (compression WebP automatique) vers Supabase Storage, ou renseignez une URL ci-dessous.
            </p>
          </div>
        </div>
      </div>

      <input
        id={inputId}
        type="text"
        value={value}
        required={required}
        placeholder={placeholder}
        onChange={(e) => {
          setUploadedPath(null);
          setLastStats(null);
          onChange(e.target.value);
        }}
        className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-mono text-[#1E293B] placeholder:text-slate-400 focus:border-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F172A]/10"
      />
    </div>
  );
}
