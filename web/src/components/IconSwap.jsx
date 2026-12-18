export function IconSwap({ show, A, B, className = '' }) {
  return (
    <span className={`icon-swap ${className}`} aria-hidden="true">
      <A size={16} className={show ? 'is-out' : 'is-in'} />
      <B size={16} className={show ? 'is-in' : 'is-out'} />
    </span>
  );
}
