"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type ChangeEvent, type SubmitEvent } from "react";
import type { Item, ItemFormState, ItemPhotoOrder } from "@/lib/types";
import { approveAdditionAction, createItemAction, updateItemAction, deleteItemAction } from "@/app/catalog-actions";
import { categoryChoices, productionMethodChoices, geographicalChoices, bottleMaterialChoices } from "@/lib/choices";

type DraftPhoto = { id: string; url: string; file?: File };
const editFormId = "edit-item-form";

export function ItemForm({ item: initialItem, addition }: {
  item?: Item & { editVersion: string };
  addition?: { id: string; name: string; description: string; evidenceUrl: string | null };
}) {
  const [item] = useState(initialItem);
  const save = item ? updateItemAction : addition ? approveAdditionAction : createItemAction;
  const [state, action, pending] = useActionState<ItemFormState, FormData>(save, {});
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<DraftPhoto[]>(() => item?.photos.map(photo => ({ id: photo.id, url: photo.thumbnailUrl })) ?? []);
  const [representativeId, setRepresentativeId] = useState(item?.photos[0]?.id);
  const representative = photos.find(photo => photo.id === representativeId) ?? photos[0];
  const previewUrls = useRef(new Set<string>());
  useEffect(() => {
    const urls = previewUrls.current;
    return () => { for (const url of urls) URL.revokeObjectURL(url); };
  }, []);
  const inputs = [
    { name: "name", label: "이름", required: true, maxLength: 100 },
    { name: "company", label: "증류소/회사", required: true, maxLength: 100 },
    { name: "alcoholContent", label: "알코올 도수 (%)", required: true, type: "number", min: 0, max: 100, step: "0.0001" },
    { name: "remarks", label: "비고", maxLength: 255 },
    { name: "volume", label: "용량 (ml)", type: "number", min: 1, step: "1" },
  ];
  const selects = [
    { name: "category", label: "대분류", choices: categoryChoices },
    { name: "productionMethod", label: "제조방식", choices: productionMethodChoices },
    { name: "geographicalClassification", label: "지리적 분류", choices: geographicalChoices },
    { name: "bottleMaterial", label: "병 재질", choices: bottleMaterialChoices },
  ];
  function value(name: string) {
    if (state.values?.[name] !== undefined) return state.values[name];
    if (addition && name === "name") return addition.name;
    const initial = item?.[name as keyof Item];
    if (name === "alcoholContent" && typeof initial === "number") return initial.toFixed(4);
    return typeof initial === "string" || typeof initial === "number" ? String(initial) : "";
  }

  function updatePreview({ target }: ChangeEvent<HTMLFormElement>) {
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    if (target.type === "file") return;
    const { name, value } = target;
    setDraftValues(current => ({ ...current, [name]: value }));
  }

  function addPhotos({ currentTarget }: ChangeEvent<HTMLInputElement>) {
    const added = Array.from(currentTarget.files ?? [], file => {
      const url = URL.createObjectURL(file);
      previewUrls.current.add(url);
      return { id: url, url, file };
    });
    currentTarget.value = "";
    if (added.length) setPhotos(current => [...current, ...added]);
  }

  function removePhoto(photo: DraftPhoto) {
    if (photo.file) {
      URL.revokeObjectURL(photo.url);
      previewUrls.current.delete(photo.url);
    }
    setPhotos(current => current.filter(entry => entry.id !== photo.id));
  }

  function submitItem(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    data.delete("photos");
    const ordered = representative ? [representative, ...photos.filter(photo => photo.id !== representative.id)] : [];
    const photoOrder: ItemPhotoOrder = ordered.map(photo => {
      if (!photo.file) return photo.id;
      data.append("photos", photo.file);
      return null;
    });
    if (item && (photoOrder.length !== item.photos.length || photoOrder.some((id, index) => id !== item.photos[index].id))) {
      data.set("photoOrder", JSON.stringify(photoOrder));
    }
    startTransition(() => action(data));
  }

  const form = <div className="form-container"><h1>{item ? "미니어처 수정" : addition ? "추가 요청 검토 및 등록" : "새 미니어처 추가"}</h1>
    {addition && <section className="correction-card correction-intro">
      <h2>회원이 요청한 미니어처</h2>
      <dl className="correction-values">
        <div><dt>이름</dt><dd>{addition.name}</dd></div>
        <div><dt>특징</dt><dd>{addition.description}</dd></div>
        {addition.evidenceUrl && <div><dt>참고 링크</dt><dd><a className="correction-text-link" href={addition.evidenceUrl} target="_blank" rel="noopener noreferrer">{addition.evidenceUrl}</a></dd></div>}
      </dl>
    </section>}
    <form id={item ? editFormId : undefined} action={action} noValidate
      onChange={updatePreview} onSubmit={submitItem} onReset={event => event.preventDefault()}>
      {addition && <input type="hidden" name="requestId" value={addition.id} />}
      {item && <>
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="editVersion" value={state.editVersion ?? item.editVersion} />
      </>}
      {state.error && <p className="form-errors" role="alert">{state.error}</p>}
      {item && state.openLatest && <a className="latest-edit-link" href={`/items/${item.id}/edit`} target="_blank" rel="noopener">최신 내용 보기<span className="sr-only"> (새 탭)</span></a>}
      <div className="form-grid">
        {inputs.map(({ name, label, ...props }) => <div className="form-field" key={name}>
          <label htmlFor={name}>{label}</label><input {...props} id={name} name={name} defaultValue={value(name)} aria-invalid={!!state.errors?.[name]} aria-describedby={state.errors?.[name] ? `${name}-error` : undefined} />
          {state.errors?.[name] && <p id={`${name}-error`} className="field-error" role="alert">{state.errors[name]}</p>}
        </div>)}
        {selects.map(({ name, label, choices }) => <div className="form-field" key={name}>
          <label htmlFor={name}>{label}</label><select className="site-select" name={name} id={name} required defaultValue={value(name)} aria-invalid={!!state.errors?.[name]} aria-describedby={state.errors?.[name] ? `${name}-error` : undefined}>
            <option value="">---------</option>{choices.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>{state.errors?.[name] && <p id={`${name}-error`} className="field-error" role="alert">{state.errors[name]}</p>}
        </div>)}
        <div className="form-field form-field-wide">
          <input type="file" className="sr-only photo-file-input" id="photos" name="photos" accept="image/jpeg,image/png,image/webp" multiple
            onChange={addPhotos} disabled={pending} aria-invalid={!!state.errors?.photos} aria-describedby={state.errors?.photos ? "photos-error" : undefined} />
          <label htmlFor="photos" className="photo-picker">사진 추가</label>
          {state.errors?.photos && <p className="field-error" id="photos-error" role="alert">{state.errors.photos}</p>}
          {photos.length > 0 && <ul className="photo-draft-list" aria-label="등록할 사진">
            {photos.map((photo, index) => {
              const isRepresentative = photo.id === representative?.id;
              return <li className="photo-draft" key={photo.id}>
                <div className="photo-draft-image">
                  <img src={photo.url} alt={`${index + 1}번 사진 미리보기`} width={144} height={144} />
                  <button type="button" className="photo-remove" aria-label={`${index + 1}번 사진 삭제`}
                    disabled={pending} onClick={() => removePhoto(photo)}>×</button>
                </div>
                <button type="button" className="photo-representative" aria-label={`${index + 1}번 사진 대표 지정`} aria-pressed={isRepresentative}
                  disabled={pending} onClick={() => setRepresentativeId(photo.id)}>{isRepresentative ? "대표 사진" : "대표로 지정"}</button>
              </li>;
            })}
          </ul>}
        </div>
      </div>
      {!item && <button className="primary-button" disabled={pending}>{pending ? "저장 중..." : addition ? "도감에 등록하고 요청 승인" : "미니어처 추가"}</button>}
    </form>
    {item && <div className="item-form-actions">
      <button type="submit" form={editFormId} className="primary-button" disabled={pending || state.openLatest}>{pending ? "저장 중..." : "수정 완료"}</button>
      <form action={deleteItemAction} onSubmit={event => { if (!window.confirm("해당 미니어처를 삭제하시겠습니까?")) event.preventDefault(); }}>
        <input type="hidden" name="id" value={item.id} />
        <button type="submit" className="danger-button" disabled={pending}>해당 미니어처 삭제</button>
      </form>
    </div>}
  </div>;

  return <div className="item-edit-layout">
    <ItemPreview imageUrl={representative?.url} value={name => draftValues[name] ?? value(name)} />
    {form}
  </div>;
}

function ItemPreview({ imageUrl, value }: { imageUrl?: string; value: (name: string) => string }) {
  const [failedImageUrl, setFailedImageUrl] = useState<string>();
  const name = value("name") || "이름 없음";
  const alcohol = value("alcoholContent");
  const volume = value("volume");
  const remarks = value("remarks");
  const details = [
    ["증류소/회사", value("company")],
    ["알코올 도수", alcohol ? `${Number(alcohol)}%` : ""],
    ["대분류", value("category")],
    ["제조방식", value("productionMethod")],
    ["지리적 분류", value("geographicalClassification")],
    ["병 재질", value("bottleMaterial")],
    ...(volume ? [["용량", `${volume}ml`]] : []),
    ...(remarks ? [["비고", remarks]] : []),
  ];

  return <aside className="item-preview" aria-label="미리보기">
    <p className="item-preview-label">미리보기</p>
    <div className="item-preview-photo">
      {imageUrl && imageUrl !== failedImageUrl
        ? <img key={imageUrl} src={imageUrl} alt={name} width={512} height={512} onError={() => setFailedImageUrl(imageUrl)} />
        : <div className="no-image">{imageUrl ? "사진을 미리 볼 수 없습니다." : "No Image"}</div>}
    </div>
    <h2>{name}</h2>
    <dl>{details.map(([label, content]) => <div key={label}><dt>{label}</dt><dd>{content || "—"}</dd></div>)}</dl>
  </aside>;
}
