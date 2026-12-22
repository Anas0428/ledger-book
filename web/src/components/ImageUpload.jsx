import { useTranslation } from 'react-i18next';
import { useId, useRef, useState } from 'react';
import { ImagePlus, Trash2, Loader2 } from 'lucide-react';
import { apiForm, fileUrl } from '../api.js';
import { useToast } from '../context/ToastContext.jsx';

async function prepareImage(file) {
  if (file.type === 'image/svg+xml' || file.type === 'image/gif' || file.type === 'image/x-icon') return file;
  if (!('createImageBitmap' in window) || typeof OffscreenCanvas === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.82 });
    bitmap.close?.();
    if (blob.type !== 'image/webp' || blob.size > file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'image'}.webp`, { type: 'image/webp' });
  } catch {
    return file;
  }
}

export default function ImageUpload({ value, onChange, disabled = false, label }) {
  const { t } = useTranslation();
  const inputId = useId();
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const { notify } = useToast();

  async function upload(selected) {
    if (!selected) return;
    if (!selected.type.startsWith('image/')) {
      notify(t('common.selectImageFile'), 'error');
      return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      notify(t('common.imageLargerThanLimit'), 'error');
      return;
    }
    setUploading(true);
    try {
      const file = await prepareImage(selected);
      if (file.size > 5 * 1024 * 1024) {
        notify(t('common.optimizedImageLargerThanLimit'), 'error');
        return;
      }
      const form = new FormData();
      form.append('file', file);
      const result = await apiForm('/upload', form);
      onChange(result.path);
      notify(t('common.imageUploaded'));
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="image-upload">
      <div className="image-preview">
        {value ? (
          <img src={fileUrl(value)} alt={t("common.selectedAttachment")} decoding="async" />
        ) : (
          <div className="image-placeholder">
            <ImagePlus size={22} aria-hidden="true" />
            <span>{t("common.noImage")}</span>
          </div>
        )}
      </div>
      <div className="image-actions">
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon"
          hidden
          disabled={disabled || uploading}
          onChange={(e) => upload(e.target.files?.[0])}
        />
        <label htmlFor={inputId} className={`btn btn-secondary btn-sm ${disabled || uploading ? 'disabled' : ''}`}>
          {uploading ? <Loader2 size={15} className="spin" aria-hidden="true" /> : <ImagePlus size={15} aria-hidden="true" />}
          {uploading ? t('common.uploading') : value ? t('common.replaceImage') : (label || t('common.uploadImage'))}
        </label>
        {value ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)} disabled={disabled || uploading}>
            <Trash2 size={15} aria-hidden="true" />{' '}{t("common.remove")}{' '}</button>
        ) : null}
        <p className="hint">{t("common.pngJpegWebpGifOrIcoMax")}</p>
      </div>
    </div>
  );
}
