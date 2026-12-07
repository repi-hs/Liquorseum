"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { AuthCard } from "./AuthCard";

export function CatalogPageContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const mainRef = useRef<HTMLElement>(null);
  const previousLimit = useRef<number | null>(null);

  useLayoutEffect(() => {
    const box = mainRef.current?.querySelector<HTMLElement>(":scope > .search-container .search-box");
    const fromLimit = previousLimit.current;
    previousLimit.current = box ? parseFloat(getComputedStyle(box).maxWidth) : null;
    if (!box?.parentElement || fromLimit === null) return;

    const from = Math.min(fromLimit, box.parentElement.clientWidth);
    const to = box.getBoundingClientRect().width;
    if (Math.abs(to - from) < 0.5) return;

    const animation = box.animate([{ maxWidth: `${from}px` }, { maxWidth: `${to}px` }], {
      duration: 200, easing: "ease-out",
    });
    animation.pause();
    animation.currentTime = 0;
    // 홈의 카드에서 이동하면 스크롤 복귀 후에 검색창이 보일 수 있다.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        animation.play();
      }
    });
    observer.observe(box);
    return () => {
      observer.disconnect();
      const progress = animation.effect?.getComputedTiming().progress;
      if (progress != null) previousLimit.current = from + (to - from) * progress;
      animation.cancel();
    };
  }, [pathname]);

  const isAuthPage = pathname === "/login" || pathname === "/signup";
  return <main ref={mainRef} className="content">{isAuthPage ? <AuthCard>{children}</AuthCard> : children}</main>;
}
