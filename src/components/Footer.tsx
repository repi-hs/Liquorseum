"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { isItemId } from "@/lib/validation";
import { getNoticeMessage, Notice } from "./Notice";

export function Footer({ isAdmin, isLoggedIn = isAdmin }: { isAdmin: boolean; isLoggedIn?: boolean }) {
  const pathname = usePathname();
  const itemId = /^\/items\/([^/]+)\/?$/.exec(pathname)?.[1];
  const correctionHref = itemId && isItemId(itemId) ? `/items/${itemId}/correction` : "/corrections/guide";
  const searchParams = useSearchParams();
  const noticeCode = searchParams.get("notice");
  const errorCode = searchParams.get("error");
  const successMessage = noticeCode === "logged-in" && !isLoggedIn ? "" : getNoticeMessage("notice", noticeCode);
  const errorMessage = getNoticeMessage("error", errorCode);
  const urlMessage = errorMessage || successMessage;
  const [previousUrlMessage, setPreviousUrlMessage] = useState("");
  const [notice, setNotice] = useState<{ message: string; isError: boolean } | null>(null);

  if (urlMessage !== previousUrlMessage) {
    setPreviousUrlMessage(urlMessage);
    if (urlMessage) setNotice({ message: urlMessage, isError: Boolean(errorMessage) });
  }

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!errorMessage && !successMessage) return;
    const url = new URL(window.location.href);
    if (successMessage && url.searchParams.get("notice") === noticeCode) url.searchParams.delete("notice");
    if (errorMessage && url.searchParams.get("error") === errorCode) url.searchParams.delete("error");
    if (url.href !== window.location.href) window.history.replaceState(null, "", url);
  }, [errorCode, errorMessage, noticeCode, successMessage]);

  async function copyEmail() {
    const email = "";
    try {
      await navigator.clipboard.writeText(email);
      setNotice({ message: `이메일 주소가 복사되었습니다: ${email}`, isError: false });
    } catch { window.location.href = `mailto:${email}`; }
  }
  return <>
    <footer className="footer">
      <div className="footer-content"><div className="footer-left">Liquorseum&nbsp;|&nbsp;since&nbsp;2024.10.09</div>
        <div className="footer-right">
          <Link className="footer-correction-link" href={correctionHref}>Request&nbsp;for&nbsp;correction</Link>
          <button className="link-button" type="button" onClick={copyEmail}>Contact</button>
        </div>
      </div>
      <button type="button" className="scroll-to-top" aria-label="페이지 맨 위로" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} />
    </footer>
    <Notice message={notice?.message} isError={notice?.isError} />
  </>;
}
