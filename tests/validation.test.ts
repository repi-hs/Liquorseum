import assert from "node:assert/strict";
import test from "node:test";
import { validateItem, isItemId } from "../src/lib/validation";

function form(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  const values = {
    name: "테스트 미니어처", company: "테스트 회사", alcoholContent: "40.1250",
    volume: "50", remarks: "", category: "위스키", productionMethod: "싱글몰드 위스키",
    geographicalClassification: "스카치 위스키", bottleMaterial: "유리병", ...overrides,
  };
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

test("valid inputs trim surrounding whitespace and permit empty optional fields", () => {
  const result = validateItem(form({ name: "  테스트 미니어처  ", volume: "", remarks: "  " }));
  assert.deepEqual(result.errors, {});
  assert.equal(result.input.name, "테스트 미니어처");
  assert.equal(result.input.volume, null);
  assert.equal(result.input.remarks, "");
  assert.equal(result.input.alcoholContent, 40.125);
});

test("alcohol content accepts endpoints and rejects invalid numeric representations", () => {
  for (const value of ["0", "0.0001", "100", "100.0000", ".5", "40.", "+40", "1e1", "1e2", "1E-4", "1.23450e1"]) {
    assert.equal(validateItem(form({ alcoholContent: value })).errors.alcoholContent, undefined);
  }
  for (const value of ["", "-1", "100.0001", "40.12345", "NaN", "Infinity", "0x20", "1e3", "1e-5", "1e309", "1e-9999", "1.00000", "100.0000000000000001", "1e", "--1", "0e999999999999999999999"]) {
    assert.ok(validateItem(form({ alcoholContent: value })).errors.alcoholContent, value);
  }
});

test("accepted decimal and scientific forms retain the intended numeric value", () => {
  for (const [value, expected] of [[".5", 0.5], ["40.", 40], ["1e1", 10], ["1E-4", 0.0001], ["1.23450e1", 12.345]] as const) {
    assert.equal(validateItem(form({ alcoholContent: value })).input.alcoholContent, expected);
  }
});

test("volume requires an integer in the database range when supplied", () => {
  for (const value of ["0", "-10", "50.5", "1e2", "2147483648"]) {
    assert.ok(validateItem(form({ volume: value })).errors.volume, value);
  }
  assert.equal(validateItem(form({ volume: "2147483647" })).errors.volume, undefined);
});

test("required text and maximum text lengths produce field errors", () => {
  const result = validateItem(form({ name: " ", company: "x".repeat(101), remarks: "x".repeat(256) }));
  assert.deepEqual(Object.keys(result.errors).sort(), ["company", "name", "remarks"]);
  assert.equal(result.values.company.length, 101);
  assert.deepEqual(validateItem(form({ name: "x".repeat(100), company: "x".repeat(100), remarks: "x".repeat(255) })).errors, {});
});

test("forged classification fields are rejected by server validation", () => {
  for (const field of ["category", "productionMethod", "geographicalClassification", "bottleMaterial"]) {
    assert.ok(validateItem(form({ [field]: "unknown-option" })).errors[field], field);
  }
});

test("file values cannot replace required text fields", () => {
  const data = form();
  data.set("name", new File(["test"], "name.txt"));
  assert.ok(validateItem(data).errors.name);
});

test("item identifiers accept UUIDs and reject malformed routes", () => {
  assert.equal(isItemId("8b523b9a-0e8e-4e6d-9ca3-d78b0548e9ae"), true);
  for (const value of ["", "1", "../", "8b523b9a-0e8e-4e6d-9ca3-d78b0548e9ae-extra"]) {
    assert.equal(isItemId(value), false);
  }
});
