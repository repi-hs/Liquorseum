import { database } from "@/lib/db";
import { isPhotoKey, readPhoto } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ key: string }> }) {
  const { key } = await context.params;
  if (!isPhotoKey(key)) return new Response(null, { status: 404 });
  try {
    const { rows } = await database().query(
      `SELECT CASE WHEN original_key=$1 THEN original_type ELSE 'image/webp' END AS content_type
       FROM item_photos WHERE original_key=$1 OR thumbnail_key=$1 OR detail_key=$1 LIMIT 1`, [key],
    );
    if (!rows.length) return new Response(null, { status: 404 });
    const bytes = await readPhoto(key);
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": rows[0].content_type,
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    } });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Response(null, { status: 404 });
    console.error("사진 조회 실패", (error as Error).name);
    return new Response(null, { status: 503 });
  }
}
