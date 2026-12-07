"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createTestItemAction, deleteAllAction } from "@/app/catalog-actions";
import { maxTestItemCount } from "@/lib/validation";

function TestButton() {
  const { pending } = useFormStatus();
  return <button className="admin-tools-action" disabled={pending}>{pending ? "추가 중..." : "실험 항목 추가"}</button>;
}

export function AdminTools() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const route = `${pathname}?${searchParams}`;
  const [openRoute, setOpenRoute] = useState<string | null>(null);
  const open = openRoute === route;
  const wrapper = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  if (openRoute !== null && openRoute !== route) setOpenRoute(null);

  useEffect(() => {
    dialog.current?.close();
  }, [pathname, searchParams]);
  useEffect(() => {
    function closeOutside(event: MouseEvent) { if (!wrapper.current?.contains(event.target as Node)) setOpenRoute(null); }
    function closeEscape(event: KeyboardEvent) { if (event.key === "Escape" && open) { setOpenRoute(null); toggle.current?.focus(); } }
    document.addEventListener("click", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => { document.removeEventListener("click", closeOutside); document.removeEventListener("keydown", closeEscape); };
  }, [open]);
  return <>
    <div className="admin-tools" ref={wrapper}>
      <div id="admin-tools-panel" className="admin-tools-panel" hidden={!open}>
        <Link className="admin-tools-action" href="/admin/corrections" onClick={() => setOpenRoute(null)}>정보 정정 요청 관리</Link>
        <Link className="admin-tools-action" href="/admin/additions" onClick={() => setOpenRoute(null)}>미니어처 추가 요청 관리</Link>
        <form className="test-item-form" action={createTestItemAction} onSubmit={() => setOpenRoute(null)}>
          <label htmlFor="test-item-count">추가할 개수 (1~{maxTestItemCount})</label>
          <input id="test-item-count" name="count" type="number" min={1} max={maxTestItemCount} step={1} defaultValue={1} required />
          <TestButton />
        </form>
        <button type="button" className="admin-tools-action admin-tools-danger" onClick={() => { setOpenRoute(null); dialog.current?.showModal(); }}>전체 삭제</button>
      </div>
      <button ref={toggle} type="button" className="admin-tools-toggle" aria-expanded={open} aria-controls="admin-tools-panel" onClick={() => setOpenRoute(open ? null : route)}>관리</button>
    </div>
    <dialog ref={dialog} className="confirm-dialog">
      <form action={deleteAllAction} onSubmit={() => dialog.current?.close()}>
        <h2>전체 데이터 삭제</h2>
        <p>모든 미니어처와 사진이 삭제됩니다. 계속하려면 <strong>DELETE ALL</strong>을 입력하세요.</p>
        <label htmlFor="delete-confirmation">확인 문구</label>
        <input id="delete-confirmation" name="confirmation" autoComplete="off" required pattern="DELETE ALL" />
        <div className="dialog-actions"><button type="button" onClick={() => dialog.current?.close()}>취소</button><button type="submit" className="danger-button">전체 삭제</button></div>
      </form>
    </dialog>
  </>;
}
