"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";

export function AuthCard({ children }: { children: ReactNode }) {
  const cardRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const card = cardRef.current;
    const content = contentRef.current;
    if (!card || !content) return;

    const observer = new ResizeObserver(([entry]) => {
      card.style.height = `${entry.borderBoxSize[0].blockSize}px`;
    });
    observer.observe(content, { box: "border-box" });
    return () => observer.disconnect();
  }, []);

  return <div ref={cardRef} className="login-container">
    <div ref={contentRef} className="auth-card-content">{children}</div>
  </div>;
}
