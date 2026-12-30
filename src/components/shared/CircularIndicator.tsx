/** Shared accent-colored circular progress indicator for real initialization work. */
export function CircularIndicator({ className = '' }: { className?: string }) {
  return <span className={`loading-spinner ${className}`.trim()} aria-hidden="true" />;
}
