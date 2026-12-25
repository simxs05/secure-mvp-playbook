"use client";

import { useState } from "react";

/** Works only if Next.js hydrated the page, which is what the browser test checks under the real CSP. */
export function Counter() {
  const [n, setN] = useState(0);
  return (
    <button type="button" onClick={() => setN(n + 1)}>
      Clicked {n} times
    </button>
  );
}
