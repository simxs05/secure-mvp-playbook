import type { ReactNode } from "react";

// A nonce exists only per request, so every page must be rendered per request. A statically prerendered page
// has <script> tags without the nonce, and the CSP then blocks them: the page shows but never hydrates.
export const dynamic = "force-dynamic";

export const metadata = { title: "Secure MVP example" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
