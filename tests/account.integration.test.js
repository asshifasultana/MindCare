import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const mocks = vi.hoisted(() => ({
  randomInt: vi.fn(),
  google: {
    generateAuthUrl: vi.fn(),
    getToken: vi.fn(),
    verifyIdToken: vi.fn(),
  },
  mail: {
    sendOtpEmail: vi.fn(),
    sendPasswordResetOtpEmail: vi.fn(),
    sendPasswordChangedEmail: vi.fn(),
  },
}));

vi.mock("node:crypto", async (importOriginal) => ({
  ...await importOriginal(),
  randomInt: mocks.randomInt,
}));
vi.mock("../src/services/mail.service.js", () => mocks.mail);
vi.mock("google-auth-library", () => ({
  OAuth2Client: function () { return mocks.google; },
}));

const email = "client@example.test";
const password = "Learning123!";
const newPassword = "Learning456!";
const jwtSecret = "test-jwt-secret-that-is-at-least-32-characters";
const testRoot = fileURLToPath(new URL("../data/", import.meta.url));

let app;
let dataDirectory;
let googleIdentity;

function storedUsers() {
  return JSON.parse(readFileSync(join(dataDirectory, "users.json"), "utf8"));
}

async function registerClient(address = email) {
  await request(app).post("/api/auth/register").send({
    name: "Demo Client", email: address, password,
  }).expect(201);
  return mocks.mail.sendOtpEmail.mock.lastCall[1];
}

async function verifiedClient() {
  const otp = await registerClient();
  const response = await request(app).post("/api/auth/verify-email")
    .send({ email, otp }).expect(200);
  return response.body.user;
}

async function loginClient(value = password) {
  const response = await request(app).post("/api/auth/login")
    .send({ email, password: value }).expect(200);
  return response.body.token;
}

async function forgot(address = email) {
  return request(app).post("/api/auth/forgot-password")
    .send({ email: address }).expect(200);
}

function resetBody(otp, overrides = {}) {
  return { email, otp, newPassword, confirmPassword: newPassword, ...overrides };
}

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  let nextCode = 100000;
  mocks.randomInt.mockImplementation(() => ++nextCode);
  for (const send of Object.values(mocks.mail)) {
    send.mockReset().mockResolvedValue(undefined);
  }
  googleIdentity = {
    sub: "google-account-123", email: "google@example.test",
    email_verified: true, name: "Google Client",
  };
  mocks.google.generateAuthUrl.mockReset().mockImplementation((options) => {
    const params = new URLSearchParams({ ...options, scope: options.scope.join(" ") });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  });
  mocks.google.getToken.mockReset().mockResolvedValue({ tokens: { id_token: "google-id-token" } });
  mocks.google.verifyIdToken.mockReset().mockImplementation(async () => ({
    getPayload: () => ({
      ...googleIdentity,
      nonce: mocks.google.generateAuthUrl.mock.lastCall[0].nonce,
    }),
  }));

  mkdirSync(testRoot, { recursive: true });
  dataDirectory = mkdtempSync(join(testRoot, "mindcare-test-"));
  vi.stubEnv("MINDCARE_DATA_DIR", dataDirectory);
  vi.stubEnv("JWT_SECRET", jwtSecret);
  vi.stubEnv("OTP_SECRET", "test-otp-secret-that-is-at-least-32-characters");
  vi.stubEnv("GOOGLE_CLIENT_ID", "");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
  vi.stubEnv("GOOGLE_REDIRECT_URI", "http://localhost:3000/api/auth/google/callback");
  ({ app } = await import("../src/app.js"));
});

async function enableGoogle() {
  vi.stubEnv("GOOGLE_CLIENT_ID", "test-client.apps.googleusercontent.com");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-google-client-secret");
  vi.resetModules();
  ({ app } = await import("../src/app.js"));
}

async function beginGoogle(token) {
  const agent = request.agent(app);
  const response = token
    ? await agent.post("/api/auth/google/link").set("Origin", "http://localhost:3000")
      .auth(token, { type: "bearer" }).send({}).expect(200)
    : await agent.get("/api/auth/google").expect(302);
  const options = mocks.google.generateAuthUrl.mock.lastCall[0];
  return { agent, response, options };
}

