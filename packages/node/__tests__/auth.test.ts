import {
  requestNewAccessToken,
  requestPasswordReset,
  resetPassword,
  sendVerificationEmail,
  signIn,
  signOut,
  signUp,
  verifyEmail,
  verifyExternalUser,
  verifyAccessToken,
} from "../src/modules/auth";
import { makeClient } from "./helpers/mockClient";

describe("node-sdk auth — request shaping", () => {
  it("signUp posts the full body to /auth/sign-up", async () => {
    const { client, projectInstance } = makeClient();
    await signUp(client, { email: "a@b.com", password: "pw" });
    expect(projectInstance.post).toHaveBeenCalledWith("/auth/sign-up", {
      email: "a@b.com",
      password: "pw",
    });
  });

  it("signIn posts the full body to /auth/sign-in", async () => {
    const { client, projectInstance } = makeClient();
    await signIn(client, { email: "a@b.com", password: "pw" });
    expect(projectInstance.post).toHaveBeenCalledWith("/auth/sign-in", {
      email: "a@b.com",
      password: "pw",
    });
  });

  it("signOut posts the full body to /auth/sign-out", async () => {
    const { client, projectInstance } = makeClient();
    await signOut(client, { refreshToken: "rt1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/auth/sign-out", {
      refreshToken: "rt1",
    });
  });

  it("signOut forwards the optional pushDevice identifier for atomic push deregistration", async () => {
    const { client, projectInstance } = makeClient();
    await signOut(client, {
      refreshToken: "rt1",
      pushDevice: { platform: "android", token: "device-token-1" },
    });
    expect(projectInstance.post).toHaveBeenCalledWith("/auth/sign-out", {
      refreshToken: "rt1",
      pushDevice: { platform: "android", token: "device-token-1" },
    });
  });

  it("signOut forwards a web pushDevice identifier as a subscription", async () => {
    const { client, projectInstance } = makeClient();
    const subscription = {
      endpoint: "https://push.example/abc",
      keys: { p256dh: "p", auth: "a" },
    };
    await signOut(client, {
      refreshToken: "rt1",
      pushDevice: { platform: "web", subscription },
    });
    expect(projectInstance.post).toHaveBeenCalledWith("/auth/sign-out", {
      refreshToken: "rt1",
      pushDevice: { platform: "web", subscription },
    });
  });

  it("requestNewAccessToken posts the full body to /auth/request-new-access-token", async () => {
    const { client, projectInstance } = makeClient();
    await requestNewAccessToken(client, { refreshToken: "rt1" });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/auth/request-new-access-token",
      { refreshToken: "rt1" },
    );
  });

  it("verifyExternalUser posts the full body to /auth/verify-external-user", async () => {
    const { client, projectInstance } = makeClient();
    await verifyExternalUser(client, { userJwt: "jwt1" });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/auth/verify-external-user",
      { userJwt: "jwt1" },
    );
  });

  it("verifyAccessToken posts { accessToken } to /auth/verify-access-token and returns the answer as is", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.post.mockResolvedValueOnce({ data: { active: false, reason: "expired" } });
    const result = await verifyAccessToken(client, { accessToken: "at1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/auth/verify-access-token", {
      accessToken: "at1",
    });
    expect(result).toEqual({ active: false, reason: "expired" });
  });

  it("requestPasswordReset posts the full body to /auth/request-password-reset", async () => {
    const { client, projectInstance } = makeClient();
    await requestPasswordReset(client, { email: "a@b.com" });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/auth/request-password-reset",
      { email: "a@b.com" },
    );
  });

  it("resetPassword posts the full body to /auth/reset-password", async () => {
    const { client, projectInstance } = makeClient();
    await resetPassword(client, { token: "tok1", newPassword: "new-pw" });
    expect(projectInstance.post).toHaveBeenCalledWith("/auth/reset-password", {
      token: "tok1",
      newPassword: "new-pw",
    });
  });

  it("verifyEmail posts the full body to /auth/verify-email", async () => {
    const { client, projectInstance } = makeClient();
    await verifyEmail(client, { token: "tok1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/auth/verify-email", {
      token: "tok1",
    });
  });

  it("sendVerificationEmail posts the full body to /auth/send-verification-email", async () => {
    const { client, projectInstance } = makeClient();
    await sendVerificationEmail(client, { actingUserId: "u1", mode: "link" });
    expect(projectInstance.post).toHaveBeenCalledWith(
      "/auth/send-verification-email",
      { actingUserId: "u1", mode: "link" },
    );
  });
});

