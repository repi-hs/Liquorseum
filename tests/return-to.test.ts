import assert from "node:assert/strict";
import test from "node:test";
import { safeMemberReturnTo, safeReturnTo } from "../src/lib/validation";

test("로그인 후 신규 항목 등록·수정 화면으로 복귀한다", () => {
  const editPath = "/items/123e4567-e89b-42d3-a456-426614174000/edit";
  assert.equal(safeReturnTo("/items/new"), "/items/new");
  assert.equal(safeReturnTo(editPath), editPath);
});

test("로그인 후 마이페이지 목록과 유효한 상세 화면으로 복귀한다", () => {
  const detailPath = "/items/123e4567-e89b-42d3-a456-426614174000";
  assert.equal(safeReturnTo("/collection"), "/collection");
  assert.equal(safeReturnTo("/wishlist"), "/wishlist");
  assert.equal(safeReturnTo(detailPath), detailPath);
  assert.equal(safeMemberReturnTo("/collection"), "/collection");
  assert.equal(safeMemberReturnTo("/wishlist"), "/wishlist");
  assert.equal(safeMemberReturnTo(detailPath), detailPath);
  assert.equal(safeMemberReturnTo("/items/new"), "/");
  assert.equal(safeMemberReturnTo(`${detailPath}/edit`), "/");
});

test("정정 요청 화면은 회원과 관리자 역할에 맞게 로그인 후 복귀한다", () => {
  const requestPath = "/items/123e4567-e89b-42d3-a456-426614174000/correction";
  assert.equal(safeMemberReturnTo(requestPath), requestPath);
  assert.equal(safeReturnTo(requestPath), requestPath);
  assert.equal(safeMemberReturnTo("/items/123E4567-E89B-42D3-A456-426614174000/correction"), requestPath);
  assert.equal(safeMemberReturnTo("/corrections"), "/corrections");
  assert.equal(safeReturnTo("/admin/corrections"), "/admin/corrections");
  assert.equal(safeMemberReturnTo("/admin/corrections"), "/");
  assert.equal(safeMemberReturnTo(`${requestPath}?returnTo=//example.com`), "/");
});

test("추가 요청 작성과 내 목록은 회원이, 검토 목록은 관리자가 로그인 후 복귀한다", () => {
  for (const path of ["/additions/new", "/additions"]) {
    assert.equal(safeMemberReturnTo(path), path);
    assert.equal(safeReturnTo(path), path);
  }
  assert.equal(safeMemberReturnTo("/admin/additions"), "/");
  assert.equal(safeReturnTo("/admin/additions"), "/admin/additions");
});

test("허용한 로컬 경로 외 로그인 복귀 대상은 홈으로 제한한다", () => {
  for (const target of [
    undefined, null, ["/items/new"], "https://example.com", "//example.com",
    "/\\example.com", "/%2fexample.com", "/items/new?next=https://example.com",
    "/items/new/../..//example.com", "/items/not-a-uuid/edit", "javascript:alert(1)",
    "/items/not-a-uuid", "/collection?userId=other", "/collection/../admin", "/collection//example.com",
    "/wishlist?userId=other", "/wishlist/../admin", "/wishlist//example.com",
  ]) {
    assert.equal(safeReturnTo(target), "/");
    assert.equal(safeMemberReturnTo(target), "/");
  }
});
