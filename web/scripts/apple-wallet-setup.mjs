#!/usr/bin/env node
// Sets up and checks the Apple Wallet signing settings in web/.env.local.
//
//   npm run wallet:check                  check the settings in .env.local
//   npm run wallet:check -- --apns        also connect to Apple's push service with the certificate
//
//   node scripts/apple-wallet-setup.mjs import --from-env <file> [--app-url https://...]
//       Copies a pass certificate from another env file. It understands Loop's names
//       (APPLE_PASS_TYPE_ID, APPLE_*_PEM_BASE64) and the raw-PEM names used elsewhere
//       (APPLE_PASS_TYPE_IDENTIFIER, APPLE_SIGNER_CERT, APPLE_PRIVATE_KEY, APPLE_WWDR_CERT,
//       APPLE_PRIVATE_KEY_PASSPHRASE).
//
//   APPLE_PASS_KEY_PASSPHRASE=... node scripts/apple-wallet-setup.mjs import \
//       --cert pass-cert.pem --key pass-key.pem --wwdr wwdr.pem \
//       --pass-type-id pass.com.example.loop --team-id ABCDE12345 [--app-url https://...]
//       Uses PEM files exported from the developer portal (see "Apple Wallet setup" in README.md).
//       The passphrase comes from the environment rather than a flag, so it isn't visible
//       in the process list.
//
// Nothing here prints a key, a passphrase or a certificate body. The settings are checked
// before anything is written, and .env.local keeps every line it already had.

import { X509Certificate, createPrivateKey } from "node:crypto";
import fs from "node:fs";
import http2 from "node:http2";
import path from "node:path";
import { parseArgs, parseEnv } from "node:util";

const ENV_LOCAL = path.join(import.meta.dirname, "..", ".env.local");
const KEYS = [
  "APPLE_PASS_TYPE_ID",
  "APPLE_TEAM_ID",
  "APPLE_PASS_CERT_PEM_BASE64",
  "APPLE_PASS_KEY_PEM_BASE64",
  "APPLE_PASS_KEY_PASSPHRASE",
  "APPLE_WWDR_PEM_BASE64",
];

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    "from-env": { type: "string" },
    cert: { type: "string" },
    key: { type: "string" },
    wwdr: { type: "string" },
    "pass-type-id": { type: "string" },
    "team-id": { type: "string" },
    "app-url": { type: "string" },
    apns: { type: "boolean", default: false },
  },
});

const command = positionals[0] ?? "check";
let failed = false;

function ok(message) {
  console.log(`  ok    ${message}`);
}
function warn(message) {
  console.log(`  warn  ${message}`);
}
function fail(message) {
  failed = true;
  console.log(`  FAIL  ${message}`);
}

/** Raw PEM as it appears in env files: maybe quoted, maybe with literal \n escapes. */
function normalizePem(value) {
  let text = (value ?? "").trim();
  if (text.startsWith('"') && text.endsWith('"')) text = text.slice(1, -1);
  return text.replace(/\\n/g, "\n").trim() + "\n";
}

function fromBase64(value) {
  return value ? Buffer.from(value, "base64").toString("utf8") : "";
}

/** Reads the settings Loop uses from an env object, whichever naming it follows. */
function settingsFrom(env) {
  return {
    passTypeId: env.APPLE_PASS_TYPE_ID || env.APPLE_PASS_TYPE_IDENTIFIER || "",
    teamId: env.APPLE_TEAM_ID || "",
    certPem: env.APPLE_PASS_CERT_PEM_BASE64 ? fromBase64(env.APPLE_PASS_CERT_PEM_BASE64) : normalizePem(env.APPLE_SIGNER_CERT),
    keyPem: env.APPLE_PASS_KEY_PEM_BASE64 ? fromBase64(env.APPLE_PASS_KEY_PEM_BASE64) : normalizePem(env.APPLE_PRIVATE_KEY),
    wwdrPem: env.APPLE_WWDR_PEM_BASE64 ? fromBase64(env.APPLE_WWDR_PEM_BASE64) : normalizePem(env.APPLE_WWDR_CERT),
    passphrase: env.APPLE_PASS_KEY_PASSPHRASE || env.APPLE_PRIVATE_KEY_PASSPHRASE || "",
    appUrl: env.APP_URL || "",
  };
}

