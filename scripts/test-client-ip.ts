
import assert from "node:assert/strict";
import { getLoginClientIdentifier } from "../src/lib/client-ip";

const originalMode = process.env.AUTH_RATE_LIMIT_MODE;
const originalHeader = process.env.AUTH_TRUSTED_IP_HEADER;
const originalNodeEnv = process.env.NODE_ENV;
const env = process.env as Record<string, string | undefined>;

const SHARED = "shared-login-client";

let passed = 0;

function test(name: string, run: () => void) {
  run();
  passed++;
  console.log(`PASS: ${name}`);
}

try {
  env.NODE_ENV = "development";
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

  test("Valid IPv6 address canonicalized", () => {
    assert.equal(
      getLoginClientIdentifier({
        "x-test-client-ip": "2001:0db8:0000:0000:0000:0000:0000:0001",
      }),
      "ipv6:2001:0db8:0000:0000:0000:0000:0000:0001"
    );
  });

  test("Equivalent IPv6 forms canonicalize equally", () => {
    const a = getLoginClientIdentifier({
      "x-test-client-ip": "2001:db8::1",
    });
    const b = getLoginClientIdentifier({
      "x-test-client-ip": "2001:0db8:0:0:0:0:0:1",
    });
    assert.equal(a, b);
  });

  test("IPv4-mapped IPv6 canonicalizes to IPv4", () => {
    assert.equal(
      getLoginClientIdentifier({
        "x-test-client-ip": "::ffff:192.0.2.10",
      }),
      "192.0.2.10"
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

  env.NODE_ENV = "production";
  process.env.AUTH_RATE_LIMIT_MODE = "shared";

  test("Shared mode rejected in production", () => {
    assert.throws(
      () => getLoginClientIdentifier({}),
      /trusted-proxy is required in production/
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

  if (originalNodeEnv === undefined) {
    delete env.NODE_ENV;
  } else {
    env.NODE_ENV = originalNodeEnv;
  }
}
