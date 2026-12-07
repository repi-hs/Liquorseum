import assert from "node:assert/strict";
import test from "node:test";
import { clientIpHeader, clientIpSignatureHeader, normalizeClientIp, signClientIp, verifiedClientIp } from "../src/lib/request-ip";

test("connection IP normalization keeps IPv4 and its mapped IPv6 form in one bucket", () => {
  for (const address of ["127.0.0.1", "::ffff:127.0.0.1", "::FFFF:7f00:1"]) {
    assert.equal(normalizeClientIp(address), "127.0.0.1");
  }
  assert.equal(normalizeClientIp("2001:0DB8:0:0:0:0:0:1"), "2001:db8::1");
  assert.notEqual(normalizeClientIp("127.0.0.1"), normalizeClientIp("127.0.0.2"));
  for (const address of ["", "unknown", "127.0.0.1, 127.0.0.2", "127.0.0.1:3000"]) {
    assert.throws(() => normalizeClientIp(address));
  }
});

test("only a connection address signed by the running server is accepted", () => {
  const key = "unit-test-only-key";
  const headers = new Headers({
    [clientIpHeader]: "127.0.0.1",
    [clientIpSignatureHeader]: signClientIp("127.0.0.1", key),
    "x-forwarded-for": "198.51.100.1",
  });
  assert.equal(verifiedClientIp(headers, key), "127.0.0.1");
  assert.throws(() => verifiedClientIp(headers, undefined));
  assert.throws(() => verifiedClientIp(headers, "other-process-key"));
  headers.set(clientIpHeader, "127.0.0.2");
  assert.throws(() => verifiedClientIp(headers, key));
  for (const signature of ["", "a", "z".repeat(64), "a".repeat(64)]) {
    headers.set(clientIpSignatureHeader, signature);
    assert.throws(() => verifiedClientIp(headers, key));
  }
  assert.throws(() => verifiedClientIp(new Headers({ "x-forwarded-for": "127.0.0.1" }), key));
});
