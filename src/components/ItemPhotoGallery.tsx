"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Photo } from "@/lib/types";

export function ItemPhotoGallery({ name, photos }: {
  name: string;
  photos: Pick<Photo, "id" | "thumbnailUrl" | "detailUrl">[];
}) {
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, photos.length - 1);
  const photo = photos[index];
  const hasMultiple = photos.length > 1;
  const thumbnails = useRef<HTMLDivElement>(null);
  const swipeStart = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const strip = thumbnails.current;
    const active = strip?.children.item(index);
    if (!strip || !active) return;
    const bounds = strip.getBoundingClientRect();
    const button = active.getBoundingClientRect();
    if (button.left < bounds.left) strip.scrollLeft += button.left - bounds.left;
    if (button.right > bounds.right) strip.scrollLeft += button.right - bounds.right;
  }, [index]);

  function step(direction: number) {
    setSelected(current => (Math.min(current, photos.length - 1) + direction + photos.length) % photos.length);
  }

  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    if (!hasMultiple || event.pointerType !== "touch" || !event.isPrimary) return;
    swipeStart.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>) {
    const start = swipeStart.current;
    if (!start || event.pointerId !== start.id) return;
    swipeStart.current = null;
    const distanceX = event.clientX - start.x;
    const distanceY = event.clientY - start.y;
    if (Math.abs(distanceX) >= 45 && Math.abs(distanceX) > Math.abs(distanceY) * 1.25) {
      step(distanceX < 0 ? 1 : -1);
    }
  }

  return <section className="photo-gallery" aria-label={`${name} 사진`}>
    <div className="photo-gallery-stage">
      <div className={hasMultiple ? "photo-box photo-box-swipe" : "photo-box"} onPointerDown={startSwipe}
        onPointerUp={finishSwipe} onPointerCancel={() => { swipeStart.current = null; }}>
        {photo ? <img src={photo.detailUrl} alt={name} width={1600} height={1600} draggable={false} />
          : <div className="no-image no-image-detail">No Image</div>}
      </div>
      {hasMultiple && <>
        <button type="button" className="photo-gallery-arrow photo-gallery-prev" aria-label="이전 사진" onClick={() => step(-1)} />
        <button type="button" className="photo-gallery-arrow photo-gallery-next" aria-label="다음 사진" onClick={() => step(1)} />
      </>}
    </div>
    {hasMultiple && <>
      <p className="photo-gallery-count" role="status"><span className="sr-only">사진 </span>{index + 1} / {photos.length}</p>
      <div className="photo-gallery-thumbnails" role="group" aria-label="사진 썸네일" ref={thumbnails}>
        {photos.map((entry, position) => <button key={entry.id} type="button" aria-label={`${position + 1}번 사진 보기`}
          aria-current={position === index ? "true" : undefined} onClick={() => setSelected(position)}>
          <img src={entry.thumbnailUrl} alt="" width={72} height={72} loading="lazy" />
        </button>)}
      </div>
    </>}
  </section>;
}