describe("node-sdk auth — response mapping", () => {
  it("signUp returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { user: { id: "u1" }, accessToken: "at1", refreshToken: "rt1" };
    projectInstance.post.mockResolvedValueOnce({ data: result });
    await expect(
      signUp(client, { email: "a@b.com", password: "pw" }),
    ).resolves.toEqual(result);
  });

  it("signUp returns the 202 body when email verification is required", async () => {
    const { client, projectInstance } = makeClient();
    const result = { success: true, emailVerificationRequired: true, verificationId: "vid1" };
    projectInstance.post.mockResolvedValueOnce({ data: result });
    await expect(
      signUp(client, {
        email: "a@b.com",
        password: "pw",
        emailVerification: { mode: "code" },
      }),
    ).resolves.toEqual(result);
    expect(projectInstance.post).toHaveBeenCalledWith("/auth/sign-up", {
      email: "a@b.com",
      password: "pw",
      emailVerification: { mode: "code" },
    });
  });

  it("signIn and verifyEmail send the email-verification fields", async () => {
    const { client, projectInstance } = makeClient();
    await signIn(client, {
      email: "a@b.com",
      password: "pw",
      emailVerification: { mode: "link", redirectUrl: "https://app.example.com/ok" },
    });
    expect(projectInstance.post).toHaveBeenCalledWith("/auth/sign-in", {
      email: "a@b.com",
      password: "pw",
      emailVerification: { mode: "link", redirectUrl: "https://app.example.com/ok" },
    });
    await verifyEmail(client, { token: "123456", verificationId: "vid1" });
    expect(projectInstance.post).toHaveBeenCalledWith("/auth/verify-email", {
      token: "123456",
      verificationId: "vid1",
    });
  });

  it("signIn returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { user: { id: "u1" }, accessToken: "at1", refreshToken: "rt1" };
    projectInstance.post.mockResolvedValueOnce({ data: result });
    await expect(
      signIn(client, { email: "a@b.com", password: "pw" }),
    ).resolves.toEqual(result);
  });

  it("signOut resolves to null on a 204", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.post.mockResolvedValueOnce({ status: 204, data: "" });
    await expect(signOut(client, { refreshToken: "rt1" })).resolves.toBeNull();
  });

  it("signOut returns the push-unbind-skipped body on a 200", async () => {
    const { client, projectInstance } = makeClient();
    const result = {
      pushUnbindSkipped: true,
      code: "auth/push-unbind-status-unknown",
      message: "Signed out.",
    };
    projectInstance.post.mockResolvedValueOnce({ status: 200, data: result });
    await expect(
      signOut(client, {
        refreshToken: "rt1",
        pushDevice: { platform: "android", token: "device-token-1" },
      }),
    ).resolves.toEqual(result);
  });

  it("requestNewAccessToken returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { accessToken: "at2" };
    projectInstance.post.mockResolvedValueOnce({ data: result });
    await expect(
      requestNewAccessToken(client, { refreshToken: "rt1" }),
    ).resolves.toEqual(result);
  });

  it("verifyExternalUser returns response.data", async () => {
    const { client, projectInstance } = makeClient();
    const result = { user: { id: "u1" }, accessToken: "at1", refreshToken: "rt1" };
    projectInstance.post.mockResolvedValueOnce({ data: result });
    await expect(
      verifyExternalUser(client, { userJwt: "jwt1" }),
    ).resolves.toEqual(result);
  });

  it("requestPasswordReset resolves to undefined", async () => {
    const { client } = makeClient();
    await expect(
      requestPasswordReset(client, { email: "a@b.com" }),
    ).resolves.toBeUndefined();
  });

  it("resetPassword resolves to undefined", async () => {
    const { client } = makeClient();
    await expect(
      resetPassword(client, { token: "tok1", newPassword: "new-pw" }),
    ).resolves.toBeUndefined();
  });

  it("verifyEmail resolves to undefined", async () => {
    const { client } = makeClient();
    await expect(verifyEmail(client, { token: "tok1" })).resolves.toBeUndefined();
  });

  it("sendVerificationEmail resolves with nothing (204)", async () => {
    const { client, projectInstance } = makeClient();
    projectInstance.post.mockResolvedValueOnce({ data: "", status: 204 });
    await expect(
      sendVerificationEmail(client, { actingUserId: "u1", mode: "link" }),
    ).resolves.toBeUndefined();
  });
});
