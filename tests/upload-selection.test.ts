import assert from "node:assert/strict";
import test from "node:test";
import { parseItemPhotoOrder, selectedPhotos } from "../src/lib/validation";

function form(file?: File) {
  const data = new FormData();
  if (file) data.append("photos", file);
  return data;
}

test("unselected browser and React multipart files are omitted", () => {
  assert.deepEqual(selectedPhotos(form()), []);
  assert.deepEqual(selectedPhotos(form(new File([], "", { type: "application/octet-stream" }))), []);
  assert.deepEqual(selectedPhotos(form(new File([], "undefined", { type: "application/octet-stream" }))), []);
});

test("selected zero-byte images and nonempty files remain subject to image validation", () => {
  for (const file of [
    new File([], "empty.png", { type: "image/png" }),
    new File([], "undefined", { type: "image/png" }),
    new File(["bad"], "undefined", { type: "application/octet-stream" }),
    new File([], "blob", { type: "application/octet-stream" }),
  ]) {
    const files = selectedPhotos(form(file));
    assert.equal(files.length, 1);
    assert.equal(files[0].name, file.name);
  }
});

test("photo order must account for every upload and cannot repeat an existing photo", () => {
  const photo = "50a606df-01ce-4c06-b16f-cfbdab351899";
  assert.deepEqual(parseItemPhotoOrder(JSON.stringify([null, photo.toUpperCase()]), 1), [null, photo]);
  assert.deepEqual(parseItemPhotoOrder("[]", 0), []);
  assert.equal(parseItemPhotoOrder("[]", 1), null);
  assert.equal(parseItemPhotoOrder("[null,null]", 1), null);
  assert.equal(parseItemPhotoOrder(JSON.stringify([photo, photo.toUpperCase()]), 0), null);
  assert.equal(parseItemPhotoOrder("[34]", 0), null);
});