/** Checks the settings the way Apple will. Returns the parsed certificate when it can be read. */
function verify(settings) {
  if (!settings.passTypeId) fail("APPLE_PASS_TYPE_ID is not set");
  if (!settings.teamId) fail("APPLE_TEAM_ID is not set");

  let cert = null;
  let wwdr = null;
  try {
    cert = new X509Certificate(settings.certPem);
  } catch {
    fail("the pass certificate isn't a readable PEM certificate (APPLE_PASS_CERT_PEM_BASE64 must be base64 of the PEM file)");
  }
  try {
    wwdr = new X509Certificate(settings.wwdrPem);
  } catch {
    fail("the WWDR certificate isn't a readable PEM certificate (APPLE_WWDR_PEM_BASE64)");
  }

  if (cert) {
    const uid = /UID=([^\n,]+)/.exec(cert.subject)?.[1];
    const team = /OU=([^\n,]+)/.exec(cert.subject)?.[1];
    if (!/CN=Pass Type ID:/.test(cert.subject)) fail(`the certificate isn't a Pass Type ID certificate (${cert.subject.replace(/\n/g, ", ")})`);
    if (uid === settings.passTypeId) ok(`certificate is for ${uid}`);
    else fail(`certificate is for ${uid ?? "an unknown pass type"}, but APPLE_PASS_TYPE_ID is ${settings.passTypeId || "unset"}`);
    if (team === settings.teamId) ok(`team ${team}`);
    else fail(`certificate belongs to team ${team ?? "unknown"}, but APPLE_TEAM_ID is ${settings.teamId || "unset"}`);

    const expires = new Date(cert.validTo);
    const days = Math.floor((expires.getTime() - Date.now()) / 86_400_000);
    if (days < 0) fail(`certificate expired on ${expires.toDateString()}`);
    else if (days < 30) warn(`certificate expires in ${days} days (${expires.toDateString()})`);
    else ok(`certificate valid until ${expires.toDateString()}`);
  }

  if (wwdr) {
    if (/OU=G4/.test(wwdr.subject)) ok("WWDR intermediate is G4");
    else warn(`WWDR intermediate isn't G4 (${wwdr.subject.replace(/\n/g, ", ")}); pass certificates are issued by G4`);
    if (cert) {
      if (cert.checkIssued(wwdr) && cert.verify(wwdr.publicKey)) ok("certificate was issued by this WWDR intermediate");
      else fail("certificate was not issued by this WWDR intermediate; download the one named in its issuer");
    }
  }

  try {
    const key = createPrivateKey({ key: settings.keyPem, passphrase: settings.passphrase || undefined });
    if (cert && cert.checkPrivateKey(key)) ok("private key matches the certificate");
    else if (cert) fail("private key doesn't match the certificate");
  } catch {
    fail(
      settings.passphrase
        ? "private key can't be read (wrong APPLE_PASS_KEY_PASSPHRASE, or not a PEM key)"
        : "private key can't be read (encrypted keys need APPLE_PASS_KEY_PASSPHRASE)",
    );
  }

  checkAppUrl(settings.appUrl);
  return cert;
}

function checkAppUrl(appUrl) {
  if (!appUrl) {
    warn("APP_URL is not set: passes will bake in whatever address served them, and Wallet needs public HTTPS");
    return;
  }
  let url;
  try {
    url = new URL(appUrl);
  } catch {
    fail(`APP_URL isn't a URL (${appUrl})`);
    return;
  }
  if (url.protocol !== "https:") fail(`APP_URL must be https (Wallet refuses plain http): ${appUrl}`);
  else if (["localhost", "127.0.0.1"].includes(url.hostname)) fail(`APP_URL must be reachable from a phone: ${appUrl}`);
  else if (url.pathname !== "/" || appUrl.endsWith("/")) warn(`APP_URL should be an origin with no path or trailing slash: ${appUrl}`);
  else ok(`passes will call ${url.origin}/api/wallet`);
}

/**
 * Sends a pass-update push to a made-up device. APNs only answers "BadDeviceToken" after
 * it has accepted the certificate, so that answer proves pushes will be authorised.
 */
async function checkApns(settings) {
  const fakeDevice = "0".repeat(64);
  const result = await new Promise((resolve) => {
    const session = http2.connect("https://api.push.apple.com", {
      cert: settings.certPem,
      key: settings.keyPem,
      passphrase: settings.passphrase || undefined,
    });
    const timer = setTimeout(() => {
      session.destroy();
      resolve({ status: 0, body: "timed out after 10 s (is outbound port 443 to api.push.apple.com blocked?)" });
    }, 10_000);
    session.on("error", (error) => {
      clearTimeout(timer);
      resolve({ status: 0, body: error.message });
    });
    const stream = session.request({
      ":method": "POST",
      ":path": `/3/device/${fakeDevice}`,
      "apns-topic": settings.passTypeId,
      "apns-push-type": "background",
      "apns-priority": "5",
    });
    let status = 0;
    let body = "";
    stream.on("response", (headers) => (status = Number(headers[":status"])));
    stream.on("data", (chunk) => (body += chunk));
    stream.on("end", () => {
      clearTimeout(timer);
      session.close();
      resolve({ status, body });
    });
    stream.on("error", (error) => {
      clearTimeout(timer);
      session.close();
      resolve({ status: 0, body: error.message });
    });
    stream.end("{}");
  });

  const reason = (() => {
    try {
      return JSON.parse(result.body).reason;
    } catch {
      return result.body;
    }
  })();
  if (result.status === 400 && reason === "BadDeviceToken") ok("Apple's push service accepted the certificate for pass updates");
  else fail(`Apple's push service rejected the check: ${result.status || "no response"} ${reason ?? ""}`.trim());
}

