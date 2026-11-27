import type { ReactNode } from "react";

/**
 * The admin is built for desktop screens. On a phone (narrow screen, or a
 * phone turned sideways) this note covers every admin page, sign-in
 * included; custom.css (`.sb-desktop-only`) decides when it shows.
 */
export function DesktopOnly({ children }: { children?: ReactNode }) {
  return (
    <>
      <div
        className="sb-desktop-only"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sb-desktop-only-title"
      >
        <div className="sb-desktop-only__card">
          <svg
            aria-hidden
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="2" y="4" width="20" height="13" rx="2" />
            <path d="M8 21h8M12 17v4" />
          </svg>
          <h1 id="sb-desktop-only-title">Open the admin on a computer</h1>
          <p>
            The Switchblade admin is made for larger screens. Please open this
            page on a laptop or desktop.
          </p>
        </div>
      </div>
      {children}
    </>
  );
}
