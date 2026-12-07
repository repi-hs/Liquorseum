"use client";
import Link from "next/link";
import { useActionState, useEffect } from "react";
import { setCollectionAction, setWishAction } from "@/app/collection-wish-actions";
import type { ItemToggleState } from "@/lib/types";

export function DetailButtons({ itemId, isLoggedIn, isCollected, isWished }: {
  itemId: string; isLoggedIn: boolean; isCollected: boolean; isWished: boolean;
}) {
  return <div className="btn-area">
    <button className="icon-btn" type="button" aria-label="이전 페이지로" onClick={() => {
      if (window.history.length > 1) window.history.back(); else window.location.assign("/");
    }}><img src="/brand/back.png" alt="" width={100} height={100} /></button>
    <DetailToggle itemId={itemId} isLoggedIn={isLoggedIn} active={isWished}
      field="wished" label="찜" image="wish" className="wish-button" mutate={setWishAction} />
    <DetailToggle itemId={itemId} isLoggedIn={isLoggedIn} active={isCollected}
      field="collected" label="소장" image="collect" className="collection-button" mutate={setCollectionAction} />
  </div>;
}

function DetailToggle<Notice extends string>({ itemId, isLoggedIn, active, field, label, image, className, mutate }: {
  itemId: string; isLoggedIn: boolean; active: boolean; field: string; label: string; image: string; className: string;
  mutate: (previous: ItemToggleState<Notice>, form: FormData) => Promise<ItemToggleState<Notice>>;
}) {
  const [state, action, pending] = useActionState(mutate, {});

  useEffect(() => {
    if (!state.notice) return;
    const url = new URL(window.location.href);
    url.searchParams.set("notice", state.notice);
    window.history.replaceState(null, "", url);
  }, [state]);

  const icon = <img src={`/brand/${image}.png`} alt="" width={100} height={100} />;
  return <div className="collection-control">
    {isLoggedIn ? <form action={action}>
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name={field} value={active ? "0" : "1"} />
      <button className={`icon-btn ${className}`} disabled={pending} aria-busy={pending}
        aria-label={`${label} ${active ? "해제" : "등록"}`} aria-pressed={active}>{icon}</button>
    </form> : <Link className={`icon-btn ${className}`} href={`/login?returnTo=${encodeURIComponent(`/items/${itemId}`)}`} aria-label={`로그인 후 ${label} 등록`}>
      {icon}
    </Link>}
    {state.error && <p className="field-error" role="alert">{state.error}</p>}
  </div>;
}
