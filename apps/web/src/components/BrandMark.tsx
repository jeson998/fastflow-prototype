interface BrandMarkProps {
  size?: number;
}

export function BrandMark({ size = 20 }: BrandMarkProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="ff-brand-mark">
      <rect width="24" height="24" rx="6" fill="currentColor" />
      <path d="M7.5 6.5h9.5v2.6h-6.6v2.8h5.4v2.6h-5.4v3.5H7.5V6.5z" fill="var(--ff-bg-surface)" />
    </svg>
  );
}
