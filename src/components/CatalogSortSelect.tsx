"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import type { CatalogSort } from "@/lib/catalog";
import { catalogUrl } from "@/lib/catalog-url";
import { useCatalogQuery } from "./CatalogQuery";

const labels: Record<CatalogSort, string> = {
  recent: "최근 등록순",
  oldest: "오래된 등록순",
  "name-asc": "이름 오름차순",
  "name-desc": "이름 내림차순",
  "wish-desc": "찜한 사람이 많은 순",
  "wish-asc": "찜한 사람이 적은 순",
  "collection-desc": "소장한 사람이 많은 순",
  "collection-asc": "소장한 사람이 적은 순",
};

const groups: { label: string; options: [value: CatalogSort, shortLabel?: string][] }[] = [
  { label: "등록 시점", options: [["recent"], ["oldest"]] },
  { label: "이름", options: [["name-asc", "오름차순"], ["name-desc", "내림차순"]] },
  { label: "찜한 사람 수", options: [["wish-desc", "많은 순"], ["wish-asc", "적은 순"]] },
  { label: "소장한 사람 수", options: [["collection-desc", "많은 순"], ["collection-asc", "적은 순"]] },
];

export function CatalogSortSelect({ sort, page, total }: {
  sort: CatalogSort; page: number; total: number;
}) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const triggerRef = useRef<HTMLElement>(null);
  const outgoingLabelRef = useRef<HTMLElement>(null);
  const previousLabel = useRef<string | null>(null);
  const previousWidth = useRef<number | null>(null);
  const widthAnimation = useRef<Animation | null>(null);
  const groupId = useId();
  const { query, change } = useCatalogQuery();
  const label = labels[query.sort];

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;

    const observer = new ResizeObserver(() => {
      if (!widthAnimation.current) previousWidth.current = menu.getBoundingClientRect().width;
    });

    function resetWidth() {
      widthAnimation.current?.cancel();
      widthAnimation.current = null;
      if (!menu) return;
      menu.removeAttribute("data-width-animating");
      previousWidth.current = menu.getBoundingClientRect().width;
    }

    observer.observe(menu);
    window.addEventListener("resize", resetWidth);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resetWidth);
      resetWidth();
    };
  }, []);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    const outgoingLabel = outgoingLabelRef.current;
    if (!menu || !outgoingLabel) return;

    const from = widthAnimation.current ? menu.getBoundingClientRect().width : previousWidth.current;
    const outgoingText = widthAnimation.current && outgoingLabel.textContent && Number(getComputedStyle(outgoingLabel).opacity) >= 0.5
      ? outgoingLabel.textContent : previousLabel.current;
    previousLabel.current = label;
    widthAnimation.current?.cancel();
    widthAnimation.current = null;
    menu.removeAttribute("data-width-animating");
    const to = menu.getBoundingClientRect().width;
    previousWidth.current = to;
    if (from === null || !outgoingText || Math.abs(to - from) < 0.5) return;

    const growing = to > from;
    const trigger = triggerRef.current;
    const gap = trigger ? parseFloat(getComputedStyle(trigger).columnGap) || 0 : 0;
    const overlap = growing ? Math.min(gap / 2, (to - from) / 4) : 0;
    outgoingLabel.textContent = outgoingText === label ? "" : outgoingText;
    menu.dataset.widthAnimating = growing ? "grow" : "shrink";
    // During the fade, the label can use half the gap before the arrow.
    const animation = menu.animate([
      { inlineSize: `${from}px`, offset: 0, easing: "ease-out" },
      growing
        ? { inlineSize: `${to - overlap}px`, offset: 130 / 200, easing: "ease-out" }
        : { inlineSize: `${from}px`, offset: 60 / 260, easing: "ease-out" },
      { inlineSize: `${to}px`, offset: 1 },
    ], { duration: growing ? 200 : 260 });
    widthAnimation.current = animation;
    animation.onfinish = () => {
      if (widthAnimation.current !== animation) return;
      widthAnimation.current = null;
      menu.removeAttribute("data-width-animating");
      previousWidth.current = menu.getBoundingClientRect().width;
    };
  }, [label]);

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;

    function closeMenu() {
      if (menu) menu.open = false;
    }

    closeMenu();

    function closeOnOutsidePointer(event: PointerEvent) {
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    window.addEventListener("popstate", closeMenu);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      window.removeEventListener("popstate", closeMenu);
    };
  }, [query.search, query.category, query.excludeWished, query.excludeCollected]);

  function closeAndFocusTrigger() {
    if (menuRef.current) menuRef.current.open = false;
    triggerRef.current?.focus({ preventScroll: true });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDetailsElement>) {
    const menu = event.currentTarget;
    if (event.key === "Escape" && menu.open) {
      event.preventDefault();
      closeAndFocusTrigger();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;

    event.preventDefault();
    const options = Array.from(menu.querySelectorAll<HTMLAnchorElement>(".catalog-sort-option"));
    if (!menu.open) {
      const target = event.key === "ArrowDown" ? options[0] : options.at(-1);
      menu.open = true;
      requestAnimationFrame(() => {
        if (menu.open && document.activeElement === triggerRef.current) target?.focus();
      });
      return;
    }
    const index = options.findIndex(option => option === document.activeElement);
    const next = event.key === "ArrowDown" ? (index + 1) % options.length
      : (index <= 0 ? options.length - 1 : index - 1);
    options[next]?.focus();
  }

  return <>
    <details ref={menuRef} className="catalog-sort" onKeyDown={handleKeyDown}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}>
      <summary ref={triggerRef} className="catalog-sort-trigger">
        <span>정렬 <span aria-hidden="true">·</span>{" "}
          <span className="catalog-sort-labels">
            <strong className="catalog-sort-label">{label}</strong>
            <strong ref={outgoingLabelRef} className="catalog-sort-label-outgoing" aria-hidden="true" />
          </span>
        </span>
      </summary>
      <div className="catalog-sort-panel">
        {groups.map(({ label, options }, index) => {
          const labelId = `${groupId}-${index}`;
          return <div key={label} className="catalog-sort-group" role="group" aria-labelledby={labelId}>
            <p id={labelId}>{label}</p>
            <div className="catalog-sort-options">
              {options.map(([value, shortLabel]) => <Link key={value} className="catalog-sort-option"
                href={catalogUrl({ ...query, sort: value, page: query.sort === value ? page : undefined })}
                aria-label={shortLabel ? labels[value] : undefined} aria-current={query.sort === value ? "true" : undefined}
                draggable={false} prefetch={false} scroll={false} onNavigate={event => {
                  event.preventDefault();
                  if (query.sort !== value) change({ sort: value });
                }}>
                {shortLabel || labels[value]}
              </Link>)}
            </div>
          </div>;
        })}
      </div>
    </details>
    <span className="sr-only" role="status">{`정렬 ${labels[sort]}. 총 ${total.toLocaleString("ko-KR")}종`}</span>
  </>;
}
