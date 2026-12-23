import styles from "./chtaw-logo.module.css";

export function ChtawLogo({ className = "" }: { className?: string }) {
  // Both images load eagerly. The existing pre-paint theme attribute selects
  // the visible one without waiting for React or fetching on a theme change.
  return (
    <span className={`brand-logo ${styles.logo} ${className}`.trim()} role="img" aria-label="Team Chtaw">
      <img
        src="/branding/chtaw-team-purple-clean.png"
        alt=""
        width={2920}
        height={1788}
        loading="eager"
        decoding="sync"
        fetchPriority="high"
        className={`${styles.image} ${styles.light}`}
      />
      <img
        src="/branding/chtaw-team-white.png"
        alt=""
        width={1602}
        height={981}
        loading="eager"
        decoding="sync"
        fetchPriority="high"
        className={`${styles.image} ${styles.dark}`}
      />
    </span>
  );
}
