import { useId, useRef, useState } from 'react';
import { ImagePlus, Trash2, Loader2 } from 'lucide-react';
import { apiForm, fileUrl } from '../api.js';
import { useToast } from '../context/ToastContext.jsx';

export default function ImageUpload({ value, onChange, disabled = false, label = 'Upload image' }) {
  const inputId = useId();
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const { notify } = useToast();

  async function upload(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('Select an image file.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      notify('The image is larger than the 5 MB limit.', 'error');
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const result = await apiForm('/upload', form);
      onChange(result.path);
      notify('Image uploaded.');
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
          <img src={fileUrl(value)} alt="Selected attachment" />
        ) : (
          <div className="image-placeholder">
            <ImagePlus size={22} />
            <span>No image</span>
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
          {uploading ? <Loader2 size={15} className="spin" /> : <ImagePlus size={15} />}
          {uploading ? 'Uploading…' : value ? 'Replace image' : label}
        </label>
        {value ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)} disabled={disabled || uploading}>
            <Trash2 size={15} /> Remove
          </button>
        ) : null}
        <p className="hint">PNG, JPEG, WEBP, GIF or ICO · max 5 MB</p>
      </div>
    </div>
  );
}