/**
 * A value as it should appear after `NAME=`. Next.js reads .env files with dotenv-expand,
 * so a `$` would be treated as a variable reference and has to be escaped, and spaces,
 * `#` or quotes need quoting.
 */
function envValue(value) {
  const escaped = value.replace(/\$/g, "\\$");
  if (/^[\w.\-+/=@:,%~^!*\\$]*$/.test(escaped)) return escaped;
  if (!escaped.includes('"')) return `"${escaped}"`;
  console.error("A value contains both a double quote and characters that need quoting; set it in .env.local by hand.");
  process.exit(1);
}

/** Replaces the Apple settings (and APP_URL when given) in .env.local, keeping everything else. */
function writeEnvLocal(updates) {
  const existing = fs.existsSync(ENV_LOCAL) ? fs.readFileSync(ENV_LOCAL, "utf8") : "";
  const lines = existing === "" ? [] : existing.replace(/\n$/, "").split("\n");
  const pending = new Map(Object.entries(updates));
  const out = lines.map((line) => {
    const name = /^\s*([A-Z0-9_]+)\s*=/.exec(line)?.[1];
    if (name && pending.has(name)) {
      const value = pending.get(name);
      pending.delete(name);
      return `${name}=${envValue(value)}`;
    }
    return line;
  });
  if (pending.size > 0) {
    if (out.length > 0) out.push("");
    out.push("# Apple Wallet (written by scripts/apple-wallet-setup.mjs; see README.md)");
    for (const [name, value] of pending) out.push(`${name}=${envValue(value)}`);
  }
  fs.writeFileSync(ENV_LOCAL, out.join("\n") + "\n", { mode: 0o600 });
  fs.chmodSync(ENV_LOCAL, 0o600);
}

function readPemFile(file, label) {
  if (!file) {
    console.error(`Missing --${label}.`);
    process.exit(2);
  }
  return normalizePem(fs.readFileSync(file, "utf8"));
}

if (command === "check") {
  console.log("Apple Wallet settings (from the environment / .env.local):");
  const settings = settingsFrom(process.env);
  const anySet = KEYS.some((name) => process.env[name]);
  if (!anySet) {
    console.log("  Apple Wallet is off: none of the APPLE_* settings are set. See README.md → Apple Wallet setup.");
    process.exit(1);
  }
  verify(settings);
  if (args.apns && !failed) await checkApns(settings);
  else if (!args.apns) console.log("  (add --apns to also check pushes with Apple)");
  process.exit(failed ? 1 : 0);
} else if (command === "import") {
  let settings;
  if (args["from-env"]) {
    settings = settingsFrom(parseEnv(fs.readFileSync(args["from-env"], "utf8")));
  } else {
    settings = {
      passTypeId: args["pass-type-id"] ?? "",
      teamId: args["team-id"] ?? "",
      certPem: readPemFile(args.cert, "cert"),
      keyPem: readPemFile(args.key, "key"),
      wwdrPem: readPemFile(args.wwdr, "wwdr"),
      passphrase: process.env.APPLE_PASS_KEY_PASSPHRASE ?? "",
    };
  }
  settings.appUrl = args["app-url"] ?? process.env.APP_URL ?? "";

  console.log("Checking the certificate before writing .env.local:");
  verify(settings);
  if (failed) {
    console.log("Nothing was written.");
    process.exit(1);
  }
  const toBase64 = (text) => Buffer.from(text, "utf8").toString("base64");
  const updates = {
    APPLE_PASS_TYPE_ID: settings.passTypeId,
    APPLE_TEAM_ID: settings.teamId,
    APPLE_PASS_CERT_PEM_BASE64: toBase64(settings.certPem),
    APPLE_PASS_KEY_PEM_BASE64: toBase64(settings.keyPem),
    APPLE_PASS_KEY_PASSPHRASE: settings.passphrase,
    APPLE_WWDR_PEM_BASE64: toBase64(settings.wwdrPem),
  };
  if (args["app-url"]) updates.APP_URL = args["app-url"];
  writeEnvLocal(updates);
  console.log(`Wrote ${Object.keys(updates).join(", ")} to ${path.relative(process.cwd(), ENV_LOCAL) || ENV_LOCAL}.`);
  console.log("Restart the dev server, then run: npm run wallet:check -- --apns");
} else {
  console.error(`Unknown command "${command}". Use "check" or "import".`);
  process.exit(2);
}
