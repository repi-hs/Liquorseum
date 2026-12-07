import { bottleMaterialChoices, categoryChoices, geographicalChoices, productionMethodChoices } from "./choices";
import type { ItemInput, ItemPhotoOrder } from "./types";

export const additionLimits = { name: 100, description: 1000, evidenceUrl: 2048, reviewNote: 1000 } as const;
export const maxTestItemCount = 50;

export function textValue(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export function parseEvidenceUrl(value: string, maxLength: number) {
  if (value.length > maxLength || !/^https?:\/\//i.test(value) || /[\u0000-\u0020\u007f\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    if ((url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password &&
      url.href.length <= maxLength) return url.href;
  } catch {
  }
  return null;
}

export function selectedPhotos(form: FormData): File[] {
  return form.getAll("photos").filter((entry): entry is File => {
    if (!(entry instanceof File)) return false;
    // Busboy passes an empty filename as undefined, which React's server decoder turns into the File name "undefined".
    const emptyBrowserField = entry.size === 0 && entry.name === "";
    const emptyReactField = entry.size === 0 && entry.name === "undefined" && entry.type === "application/octet-stream";
    return !emptyBrowserField && !emptyReactField;
  });
}

export function parseItemPhotoOrder(value: FormDataEntryValue, uploadCount: number): ItemPhotoOrder | null {
  if (typeof value !== "string") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;

  const order: ItemPhotoOrder = [];
  const existingIds = new Set<string>();
  let uploads = 0;
  for (const entry of parsed) {
    if (entry === null) {
      uploads++;
      order.push(null);
      continue;
    }
    if (typeof entry !== "string" || !isItemId(entry)) return null;
    const id = entry.toLowerCase();
    if (existingIds.has(id)) return null;
    existingIds.add(id);
    order.push(id);
  }
  return uploads === uploadCount ? order : null;
}

export function safeReturnTo(value: unknown): string {
  const memberPath = safeMemberReturnTo(value);
  if (memberPath !== "/") return memberPath;
  if (value === "/items/new" || value === "/admin/corrections" || value === "/admin/additions") return value;
  if (typeof value !== "string") return "/";
  const match = /^\/items\/([0-9a-f-]+)\/edit$/.exec(value);
  return match && isItemId(match[1]) ? `/items/${match[1]}/edit` : "/";
}

export function safeMemberReturnTo(value: unknown): string {
  if (value === "/collection" || value === "/wishlist" || value === "/corrections" ||
    value === "/additions" || value === "/additions/new") return value;
  if (typeof value !== "string") return "/";
  const match = /^\/items\/([0-9a-fA-F-]+)(\/correction)?$/.exec(value);
  return match && isItemId(match[1]) ? `/items/${match[1].toLowerCase()}${match[2] ?? ""}` : "/";
}

export const signupUsernamePattern = /^[A-Za-z0-9_]{3,30}$/;

export function validateSignup(form: FormData) {
  const username = typeof form.get("username") === "string" ? String(form.get("username")).trim() : "";
  const password = typeof form.get("password") === "string" ? String(form.get("password")) : "";
  const passwordConfirm = form.get("passwordConfirm");
  const errors: Record<string, string> = {};

  if (!signupUsernamePattern.test(username)) {
    errors.username = "아이디는 영문, 숫자, 밑줄(_)로 3~30자 입력해 주세요.";
  }
  if (password.length < 12 || new TextEncoder().encode(password).length > 72) {
    errors.password = "비밀번호는 12자 이상, UTF-8 72바이트 이하로 입력해 주세요.";
  }
  if (password !== passwordConfirm) {
    errors.passwordConfirm = "비밀번호가 일치하지 않습니다.";
  }
  return { username, password, errors };
}

export function validateItem(form: FormData): {
  input: ItemInput;
  errors: Record<string, string>;
  values: Record<string, string>;
} {
  const errors: Record<string, string> = {};
  const values: Record<string, string> = {};
  const fields = ["name", "company", "alcoholContent", "volume", "remarks", "category", "productionMethod", "geographicalClassification", "bottleMaterial"];
  for (const field of fields) {
    values[field] = typeof form.get(field) === "string" ? String(form.get(field)).trim() : "";
  }
  for (const field of ["name", "company"]) {
    if (!values[field]) errors[field] = "필수 항목입니다.";
    else if (values[field].length > 100) errors[field] = "100자 이하로 입력해 주세요.";
  }
  if (values.remarks.length > 255) errors.remarks = "255자 이하로 입력해 주세요.";
  const alcohol = Number(values.alcoholContent);
  const alcoholParts = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:[eE]([+-]?\d+))?$/.exec(values.alcoholContent);
  const exponent = Number(alcoholParts?.[2] || 0);
  const fractionLength = alcoholParts?.[1].split(".")[1]?.length || 0;
  // Count decimal places before Number rounding can hide excess precision.
  const decimalPlaces = Math.max(0, fractionLength - exponent);
  if (!alcoholParts || !Number.isSafeInteger(exponent) || !Number.isFinite(alcohol) || decimalPlaces > 4 || alcohol < 0 || alcohol > 100) {
    errors.alcoholContent = "0~100 사이의 도수를 소수점 4자리 이내로 입력해 주세요.";
  }
  const volume = values.volume ? Number(values.volume) : null;
  if (volume !== null && (!/^\d+$/.test(values.volume) || volume < 1 || volume > 2147483647)) {
    errors.volume = "용량은 1~2147483647 사이의 정수로 입력해 주세요.";
  }
  const options = {
    category: categoryChoices,
    productionMethod: productionMethodChoices,
    geographicalClassification: geographicalChoices,
    bottleMaterial: bottleMaterialChoices,
  };
  for (const [field, choices] of Object.entries(options)) {
    if (!choices.some(([value]) => value === values[field])) errors[field] = "목록에서 항목을 선택해 주세요.";
  }
  return {
    input: {
      name: values.name, company: values.company, alcoholContent: alcohol, volume,
      remarks: values.remarks, category: values.category, productionMethod: values.productionMethod,
      geographicalClassification: values.geographicalClassification, bottleMaterial: values.bottleMaterial,
    },
    errors,
    values,
  };
}

export function isItemId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}