async function finishGoogle(flow, overrides = {}) {
  const response = await flow.agent.get("/api/auth/google/callback")
    .query({ code: "google-authorization-code", state: flow.options.state, ...overrides })
    .expect(302);
  expect(response.headers.location).toBe("/?google=complete");
  return flow.agent.post("/api/auth/google/exchange")
    .set("Origin", "http://localhost:3000").send({});
}

describe("Google authorization code sign-in", () => {
  it("keeps email authentication available when Google credentials are absent", async () => {
    const config = await request(app).get("/api/auth/google/config").expect(200);
    expect(config.body).toEqual({ enabled: false });
    await request(app).get("/api/auth/google").expect(503);
    expect(mocks.google.getToken).not.toHaveBeenCalled();
  });

  it("uses browser-bound state, nonce, PKCE, and a one-time result without JWTs in URLs", async () => {
    await enableGoogle();
    const flow = await beginGoogle();
    expect(flow.options.scope).toEqual(["openid", "email", "profile"]);
    expect(flow.options.state).toHaveLength(64);
    expect(flow.options.nonce).toHaveLength(64);
    expect(flow.options.code_challenge_method).toBe("S256");
    expect(flow.options.code_challenge).toHaveLength(43);
    expect(flow.response.headers["set-cookie"][0]).toContain("HttpOnly");
    expect(flow.response.headers["set-cookie"][0]).toContain("SameSite=Lax");

    const result = await finishGoogle(flow);
    expect(result.status).toBe(200);
    expect(result.body.requiresVerification).toBe(true);
    expect(result.body).not.toHaveProperty("token");
    expect(mocks.google.getToken).toHaveBeenCalledWith({
      code: "google-authorization-code", codeVerifier: expect.any(String),
    });
    const { createHash } = await import("node:crypto");
    const verifier = mocks.google.getToken.mock.lastCall[0].codeVerifier;
    expect(createHash("sha256").update(verifier).digest("base64url"))
      .toBe(flow.options.code_challenge);
    expect(mocks.google.verifyIdToken).toHaveBeenCalledWith({
      idToken: "google-id-token", audience: "test-client.apps.googleusercontent.com",
    });
    await flow.agent.post("/api/auth/google/exchange")
      .set("Origin", "http://localhost:3000").send({}).expect(401);
  });

  it("persists Google identities, requires registration OTP, and then issues MindCare JWTs", async () => {
    await enableGoogle();
    const first = await finishGoogle(await beginGoogle());
    expect(first.status).toBe(200);
    expect(first.body.email).toBe(googleIdentity.email);
    const stored = storedUsers().find((user) => user.googleSub === googleIdentity.sub);
    expect(stored.passwordHash).toBeNull();
    expect(stored.emailVerified).toBe(false);
    expect(stored.role).toBe("CLIENT");
    await request(app).post("/api/auth/login")
      .send({ email: googleIdentity.email, password }).expect(401);

    const code = mocks.mail.sendOtpEmail.mock.lastCall[1];
    const verified = await request(app).post("/api/auth/verify-email")
      .send({ email: googleIdentity.email, otp: code }).expect(200);
    expect(verified.body.user.googleConnected).toBe(true);
    expect(verified.body.user.hasPassword).toBe(false);
    expect(verified.body.user).not.toHaveProperty("googleSub");

    vi.resetModules();
    ({ app } = await import("../src/app.js"));
    const login = await finishGoogle(await beginGoogle());
    expect(login.status).toBe(200);
    const profile = await request(app).get("/api/me")
      .auth(login.body.token, { type: "bearer" }).expect(200);
    expect(profile.body.user.id).toBe(stored.id);
    expect(mocks.mail.sendOtpEmail).toHaveBeenCalledTimes(1);
  });

  it("does not silently link a matching password account", async () => {
    await enableGoogle();
    await verifiedClient();
    googleIdentity.email = email;
    const response = await finishGoogle(await beginGoogle());
    expect(response.status).toBe(409);
    expect(storedUsers().find((user) => user.email === email).googleSub).toBeNull();
  });

  it("links Google only after an authenticated request and matching identity", async () => {
    await enableGoogle();
    await verifiedClient();
    const token = await loginClient();
    googleIdentity.email = email;
    const result = await finishGoogle(await beginGoogle(token));
    expect(result.status).toBe(200);
    expect(result.body.linked).toBe(true);
    const profile = await request(app).get("/api/me")
      .auth(result.body.token, { type: "bearer" }).expect(200);
    expect(profile.body.user.googleConnected).toBe(true);
    expect(profile.body.user.hasPassword).toBe(true);
    expect(profile.body.user.role).toBe("CLIENT");
    const subsequent = await finishGoogle(await beginGoogle());
    expect(subsequent.status).toBe(200);
    expect(subsequent.body.token).toBeTypeOf("string");
  });

  it("rejects linking an unrelated email or linking without authentication", async () => {
    await enableGoogle();
    await verifiedClient();
    const token = await loginClient();
    const result = await finishGoogle(await beginGoogle(token));
    expect(result.status).toBe(409);
    await request(app).post("/api/auth/google/link")
      .set("Origin", "http://localhost:3000").send({}).expect(401);
  });

  it("rejects a linking request whose login session was reset during Google consent", async () => {
    await enableGoogle();
    await verifiedClient();
    googleIdentity.email = email;
    const flow = await beginGoogle(await loginClient());
    await forgot();
    const otp = mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[1];
    await request(app).post("/api/auth/reset-password").send(resetBody(otp)).expect(200);
    const result = await finishGoogle(flow);
    expect(result.status).toBe(401);
    expect(storedUsers().find((user) => user.email === email).googleSub).toBeNull();
  });

  it("rejects state mismatches without contacting Google", async () => {
    await enableGoogle();
    const result = await finishGoogle(await beginGoogle(), { state: "wrong-state" });
    expect(result.status).toBe(401);
    expect(mocks.google.getToken).not.toHaveBeenCalled();
  });

  it("rejects callbacks from another browser", async () => {
    await enableGoogle();
    const flow = await beginGoogle();
    const response = await request(app).get("/api/auth/google/callback")
      .query({ code: "code", state: flow.options.state }).expect(302);
    expect(response.headers.location).toBe("/?google=error");
    expect(mocks.google.getToken).not.toHaveBeenCalled();
  });

  it("handles cancellation without creating an account", async () => {
    await enableGoogle();
    const result = await finishGoogle(await beginGoogle(), { error: "access_denied" });
    expect(result.status).toBe(400);
    expect(storedUsers()).toHaveLength(1);
    expect(mocks.google.getToken).not.toHaveBeenCalled();
  });

  it.each(["nonce", "unverified email", "signature"])("rejects an invalid Google %s", async (failure) => {
    await enableGoogle();
    const flow = await beginGoogle();
    if (failure === "nonce") {
      mocks.google.verifyIdToken.mockResolvedValueOnce({
        getPayload: () => ({ ...googleIdentity, nonce: "wrong-nonce" }),
      });
    } else if (failure === "unverified email") {
      googleIdentity.email_verified = false;
    } else {
      mocks.google.verifyIdToken.mockRejectedValueOnce(new Error("Bad signature"));
    }
    const result = await finishGoogle(flow);
    expect(result.status).toBe(401);
    expect(storedUsers()).toHaveLength(1);
  });

  it("expires pending requests and blocks a cross-origin result exchange", async () => {
    await enableGoogle();
    const flow = await beginGoogle();
    await flow.agent.post("/api/auth/google/exchange")
      .set("Origin", "https://unrelated.example").send({}).expect(403);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 10 * 60 * 1000 + 1);
    const callback = await flow.agent.get("/api/auth/google/callback")
      .query({ code: "code", state: flow.options.state }).expect(302);
    expect(callback.headers.location).toBe("/?google=error");
    await flow.agent.post("/api/auth/google/exchange")
      .set("Origin", "http://localhost:3000").send({}).expect(401);
    expect(mocks.google.getToken).not.toHaveBeenCalled();
  });

  it("expires an unconsumed browser result after one minute", async () => {
    await enableGoogle();
    const flow = await beginGoogle();
    await flow.agent.get("/api/auth/google/callback")
      .query({ code: "code", state: flow.options.state }).expect(302);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 60_001);
    await flow.agent.post("/api/auth/google/exchange")
      .set("Origin", "http://localhost:3000").send({}).expect(401);
  });

  it("allows a verified Google user to create a local password through email recovery", async () => {
    await enableGoogle();
    await finishGoogle(await beginGoogle());
    const verificationCode = mocks.mail.sendOtpEmail.mock.lastCall[1];
    await request(app).post("/api/auth/verify-email")
      .send({ email: googleIdentity.email, otp: verificationCode }).expect(200);
    await forgot(googleIdentity.email);
    const otp = mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[1];
    await request(app).post("/api/auth/reset-password")
      .send(resetBody(otp, { email: googleIdentity.email })).expect(200);
    await request(app).post("/api/auth/login")
      .send({ email: googleIdentity.email, password: newPassword }).expect(200);
    expect(storedUsers().find((user) => user.email === googleIdentity.email).googleSub)
      .toBe(googleIdentity.sub);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();

  // Only remove this test's freshly created, explicitly checked temp folder.
  const target = resolve(dataDirectory);
  if (
    dirname(target) !== resolve(testRoot) ||
    !basename(target).startsWith("mindcare-test-")
  ) {
    throw new Error("Refusing to remove an unexpected test directory.");
  }
  rmSync(target, { recursive: true, force: true });
});

