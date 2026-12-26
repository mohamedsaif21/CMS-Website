
import assert from "node:assert/strict";
import { getLoginClientIdentifier } from "../src/lib/client-ip";

const originalMode = process.env.AUTH_RATE_LIMIT_MODE;
const originalHeader = process.env.AUTH_TRUSTED_IP_HEADER;

const SHARED = "shared-login-client";

let passed = 0;

function test(name: string, run: () => void) {
  run();
  passed++;
  console.log(`PASS: ${name}`);
}

try {
  process.env.AUTH_RATE_LIMIT_MODE = "shared";

  test("Shared mode ignores IP headers", () => {
    assert.equal(
      getLoginClientIdentifier({
        "x-forwarded-for": "192.0.2.10",
      }),
      SHARED
    );
  });

  delete process.env.AUTH_RATE_LIMIT_MODE;

  test("Default mode is shared", () => {
    assert.equal(
      getLoginClientIdentifier({}),
      SHARED
    );
  });

  process.env.AUTH_RATE_LIMIT_MODE = "trusted-proxy";
  process.env.AUTH_TRUSTED_IP_HEADER = "x-test-client-ip";

  test("Valid IPv4 address", () => {
    assert.equal(
      getLoginClientIdentifier({
        "x-test-client-ip": "192.0.2.10",
      }),
      "192.0.2.10"
    );
  });

  test("Valid IPv6 address", () => {
    assert.equal(
      getLoginClientIdentifier({
        "x-test-client-ip": "2001:db8::1",
      }),
      "2001:db8::1"
    );
  });

  test("Missing trusted header", () => {
    assert.equal(
      getLoginClientIdentifier({}),
      SHARED
    );
  });

  test("Invalid IP address", () => {
    assert.equal(
      getLoginClientIdentifier({
        "x-test-client-ip": "invalid-ip",
      }),
      SHARED
    );
  });

  test("Multiple IP addresses rejected", () => {
    assert.equal(
      getLoginClientIdentifier({
        "x-test-client-ip": "192.0.2.10, 192.0.2.20",
      }),
      SHARED
    );
  });

  test("Array header rejected", () => {
    assert.equal(
      getLoginClientIdentifier({
        "x-test-client-ip": ["192.0.2.10"],
      }),
      SHARED
    );
  });

  test("Untrusted forwarded header ignored", () => {
    assert.equal(
      getLoginClientIdentifier({
        "x-forwarded-for": "192.0.2.10",
      }),
      SHARED
    );
  });

  delete process.env.AUTH_TRUSTED_IP_HEADER;

  test("Missing trusted header configuration", () => {
    assert.throws(
      () => getLoginClientIdentifier({}),
      /Trusted IP header is not configured/
    );
  });

  process.env.AUTH_RATE_LIMIT_MODE = "invalid-mode";

  test("Unsupported mode rejected", () => {
    assert.throws(
      () => getLoginClientIdentifier({}),
      /Invalid authentication rate-limit mode/
    );
  });

  console.log(`\nPASS: All ${passed} tests completed.`);
} catch (error) {
  console.error("TEST FAILED:", error);
  process.exitCode = 1;
} finally {
  if (originalMode === undefined) {
    delete process.env.AUTH_RATE_LIMIT_MODE;
  } else {
    process.env.AUTH_RATE_LIMIT_MODE = originalMode;
  }

  if (originalHeader === undefined) {
    delete process.env.AUTH_TRUSTED_IP_HEADER;
  } else {
    process.env.AUTH_TRUSTED_IP_HEADER = originalHeader;
  }
}
