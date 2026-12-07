import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";
import { cleanupPhotos, isPhotoKey, PhotoValidationError, preparePhotos, readPhoto } from "../src/lib/storage";

async function withUploads(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "liquorseum-storage-test-"));
  const previous = process.env.UPLOAD_DIR;
  process.env.UPLOAD_DIR = directory;
  try {
    await run(directory);
  } finally {
    if (previous === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previous;
    assert.ok(directory.startsWith(path.join(os.tmpdir(), "liquorseum-storage-test-")));
    await rm(directory, { recursive: true });
  }
}

async function png() {
  return sharp({ create: { width: 2048, height: 1024, channels: 3, background: "#ddccbb" } }).png().toBuffer();
}

test("photo preparation preserves the original and generates bounded variants", async () => {
  await withUploads(async directory => {
    const source = await png();
    const photos = await preparePhotos([new File([new Uint8Array(source)], "../original.png", { type: "image/png" })]);
    assert.equal(photos.length, 1);
    const photo = photos[0];
    assert.ok(isPhotoKey(photo.originalKey));
    assert.deepEqual(await readPhoto(photo.originalKey), source);
    const thumbnail = await sharp(await readFile(path.join(directory, photo.thumbnailKey))).metadata();
    const detail = await sharp(await readFile(path.join(directory, photo.detailKey))).metadata();
    assert.deepEqual([thumbnail.format, thumbnail.width, thumbnail.height], ["webp", 512, 256]);
    assert.deepEqual([detail.format, detail.width, detail.height], ["webp", 1600, 800]);
    await cleanupPhotos(photos);
    assert.deepEqual(await readdir(directory), []);
    await cleanupPhotos(photos);
  });
});

test("a bad second image removes all files prepared for the first image", async () => {
  await withUploads(async directory => {
    const source = await png();
    const good = new File([new Uint8Array(source)], "good.png", { type: "image/png" });
    const bad = new File(["not an image"], "bad.png", { type: "image/png" });
    await assert.rejects(preparePhotos([good, bad]), PhotoValidationError);
    assert.deepEqual(await readdir(directory), []);
  });
});

test("image validation rejects unsupported types, forged MIME and oversized files", async () => {
  await withUploads(async directory => {
    const source = await png();
    for (const file of [
      new File(["GIF89a"], "image.gif", { type: "image/gif" }),
      new File([new Uint8Array(source)], "image.jpg", { type: "image/jpeg" }),
      new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }),
    ]) {
      await assert.rejects(preparePhotos([file]), PhotoValidationError);
    }
    assert.deepEqual(await readdir(directory), []);
  });
});

test("photo readers reject paths outside the upload filename format", async () => {
  for (const value of ["../.env.local", "subfolder/photo.png", "C:\\Windows\\win.ini", "photo.png"]) {
    assert.equal(isPhotoKey(value), false);
    await assert.rejects(readPhoto(value), /Invalid photo key/);
  }
});
