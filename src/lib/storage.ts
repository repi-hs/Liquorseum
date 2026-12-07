import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

export interface PreparedPhoto {
  id: string;
  originalKey: string;
  thumbnailKey: string;
  detailKey: string;
  originalType: string;
}

export class PhotoValidationError extends Error {}

function directory(): string {
  // Uploads are created at runtime, so exclude them from build-time file tracing.
  return path.resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR || ".data/uploads");
}

export function isPhotoKey(key: string): boolean {
  return /^[0-9a-f-]{36}-(original\.(jpg|png|webp)|thumbnail\.webp|detail\.webp)$/.test(key);
}

export async function readPhoto(key: string): Promise<Buffer> {
  if (!isPhotoKey(key)) throw new Error("Invalid photo key");
  return readFile(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ directory(), key));
}

export async function cleanupPhotos(photos: PreparedPhoto[]): Promise<void> {
  for (const photo of photos) {
    for (const key of [photo.originalKey, photo.thumbnailKey, photo.detailKey]) {
      try {
        await unlink(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ directory(), key));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          console.error("사진 파일 정리 실패", key, (error as NodeJS.ErrnoException).code);
        }
      }
    }
  }
}

export async function preparePhotos(files: File[]): Promise<PreparedPhoto[]> {
  const prepared: PreparedPhoto[] = [];
  try {
    await mkdir(/* turbopackIgnore: true */ directory(), { recursive: true });
    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) throw new PhotoValidationError("사진 한 장의 크기는 10MiB 이하여야 합니다.");
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        throw new PhotoValidationError("JPEG, PNG, WebP 사진만 업로드할 수 있습니다.");
      }
      const source = Buffer.from(await file.arrayBuffer());
      let thumbnail: Buffer;
      let detail: Buffer;
      let format: string;
      try {
        const image = sharp(source, { failOn: "warning" });
        const metadata = await image.metadata();
        format = metadata.format || "";
        const formats: Record<string, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
        if (formats[format] !== file.type) throw new Error("Unsupported image");
        thumbnail = await image.clone().rotate().resize(512, 512, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
        detail = await image.clone().rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
      } catch {
        throw new PhotoValidationError("정상적인 JPEG, PNG, WebP 이미지인지 확인해 주세요.");
      }
      const id = randomUUID();
      const photo = {
        id,
        originalKey: `${id}-original.${format === "jpeg" ? "jpg" : format}`,
        thumbnailKey: `${id}-thumbnail.webp`,
        detailKey: `${id}-detail.webp`,
        originalType: file.type,
      };
      prepared.push(photo);
      await writeFile(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ directory(), photo.originalKey), source, { flag: "wx" });
      await writeFile(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ directory(), photo.thumbnailKey), thumbnail, { flag: "wx" });
      await writeFile(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ directory(), photo.detailKey), detail, { flag: "wx" });
    }
    return prepared;
  } catch (error) {
    await cleanupPhotos(prepared);
    throw error;
  }
}
