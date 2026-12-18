export default function SuccessCheck({ label = 'Saved' }) {
  return (
    <span className="success-check" role="status">
      <svg viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r="23" />
        <path d="M14 27l8 8 16-17" />
      </svg>
      <span>{label}</span>
    </span>
  );
}
