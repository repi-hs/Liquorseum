import assert from "node:assert/strict";
import test from "node:test";
import { getNoticeMessage } from "../src/components/Notice";
import { maxTestItemCount } from "../src/lib/validation";

test("실험 항목 등록 결과가 불명확하면 확인된 건수와 마지막 한 건을 구분한다", () => {
  for (const confirmed of [0, 1, maxTestItemCount - 1]) {
    const message = getNoticeMessage("error", `test-unconfirmed-${confirmed}`);
    assert.ok(message.includes(`등록이 확인된 실험 항목은 ${confirmed}개`));
    assert.ok(message.includes("마지막으로 시도한 1개는 저장 여부를 확인할 수 없습니다."));
  }
  assert.equal(getNoticeMessage("error", `test-unconfirmed-${maxTestItemCount}`), "");
  assert.equal(getNoticeMessage("notice", "test-unconfirmed-1"), "");
});
