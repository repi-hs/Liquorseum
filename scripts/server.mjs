import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import next from "next";
import { clientIpHeader, clientIpSignatureHeader, normalizeClientIp, signClientIp } from "../src/lib/request-ip.ts";

const { values } = parseArgs({ options: {
  dev: { type: "boolean", default: false },
  port: { type: "string", default: process.env.PORT || "3000" },
  hostname: { type: "string", default: "127.0.0.1" },
} });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("올바른 서버 포트를 지정하세요.");
process.env.NODE_ENV = values.dev ? "development" : "production";
const requestIpKey = randomBytes(32).toString("hex");
process.env.LIQUORSEUM_REQUEST_IP_KEY = requestIpKey;
const app = next({ dev: values.dev, hostname: values.hostname, port });
await app.prepare();
const handle = app.getRequestHandler();
const server = createServer(async (req, res) => {
  try {
    const address = normalizeClientIp(req.socket.remoteAddress || "");
    // Replace even attacker-supplied copies before Next.js handles the request.
    req.headers[clientIpHeader] = address;
    req.headers[clientIpSignatureHeader] = signClientIp(address, requestIpKey);
    await handle(req, res);
  } catch (error) {
    console.error("요청 처리 실패", error.name);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("요청을 처리할 수 없습니다.");
  }
});
server.on("error", error => {
  console.error("서버 시작 실패", error.code);
  process.exit(1);
});
server.listen(port, values.hostname, () => {
  console.log(`Liquorseum ready at http://${values.hostname}:${port}`);
});
