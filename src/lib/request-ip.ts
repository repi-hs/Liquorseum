import { createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

export const clientIpHeader = "x-liquorseum-client-ip";
export const clientIpSignatureHeader = "x-liquorseum-client-ip-signature";

export function normalizeClientIp(address: string): string {
  const version = isIP(address);
  if (version === 4) return address;
  if (version !== 6) throw new Error("접속 IP를 확인할 수 없습니다.");
  const normalized = new URL(`http://[${address}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(normalized);
  if (!mapped) return normalized;
  const high = parseInt(mapped[1], 16);
  const low = parseInt(mapped[2], 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

export function signClientIp(address: string, key: string): string {
  return createHmac("sha256", key).update(address).digest("hex");
}

export function verifiedClientIp(requestHeaders: Headers, key: string | undefined): string {
  const address = requestHeaders.get(clientIpHeader);
  const signature = requestHeaders.get(clientIpSignatureHeader);
  if (!key || !address || !signature || !/^[0-9a-f]{64}$/.test(signature)) {
    throw new Error("검증된 접속 IP가 없습니다. npm run dev 또는 npm start로 서버를 실행하세요.");
  }
  const expected = Buffer.from(signClientIp(address, key), "hex");
  if (!timingSafeEqual(Buffer.from(signature, "hex"), expected)) {
    throw new Error("접속 IP 서명을 확인할 수 없습니다.");
  }
  return normalizeClientIp(address);
}
