"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

export function HeaderMenu({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;
  const toggle = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLElement>(null);

  if (openPath !== null && openPath !== pathname) setOpenPath(null);

  useEffect(() => {
    if (!open) return;

    function closeOutside(event: Event) {
      if (event.target instanceof Node && !toggle.current?.contains(event.target) && !menu.current?.contains(event.target)) {
        setOpenPath(null);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenPath(null);
        toggle.current?.focus();
      }
    }

    function closeOnDesktop() {
      if (toggle.current?.offsetWidth === 0) setOpenPath(null);
    }

    document.addEventListener("click", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeOnDesktop);
    return () => {
      document.removeEventListener("click", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeOnDesktop);
    };
  }, [open]);

  return <>
    <button ref={toggle} type="button" className="menu-toggle" aria-label="주요 메뉴"
      aria-controls="primary-navigation" aria-expanded={open} onClick={() => setOpenPath(open ? null : pathname)}>
      <span className="menu-toggle-icon" aria-hidden="true" />
    </button>
    <nav ref={menu} id="primary-navigation" className="menu" aria-label="주요 메뉴"
      onClick={(event) => {
        if (open && event.target instanceof Element && event.target.closest("a[href]")) setOpenPath(null);
      }} onSubmit={() => setOpenPath(null)}>
      {children}
    </nav>
  </>;
}
