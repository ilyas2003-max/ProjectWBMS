/** The MacDecs logo. The app's name, DWMS, goes beside it. */
export const Logo = ({ className = '' }: { className?: string }) => (
  <img src="/macdecs-logo.webp" alt="MacDecs" width={160} height={160} className={`shrink-0 rounded-lg ${className}`} />
);
