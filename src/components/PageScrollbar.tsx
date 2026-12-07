"use client";

import { useEffect, useRef } from "react";

export function PageScrollbar() {
  const thumbRef = useRef<HTMLDivElement>(null);
  const grabOffset = useRef(0);

  useEffect(() => {
    const thumb = thumbRef.current;
    if (!thumb || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    let scrollRange = 0;
    let thumbTravel = 0;

    function updatePosition() {
      if (!thumb || scrollRange <= 0) return;
      const progress = Math.max(0, Math.min(1, window.scrollY / scrollRange));
      thumb.style.transform = `translateY(${progress * thumbTravel}px)`;
      thumb.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
    }

    function updateSize() {
      if (!thumb) return;
      const height = root.clientHeight;
      scrollRange = root.scrollHeight - height;
      thumb.hidden = scrollRange <= 0;
      if (thumb.hidden) return;
      const thumbHeight = Math.min(height, Math.max(32, height * height / root.scrollHeight));
      thumbTravel = height - thumbHeight;
      thumb.style.height = `${thumbHeight}px`;
      updatePosition();
    }

    const observer = new ResizeObserver(updateSize);
    observer.observe(document.body);
    window.addEventListener("resize", updateSize);
    window.addEventListener("scroll", updatePosition, { passive: true });
    root.dataset.pageScrollbarReady = "";
    updateSize();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateSize);
      window.removeEventListener("scroll", updatePosition);
      delete root.dataset.pageScrollbarReady;
    };
  }, []);

  return <div ref={thumbRef} className="page-scroll-thumb" hidden role="scrollbar" tabIndex={0}
    aria-label="페이지 스크롤" aria-controls="page-content" aria-valuenow={0}
    onPointerDown={event => {
      if (event.button !== 0 || !event.isPrimary) return;
      const thumb = event.currentTarget;
      grabOffset.current = event.clientY - thumb.getBoundingClientRect().top;
      thumb.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      const thumb = event.currentTarget;
      if (!thumb.hasPointerCapture(event.pointerId)) return;
      const root = document.documentElement;
      const travel = root.clientHeight - thumb.getBoundingClientRect().height;
      if (travel <= 0) return;
      const progress = (event.clientY - grabOffset.current) / travel;
      window.scrollTo({ top: progress * (root.scrollHeight - root.clientHeight), behavior: "instant" });
    }}
  />;
}
