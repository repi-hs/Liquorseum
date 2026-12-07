import { maxTestItemCount } from "@/lib/validation";

const notices: Record<string, string> = {
  created: "미니어처를 추가했습니다.",
  updated: "미니어처 정보를 수정했습니다.",
  deleted: "미니어처를 삭제했습니다.",
  "test-created": "실험 항목을 추가했습니다.",
  "all-deleted": "모든 미니어처 데이터를 삭제했습니다.",
  "logged-in": "로그인했습니다.",
  "logged-out": "로그아웃했습니다.",
  "signed-up": "회원가입이 완료되었습니다. 로그인해 주세요.",
  collected: "내 소장품에 등록했습니다.",
  "collection-removed": "소장 등록을 해제했습니다.",
  wished: "찜 목록에 추가했습니다.",
  "wish-removed": "찜을 해제했습니다.",
};
const errors: Record<string, string> = {
  forbidden: "관리자만 이용할 수 있는 기능입니다.",
  "delete-failed": "삭제 중 오류가 발생했습니다. 다시 시도해 주세요.",
  "test-failed": "실험 항목 생성 중 오류가 발생했습니다. 목록을 확인해 주세요.",
  "test-count-invalid": `실험 항목 개수는 1~${maxTestItemCount} 사이의 정수로 입력해 주세요.`,
  "confirmation-invalid": "전체 삭제 확인 문구가 일치하지 않습니다.",
};

export function getNoticeMessage(type: "notice" | "error", code: string | null): string {
  const unconfirmed = /^test-unconfirmed-(\d+)$/.exec(code ?? "");
  if (type === "error" && unconfirmed && Number(unconfirmed[1]) < maxTestItemCount) {
    return `등록이 확인된 실험 항목은 ${Number(unconfirmed[1])}개입니다. 마지막으로 시도한 1개는 저장 여부를 확인할 수 없습니다. 다시 추가하기 전에 도감을 확인해 주세요.`;
  }
  const batch = /^(test-created|test-stopped)-(\d+)$/.exec(code ?? "");
  if (batch && Number(batch[2]) >= 1 && Number(batch[2]) <= maxTestItemCount) {
    if (type === "notice" && batch[1] === "test-created") return `실험 항목 ${batch[2]}개를 추가했습니다.`;
    if (type === "error" && batch[1] === "test-stopped") return `${batch[2]}개 추가 후 생성이 중단됐습니다. 목록을 확인해 주세요.`;
  }
  const messages = type === "error" ? errors : notices;
  return code && Object.hasOwn(messages, code) ? messages[code] : "";
}

export function Notice({ message, isError }: { message?: string; isError?: boolean }) {
  return <div id="toast" className={message ? "show" : ""} role={isError ? "alert" : "status"}>{message}</div>;
}
