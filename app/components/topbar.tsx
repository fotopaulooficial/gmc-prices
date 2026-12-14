import Link from "next/link";

import styles from "../precos.module.css";

type Props = {
  pending?: number;
  active: "precos" | "aprovacoes";
};

export default function TopBar({ pending = 0, active }: Props) {
  return (
    <header className={styles.topbar}>
      <div className={styles.brand}>
        <svg
          className={styles.mark}
          viewBox="0 0 32 32"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="9" cy="18" r="4.2" />
          <circle cx="23" cy="18" r="4.2" />
          <path d="M13.2 18h5.6M4.8 16.2 8 10h3.4l2.8 5.2M27.2 16.2 24 10h-3.4l-2.8 5.2" />
        </svg>

        <div>
          <div className={styles.brandName}>Óticas Foto Paulo</div>
          <div className={styles.brandScope}>Catálogo · Google Merchant</div>
        </div>
      </div>

      <div className={styles.topbarActions}>
        <Link
          className={`${styles.topbarLink} ${
            active === "precos" ? styles.topbarLinkActive : ""
          }`}
          href="/"
        >
          Preços
        </Link>

        <Link
          className={`${styles.topbarLink} ${
            active === "aprovacoes" ? styles.topbarLinkActive : ""
          }`}
          href="/aprovacoes"
        >
          Aprovações
          {pending > 0 && (
            <span className={styles.pendingBadge}>{pending}</span>
          )}
        </Link>

        <a className={styles.refresh} href="/?atualizar=1">
          Atualizar dados
        </a>
      </div>
    </header>
  );
}