describe("JSON account storage and existing authentication", () => {
  it("saves pending users with password hashes and excludes secrets from responses", async () => {
    const otp = await registerClient();
    const user = storedUsers().find((user) => user.email === email);

    expect(user.emailVerified).toBe(false);
    expect(user.tokenVersion).toBe(0);
    expect(user.passwordHash).toMatch(/^\$2/);
    expect(JSON.stringify(storedUsers())).not.toContain(password);
    expect(JSON.stringify(storedUsers())).not.toContain(`"${otp}"`);
    await request(app).post("/api/auth/login").send({ email, password }).expect(403);
  });

  it("persists verification, identities, credentials, and valid JWTs across module reloads", async () => {
    const user = await verifiedClient();
    expect(user).not.toHaveProperty("passwordHash");
    expect(user).not.toHaveProperty("tokenVersion");
    const token = await loginClient();

    vi.resetModules();
    ({ app } = await import("../src/app.js"));

    const profile = await request(app).get("/api/me")
      .auth(token, { type: "bearer" }).expect(200);
    expect(profile.body.user.id).toBe(user.id);
    expect(profile.body.user.emailVerified).toBe(true);
    await loginClient();
    await request(app).post("/api/auth/register")
      .send({ name: "Duplicate", email, password }).expect(409);
  });

  it("keeps role authorization working for CLIENT and ADMIN", async () => {
    await verifiedClient();
    const clientToken = await loginClient();
    const admin = await request(app).post("/api/auth/login")
      .send({ email: "admin@example.test", password: "Admin123!" }).expect(200);

    for (const [path, clientStatus, adminStatus] of [
      ["/api/me", 200, 200],
      ["/api/client/me", 200, 403],
      ["/api/admin", 403, 200],
      ["/api/shared", 200, 200],
    ]) {
      await request(app).get(path).expect(401);
      await request(app).get(path).auth(clientToken, { type: "bearer" }).expect(clientStatus);
      await request(app).get(path).auth(admin.body.token, { type: "bearer" }).expect(adminStatus);
    }
  });

  it("does not expose the data file through static routes", async () => {
    await request(app).get("/data/users.json").expect(404);
    await request(app).get("/users.json").expect(404);
  });

  it("returns copies so callers cannot silently mutate stored users", async () => {
    await verifiedClient();
    const repository = await import("../src/repositories/user.repository.js");
    const user = repository.findUserByEmail(email);
    user.role = "ADMIN";
    expect(repository.findUserByEmail(email).role).toBe("CLIENT");
    expect(storedUsers().find((user) => user.email === email).role).toBe("CLIENT");
  });

  it("preserves a corrupt data file and refuses to start instead of reseeding it", async () => {
    const corrupt = "{ invalid JSON";
    writeFileSync(join(dataDirectory, "users.json"), corrupt);
    vi.resetModules();
    await expect(import("../src/repositories/user.repository.js")).rejects.toThrow();
    expect(readFileSync(join(dataDirectory, "users.json"), "utf8")).toBe(corrupt);
  });

  it("does not change memory or the main file when writing a replacement fails", async () => {
    const original = readFileSync(join(dataDirectory, "users.json"), "utf8");
    mkdirSync(join(dataDirectory, "users.json.tmp"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await request(app).post("/api/auth/register")
      .send({ name: "Demo", email, password }).expect(500);

    const repository = await import("../src/repositories/user.repository.js");
    expect(repository.findUserByEmail(email)).toBeUndefined();
    expect(readFileSync(join(dataDirectory, "users.json"), "utf8")).toBe(original);
    expect(mocks.mail.sendOtpEmail).not.toHaveBeenCalled();
  });
});

describe("forgot and reset password", () => {
  it("uses the same forgot response for verified, unknown, and unverified accounts", async () => {
    await verifiedClient();
    await registerClient("pending@example.test");
    const known = await forgot();
    const unknown = await forgot("unknown@example.test");
    const pending = await forgot("pending@example.test");

    expect(unknown.body).toEqual(known.body);
    expect(pending.body).toEqual(known.body);
    expect(mocks.mail.sendPasswordResetOtpEmail).toHaveBeenCalledTimes(1);
    expect(mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[0]).toBe(email);
  });

  it("saves a reset, rejects old credentials and JWTs, and survives reload", async () => {
    await verifiedClient();
    const oldToken = await loginClient();
    const oldHash = storedUsers().find((user) => user.email === email).passwordHash;
    await forgot();
    const otp = mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[1];

    const reset = await request(app).post("/api/auth/reset-password")
      .send(resetBody(otp)).expect(200);
    expect(reset.body).not.toHaveProperty("token");
    expect(mocks.mail.sendPasswordChangedEmail).toHaveBeenCalledWith(email);
    const saved = storedUsers().find((user) => user.email === email);
    expect(saved.passwordHash).not.toBe(oldHash);
    expect(saved.tokenVersion).toBe(1);
    expect(JSON.stringify(saved)).not.toContain(newPassword);

    await request(app).post("/api/auth/login").send({ email, password }).expect(401);
    await request(app).get("/api/me").auth(oldToken, { type: "bearer" }).expect(401);
    await request(app).post("/api/auth/reset-password").send(resetBody(otp)).expect(400);

    const freshToken = await loginClient(newPassword);
    vi.resetModules();
    ({ app } = await import("../src/app.js"));
    await loginClient(newPassword);
    await request(app).get("/api/me").auth(oldToken, { type: "bearer" }).expect(401);
    await request(app).get("/api/me").auth(freshToken, { type: "bearer" }).expect(200);
  });

  it("does not change a password for a wrong code", async () => {
    await verifiedClient();
    await forgot();
    await request(app).post("/api/auth/reset-password")
      .send(resetBody("000000")).expect(400);
    await loginClient();
    expect(storedUsers().find((user) => user.email === email).tokenVersion).toBe(0);
  });

  it.each([
    ["mismatched passwords", { confirmPassword: "Different123!" }],
    ["short passwords", { newPassword: "short", confirmPassword: "short" }],
    ["numeric codes", { otp: 123456 }],
    ["extra privileged fields", { role: "ADMIN" }],
  ])("rejects %s without consuming the code", async (_name, changes) => {
    await verifiedClient();
    await forgot();
    const otp = mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[1];
    await request(app).post("/api/auth/reset-password")
      .send(resetBody(otp, changes)).expect(400);
    await request(app).post("/api/auth/reset-password")
      .send(resetBody(otp)).expect(200);
  });

  it("expires a reset code after five minutes", async () => {
    await verifiedClient();
    await forgot();
    const otp = mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[1];
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 5 * 60 * 1000 + 1);
    await request(app).post("/api/auth/reset-password")
      .send(resetBody(otp)).expect(400);
  });

  it("locks a code after five wrong guesses and allows a replacement after cooldown", async () => {
    await verifiedClient();
    await forgot();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app).post("/api/auth/reset-password")
        .send(resetBody("000000")).expect(400);
    }
    await request(app).post("/api/auth/reset-password")
      .send(resetBody("000000")).expect(429);

    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 60_001);
    await forgot();
    const replacement = mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[1];
    await request(app).post("/api/auth/reset-password")
      .send(resetBody(replacement)).expect(200);
  });

  it("enforces resend cooldown, replacement, and the five-send hourly budget", async () => {
    await verifiedClient();
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    await forgot();
    const firstCode = mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[1];
    await forgot();
    expect(mocks.mail.sendPasswordResetOtpEmail).toHaveBeenCalledTimes(1);

    for (let sends = 2; sends <= 5; sends += 1) {
      now += 60_001;
      await forgot();
      expect(mocks.mail.sendPasswordResetOtpEmail).toHaveBeenCalledTimes(sends);
    }
    await request(app).post("/api/auth/reset-password")
      .send(resetBody(firstCode)).expect(400);
    now += 60_001;
    await forgot();
    expect(mocks.mail.sendPasswordResetOtpEmail).toHaveBeenCalledTimes(5);
    now += 60 * 60 * 1000;
    await forgot();
    expect(mocks.mail.sendPasswordResetOtpEmail).toHaveBeenCalledTimes(6);
  });

  it("keeps registration and reset codes isolated", async () => {
    await registerClient();
    const repository = await import("../src/repositories/user.repository.js");
    const otpService = await import("../src/services/otp.service.js");
    const user = repository.findUserByEmail(email);
    const verificationCode = mocks.mail.sendOtpEmail.mock.lastCall[1];
    await otpService.sendPasswordResetOtp(user);
    const resetCode = mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[1];

    expect(() => otpService.verifyPasswordResetOtp(user.id, verificationCode)).toThrow();
    expect(() => otpService.verifyVerificationOtp(user.id, resetCode)).toThrow();
    expect(() => otpService.verifyVerificationOtp(user.id, verificationCode)).not.toThrow();
    expect(() => otpService.verifyPasswordResetOtp(user.id, resetCode)).not.toThrow();
  });

  it("allows only one of two concurrent reset requests to consume a code", async () => {
    await verifiedClient();
    await forgot();
    const otp = mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[1];
    const responses = await Promise.all([
      request(app).post("/api/auth/reset-password").send(resetBody(otp)),
      request(app).post("/api/auth/reset-password").send(resetBody(otp)),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 400]);
    expect(storedUsers().find((user) => user.email === email).tokenVersion).toBe(1);
  });

  it("does not reveal reset SMTP failures or leave a failed email's code usable", async () => {
    await verifiedClient();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.mail.sendPasswordResetOtpEmail.mockRejectedValueOnce(new Error("SMTP unavailable"));
    const response = await forgot();
    expect(response.body.message).toContain("If a verified account exists");
    const otp = mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[1];
    await request(app).post("/api/auth/reset-password").send(resetBody(otp)).expect(400);
    await loginClient();
  });

  it("keeps a successful reset when its notification email fails", async () => {
    await verifiedClient();
    await forgot();
    mocks.mail.sendPasswordChangedEmail.mockRejectedValueOnce(new Error("SMTP unavailable"));
    const otp = mocks.mail.sendPasswordResetOtpEmail.mock.lastCall[1];
    await request(app).post("/api/auth/reset-password").send(resetBody(otp)).expect(200);
    await loginClient(newPassword);
  });

  it("rejects JWTs without a session version", async () => {
    const user = await verifiedClient();
    const legacyToken = jwt.sign({}, jwtSecret, { subject: user.id, expiresIn: "1h" });
    await request(app).get("/api/me").auth(legacyToken, { type: "bearer" }).expect(401);
  });
});
