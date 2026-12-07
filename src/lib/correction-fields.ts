export const correctionFields = [
  { key: "name", label: "이름" },
  { key: "category", label: "대분류" },
  { key: "productionMethod", label: "제조방식" },
  { key: "geographicalClassification", label: "지리적 분류" },
  { key: "company", label: "회사" },
  { key: "alcoholContent", label: "도수" },
  { key: "bottleMaterial", label: "병 재질" },
  { key: "volume", label: "용량" },
  { key: "remarks", label: "비고" },
] as const;

export type CorrectionField = (typeof correctionFields)[number]["key"];
export type CorrectionStatus = "pending" | "applied" | "rejected";
export interface CorrectionFormState {
  error?: string;
  values?: Record<string, string>;
}

export const correctionLimits = { proposedValue: 255, reason: 1000, evidenceUrl: 2048, reviewNote: 1000 } as const;

export function correctionFieldLabel(field: CorrectionField): string {
  return correctionFields.find(({ key }) => key === field)?.label ?? field;
}

export function correctionComparisonValue(field: CorrectionField, proposed: string): string {
  if (field !== "alcoholContent" && field !== "volume") return proposed;

  const number = proposed.replace(field === "alcoholContent" ? /\s*%$/ : /\s*ml$/i, "");
  const parts = /^\+?(\d*)(?:\.(\d+))?$/.exec(number);
  if (!parts || (!parts[1] && !parts[2])) return proposed;
  const integer = parts[1].replace(/^0+/, "") || "0";
  const fraction = parts[2]?.replace(/0+$/, "");
  return fraction ? `${integer}.${fraction}` : integer;
}

export function matchesCorrectionValue(field: CorrectionField, proposed: string, current: string): boolean {
  return proposed === current || correctionComparisonValue(field, proposed) === current;
}

const statusLabels: Record<CorrectionStatus, string> = {
  pending: "접수",
  applied: "반영",
  rejected: "미반영",
};

export function correctionStatusLabel(status: CorrectionStatus): string {
  return statusLabels[status];
}
