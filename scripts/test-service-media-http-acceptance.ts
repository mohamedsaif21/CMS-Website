import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import http from "node:http";
import net from "node:net";
import { copyFileSync, cpSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { encode } from "next-auth/jwt";

import { createDbTestHarness, sanitizeError } from "./db-test-harness";

type JsonBody = Record<string, unknown>;

async function reservePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not reserve local port"));
        return;
      }
      const port = address.port;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

async function main() {
  const h = await createDbTestHarness();
  const { prisma, tracked, verifyTarget, captureFingerprint, createUser, createAsset, requireFileId, cleanup } = h;
  await verifyTarget();
  const before = await captureFingerprint();
  const initialServiceIds = new Set((await prisma.service.findMany({ select: { id: true } })).map((row) => row.id));
  const namespace = randomUUID().slice(0, 12);
  const slugPrefix = `svc-http-${namespace}-`;
  const titlePrefix = `Service HTTP ${namespace}`;

  const port = await reservePort();
  const origin = `http://127.0.0.1:${port}`;
  const originalProject = process.cwd();
  const tempProject = mkdtempSync(join(originalProject, ".http-test-"));
  for (const file of ["next.config.ts", "tsconfig.json", "package.json", "package-lock.json"]) {
    copyFileSync(join(originalProject, file), join(tempProject, file));
  }
  cpSync(join(originalProject, "src"), join(tempProject, "src"), { recursive: true });
  const databaseUrl = process.env.DATABASE_URL;
  const nextAuthSecret = process.env.NEXTAUTH_SECRET;
  assert.ok(databaseUrl);
  assert.ok(nextAuthSecret);
  const parsedDatabase = new URL(databaseUrl);
  assert.equal(parsedDatabase.hostname, "localhost");
  assert.equal(parsedDatabase.pathname, "/kavis_media_test");

  let child: ChildProcess | undefined;
  let serverLog = "";
  let failure: unknown;
  const cleanupFailures: unknown[] = [];

  async function stopServer(): Promise<void> {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    if (child.connected) child.send("stop");
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null || child.signalCode !== null) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    child.kill("SIGKILL");
    await once(child, "exit").catch(() => undefined);
  }

  async function localFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const response = await fetch(`${origin}${path}`, { ...init, redirect: "manual" });
    const location = response.headers.get("location");
    if (location) {
      assert.equal(new URL(location, origin).origin, origin, `Refusing redirect outside isolated server: ${location}`);
    }
    return response;
  }

  async function sessionCookie(user: { id: string; name: string; email: string }): Promise<string> {
    const token = await encode({
      token: { sub: user.id, name: user.name, email: user.email },
      secret: nextAuthSecret as string,
      maxAge: 3600,
    });
    return `next-auth.session-token=${token}`;
  }

  async function jsonCall(
    method: string,
    path: string,
    options: { token?: string; body?: unknown; rawBody?: string; headers?: Record<string, string> } = {},
  ): Promise<{ status: number; body: JsonBody; headers: Headers }> {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.token) headers.cookie = options.token;
    if (options.rawBody !== undefined || options.body !== undefined) {
      headers["content-type"] = headers["content-type"] ?? "application/json";
    }
    const response = await localFetch(path, {
      method,
      headers,
      body: options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
    });
    const text = await response.text();
    let body: JsonBody;
    try {
      body = JSON.parse(text) as JsonBody;
    } catch {
      body = { nonJson: text.slice(0, 200) };
    }
    return { status: response.status, body, headers: response.headers };
  }

  function uploadContentLengthCall(headers: Record<string, string>, body: string): Promise<{ status: number; body: JsonBody }> {
    return new Promise((resolve, reject) => {
      const request = http.request(
        { hostname: "127.0.0.1", port, path: "/api/admin/images/upload", method: "POST", headers },
        (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () => {
            const text = Buffer.concat(chunks).toString("utf8");
            try {
              resolve({ status: response.statusCode ?? 0, body: JSON.parse(text) as JsonBody });
            } catch (error) {
              reject(error);
            }
          });
        },
      );
      request.on("error", reject);
      request.end(body);
    });
  }

  function servicePayload(slug: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      title: `${titlePrefix} title`,
      slug,
      category: "Kitchen Renovation",
      shortDescription: "HTTP service test short description",
      fullDescription: "HTTP service test full description",
      badgeLabel: "HTTP Test",
      serviceInfo: [{ iconKey: "home", label: "Planning" }],
      deliverables: ["Site check"],
      sortOrder: 5,
      isActive: true,
      ...extra,
    };
  }

  function pass(label: string): void {
    console.log(`PASS: ${label}`);
  }

  try {
    const serverCode = [
      "const http=require('node:http');",
      "const next=require('next');",
      "(async()=>{",
      `const app=next({dev:true,webpack:true,turbopack:false,dir:${JSON.stringify(tempProject)}});`,
      "await app.prepare();",
      "const handle=app.getRequestHandler();",
      "const server=http.createServer((req,res)=>handle(req,res));",
      "process.on('message',async(message)=>{if(message==='stop'){server.close();await app.close();process.exit(0);}});",
      "server.listen(Number(process.env.HTTP_TEST_PORT),'127.0.0.1',()=>console.log('HTTP_TEST_LISTENING'));",
      "})().catch((error)=>{console.error(error);process.exit(1);});",
    ].join("");
    child = spawn(process.execPath, ["-e", serverCode], {
      cwd: tempProject,
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: databaseUrl,
        NEXTAUTH_SECRET: nextAuthSecret,
        NEXTAUTH_URL: origin,
        NEXT_PUBLIC_SITE_URL: origin,
        HTTP_TEST_PORT: String(port),
      },
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    });
    const appendLog = (chunk: Buffer | string) => {
      serverLog = (serverLog + chunk.toString()).slice(-12_000);
    };
    child.stdout?.on("data", appendLog);
    child.stderr?.on("data", appendLog);

    const deadline = Date.now() + 60_000;
    let ready = false;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) break;
      try {
        const response = await fetch(`${origin}/api/health`, { redirect: "manual", signal: AbortSignal.timeout(2000) });
        if (response.status === 200) {
          ready = true;
          break;
        }
      } catch {
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (!ready) {
      throw new Error(`Isolated HTTP server did not become ready. Logs:\n${serverLog.slice(-4000)}`);
    }
    pass("isolated local server healthy on kavis_media_test environment");

    const owner = await createUser();
    const other = await createUser();
    const inactive = await createUser();
    await prisma.user.update({ where: { id: inactive.id }, data: { isActive: false } });
    const ownerCookie = await sessionCookie(owner);
    const otherCookie = await sessionCookie(other);
    const inactiveCookie = await sessionCookie(inactive);

    const unauthCreate = await jsonCall("POST", "/api/admin/services", { body: servicePayload(`${slugPrefix}unauth`) });
    assert.equal(unauthCreate.status, 401);
    assert.equal(unauthCreate.body.success, false);
    const unauthUpload = await jsonCall("POST", "/api/admin/images/upload", { body: {} });
    assert.equal(unauthUpload.status, 401);
    const inactiveCreate = await jsonCall("POST", "/api/admin/services", {
      token: inactiveCookie,
      body: servicePayload(`${slugPrefix}inactive`),
    });
    assert.equal(inactiveCreate.status, 403);
    pass("HTTP authentication rejects unauthenticated and inactive admin requests");

    const badOrigin = await jsonCall("POST", "/api/admin/images/upload", {
      token: ownerCookie,
      body: {},
      headers: { origin: "https://evil.example", "content-type": "application/json" },
    });
    assert.equal(badOrigin.status, 403);
    assert.equal(badOrigin.body.code, "INVALID_ORIGIN");
    const badContentType = await jsonCall("POST", "/api/admin/images/upload", {
      token: ownerCookie,
      body: {},
      headers: { "content-type": "application/json" },
    });
    assert.equal(badContentType.status, 415);
    assert.equal(badContentType.body.code, "UNSUPPORTED_MEDIA_TYPE");
    const tooLarge = await uploadContentLengthCall(
      {
        cookie: ownerCookie,
        origin,
        "content-type": "multipart/form-data; boundary=acceptance",
        "content-length": "600001",
      },
      "x",
    );
    assert.equal(tooLarge.status, 413);
    assert.equal(tooLarge.body.code, "REQUEST_TOO_LARGE");
    const malformedJson = await jsonCall("POST", "/api/admin/services", {
      token: ownerCookie,
      rawBody: "{bad-json",
    });
    assert.equal(malformedJson.status, 400);
    assert.equal(malformedJson.body.code, "INVALID_JSON");
    pass("HTTP request protection rejects invalid origin, media type, oversize request, and malformed JSON");

    const imageUrlCreateSlug = `${slugPrefix}image-url-create`;
    for (const supplied of ["https://evil.example/x.png", "javascript:alert(1)"]) {
      const rejected = await jsonCall("POST", "/api/admin/services", {
        token: ownerCookie,
        body: servicePayload(imageUrlCreateSlug, { imageUrl: supplied }),
      });
      assert.equal(rejected.status, 400);
      assert.equal(rejected.body.code, "VALIDATION_ERROR");
      assert.ok(JSON.stringify(rejected.body).includes("imageUrl"));
    }
    assert.equal(await prisma.service.count({ where: { slug: imageUrlCreateSlug } }), 0);
    pass("HTTP create rejects client imageUrl and writes no row");

    const validAsset = await createAsset({ uploadedById: owner.id, destination: "services", status: "PENDING" });
    const trustedCreate = await jsonCall("POST", "/api/admin/services", {
      token: ownerCookie,
      body: servicePayload(`${slugPrefix}trusted`, { imagePublicId: requireFileId(validAsset), altText: "Trusted alt" }),
    });
    assert.equal(trustedCreate.status, 201);
    assert.equal(trustedCreate.body.success, true);
    const trustedData = trustedCreate.body.data as Record<string, unknown>;
    tracked.serviceIds.add(String(trustedData.id));
    assert.equal(trustedData.imagePublicId, requireFileId(validAsset));
    assert.equal((trustedData.image as Record<string, unknown>).src, validAsset.url);
    const validAssetAfter = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: validAsset.id } });
    assert.equal(validAssetAfter.status, "ATTACHED");
    assert.equal(validAssetAfter.expiresAt, null);
    pass("HTTP create derives trusted image URL and commits Service/media attachment");

    const foreignAsset = await createAsset({ uploadedById: other.id, destination: "services", status: "PENDING" });
    const foreignAssetBefore = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: foreignAsset.id } });
    const wrongOwner = await jsonCall("POST", "/api/admin/services", {
      token: ownerCookie,
      body: servicePayload(`${slugPrefix}wrong-owner`, { imagePublicId: requireFileId(foreignAsset) }),
    });
    assert.equal(wrongOwner.status, 404);
    assert.equal(wrongOwner.body.code, "SERVICE_MEDIA_CONFLICT");
    assert.equal(wrongOwner.body.message, "Selected image was not found");
    assert.equal(wrongOwner.body.success, false);
    assert.equal("stack" in wrongOwner.body, false);
    assert.equal("meta" in wrongOwner.body, false);
    assert.equal(await prisma.service.count({ where: { slug: `${slugPrefix}wrong-owner` } }), 0);
    assert.deepEqual(await prisma.mediaAsset.findUniqueOrThrow({ where: { id: foreignAsset.id } }), foreignAssetBefore);
    pass("HTTP wrong-owner attachment returns controlled safe error and rolls back");

    const wrongDestination = await createAsset({
      uploadedById: owner.id,
      destination: "hero",
      status: "PENDING",
    });
    const invalidMedia = await jsonCall("POST", "/api/admin/services", {
      token: ownerCookie,
      body: servicePayload(`${slugPrefix}wrong-dest`, { imagePublicId: requireFileId(wrongDestination) }),
    });
    assert.equal(invalidMedia.status, 409);
    assert.equal(invalidMedia.body.code, "SERVICE_MEDIA_CONFLICT");
    assert.equal(invalidMedia.body.message, "Selected image cannot be attached");
    assert.equal(invalidMedia.body.success, false);
    assert.equal(await prisma.service.count({ where: { slug: `${slugPrefix}wrong-dest` } }), 0);
    const wrongDestAfter = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: wrongDestination.id } });
    assert.equal(wrongDestAfter.status, "PENDING");
    assert.ok(wrongDestAfter.expiresAt !== null);
    pass("HTTP invalid media state returns controlled 409 and preserves asset");

    const otherOwnerAsset = await createAsset({ uploadedById: owner.id, destination: "services", status: "PENDING" });
    const actorMapping = await jsonCall("POST", "/api/admin/services", {
      token: otherCookie,
      body: servicePayload(`${slugPrefix}other-token`, { imagePublicId: requireFileId(otherOwnerAsset) }),
    });
    assert.equal(actorMapping.status, 404);
    assert.equal(actorMapping.body.message, "Selected image was not found");
    pass("HTTP repository uses authenticated session actor rather than client identity");
  } catch (error) {
    failure = error;
  }

  try {
    await stopServer();
    rmSync(tempProject, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  } catch (error) {
    cleanupFailures.push(error);
  }

  try {
    const namespaceServices = await prisma.service.findMany({
      where: {
        OR: [{ slug: { startsWith: slugPrefix } }, { title: { startsWith: titlePrefix } }],
      },
      select: { id: true },
    });
    for (const row of namespaceServices) {
      if (!initialServiceIds.has(row.id)) tracked.serviceIds.add(row.id);
    }
    await cleanup();
  } catch (error) {
    cleanupFailures.push(error);
  }

  try {
    const after = await captureFingerprint();
    assert.deepEqual(after, before, `Fingerprint mismatch: ${JSON.stringify({ before, after })}`);
    assert.equal(await prisma.service.count({ where: { id: { in: [...tracked.serviceIds] } } }), 0);
    assert.equal(await prisma.mediaAsset.count({ where: { id: { in: [...tracked.mediaAssetIds] } } }), 0);
    assert.equal(await prisma.user.count({ where: { id: { in: [...tracked.userIds] } } }), 0);
    console.log("Cleanup verified: exact fixtures removed and pre/post fingerprints identical.");
  } catch (error) {
    cleanupFailures.push(error);
  }

  if (h.cleanupErrors.length > 0) cleanupFailures.push(new Error(h.cleanupErrors.join("; ")));
  await prisma.$disconnect();
  if (failure) {
    if (serverLog) {
      console.error(
        "Recent isolated server log:\n" +
          serverLog.slice(-6000).replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-database-url]"),
      );
    }
    throw failure;
  }
  if (cleanupFailures.length > 0) throw new Error(cleanupFailures.map(sanitizeError).join("; "));
}

main().catch((error) => {
  const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);
  console.error(
    detail
      .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-database-url]")
      .replace(/https?:\/\/[^\s/]+@[^\s]+/gi, "[redacted-url]"),
  );
  process.exit(1);
});
