export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <circle cx="32" cy="32" r="26" className="fill-primary" />
      <path
        d="M15 16c11 9 11 23 0 32M49 16c-11 9-11 23 0 32"
        fill="none"
        className="stroke-background"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}
