#!/usr/bin/env node
"use strict";
const assert = require("node:assert/strict");
const baseUrl = (process.env.SASHA_BASE_URL || "https://sasha-ai-ttk7.onrender.com").replace(/\/+$/, "");

async function get(path) {
  let response;
  for (let attempt = 1; attempt <= 9; attempt++) {
    response = await fetch(baseUrl + path, {
      method: "GET",
      redirect: "follow",
      headers: { accept: "application/json, text/html;q=0.9" },
      signal: AbortSignal.timeout(15000)
    });

    if (![502, 503, 504].includes(response.status) || attempt === 9) {
      return response;
    }

    console.log("Service returned HTTP " + response.status +
      "; retrying after a possible Render cold start (" + attempt + "/8).");
    await new Promise(resolve => setTimeout(resolve, 8000));
  }
  return response;
}

async function check(name, fn) {
  const started = Date.now();
  try {
    await fn();
    console.log("PASS " + name + " (" + (Date.now() - started) + "ms)");
  } catch (error) {
    console.error("FAIL " + name + ": " + (error.message || error));
    process.exitCode = 1;
  }
}

async function main() {
  let health;
  let config;

  await check("homepage HTML", async () => {
    const r = await get("/");
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type") || "", /text\/html/i);
    const html = await r.text();
    assert.match(html, /<html[\s>]/i);
    assert.match(html, /id=["']root["']/i);
  });

  await check("security headers", async () => {
    const r = await get("/");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("x-frame-options"), "DENY");
    assert.equal(r.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.match(r.headers.get("permissions-policy") || "", /microphone=\(self\)/);
  });

  await check("health endpoint", async () => {
    const r = await get("/healthz");
    assert.equal(r.status, 200);
    health = await r.json();
    assert.equal(health.status, "ok");
    assert.equal(health.service, "Sasha AI");
    assert.equal(typeof health.chatConfigured, "boolean");
    assert.equal(typeof health.voiceConfigured, "boolean");
    assert.equal(typeof health.businessProfileConfigured, "boolean");
  });

  await check("public configuration privacy", async () => {
    const r = await get("/api/config");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    config = await r.json();
    assert.equal(config.productName, "Sasha AI");
    assert.equal(config.parentBrand, "ORBITAL X FUTURE");
    assert.equal(typeof config.businessMode, "boolean");
    const allowed = new Set(["productName", "parentBrand", "businessMode", "businessName", "businessDescription", "publicPhone", "publicEmail", "website"]);
    for (const key of Object.keys(config)) assert.ok(allowed.has(key), "unexpected public field: " + key);
    const body = JSON.stringify(config);
    assert.doesNotMatch(body, /AIza[0-9A-Za-z_-]{20,}/);
    assert.doesNotMatch(body, /fish[_-]?audio[_-]?api[_-]?key/i);
  });

  if (health && config) {
    console.log("Runtime flags (configuration only; not provider connectivity):");
    console.log("Gemini configured: " + health.chatConfigured);
    console.log("Voice configured: " + health.voiceConfigured);
    console.log("Business profile configured: " + health.businessProfileConfigured);
  }

  if (process.exitCode) {
    console.error("Smoke checks failed.");
  } else if (health && config) {
    console.log("Public smoke checks passed. AI quality, provider uptime, voice, privacy compliance and commercial readiness are not certified.");
  }
}

main().catch((error) => {
  console.error("Smoke test runner failed:", error);
  process.exitCode = 1;
});
