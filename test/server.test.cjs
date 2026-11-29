const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const port = 18000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
let server;

async function waitForServer() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("Test server did not become ready within 10 seconds.");
}

before(async () => {
  server = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      GEMINI_API_KEY: "",
      FISH_AUDIO_API_KEY: "",
      FISH_AUDIO_VOICE_ID: "",
      BUSINESS_PROFILE_JSON: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let stderr = "";
  server.stderr.on("data", chunk => { stderr += chunk.toString(); });
  server.once("exit", code => {
    if (code !== 0 && code !== null) {
      process.stderr.write(stderr);
    }
  });
  await waitForServer();
});

after(async () => {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await Promise.race([
      once(server, "exit"),
      new Promise(resolve => setTimeout(resolve, 2000))
    ]);
    if (server.exitCode === null) server.kill("SIGKILL");
  }
});

test("health endpoint reports service status without exposing secrets", async () => {
  const response = await fetch(`${baseUrl}/healthz`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "ok");
  assert.equal(body.service, "Sasha AI");
  assert.equal(body.chatConfigured, false);
  assert.equal(body.voiceConfigured, false);
});

test("configuration endpoint returns safe general-product configuration", async () => {
  const response = await fetch(`${baseUrl}/api/config`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.productName, "Sasha AI");
  assert.equal(body.parentBrand, "ORBITAL X FUTURE");
  assert.equal(body.businessMode, false);
  assert.equal(body.businessName, null);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("security headers are present on API responses", async () => {
  const response = await fetch(`${baseUrl}/healthz`);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
});

test("chat fails closed with a safe service-unavailable response when no AI key is configured", async () => {
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", text: "Hello" }] })
  });
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.match(body.error, /temporarily unavailable/i);
});

test("speech fails closed with a safe service-unavailable response when voice credentials are absent", async () => {
  const response = await fetch(`${baseUrl}/api/speech`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "Hello" })
  });
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.match(body.error, /voice service is temporarily unavailable/i);
});

test("chat rate limiter blocks requests beyond the configured threshold", async () => {
  let last;
  for (let i = 0; i < 13; i++) {
    last = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", text: "test" }] })
    });
    await last.arrayBuffer();
  }
  assert.equal(last.status, 429);
  assert.ok(Number(last.headers.get("retry-after")) > 0);
});
