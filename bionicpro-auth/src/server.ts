import express from "express";
import { createCipheriv, randomBytes, randomUUID, createDecipheriv } from "node:crypto";
import * as oidc from "openid-client"
import { readFileSync } from "node:fs";
import { createServer } from "node:https";
import { parse as parseCookies } from "cookie";


const HOST = "127.0.0.1";
const PORT = 8443;

const app = express();

const CALLBACK_URL = "https://localhost:8443/auth/callback";
const LOGIN_COOKIE = "__Host-bionicpro_login";
const LOGIN_LIFETIME_MS = 5 * 60 * 1000;

const SESSION_COOKIE = "__Host-bionicpro_session";
const SESSION_LIFETIME_MS = 15 * 60 * 1000;
const refreshEncryptionKey = randomBytes(32);

const clientSecret = process.env.BIONICPRO_AUTH_CLIENT_SECRET;
if (!clientSecret) {
  throw new Error("BIONICPRO_AUTH_CLIENT_SECRET is required");
}

const keycloak = await oidc.discovery(
  new URL("http://localhost:8080/realms/reports-realm"),
  "bionicpro-auth",
  clientSecret,
  undefined,
  { 
    execute: [
      oidc.allowInsecureRequests,
      oidc.enableNonRepudiationChecks
    ] 
},
);


type Session = {
  accessToken: string;
  accessExpiresAt: number;
  encryptedRefreshToken: ReturnType<typeof encryptRefreshToken>;
  expiresAt: number;
  refreshInProgress?: Promise<void>;
};

type LoginAttempt = {
  state: string;
  nonce: string;
  codeVerifier: string;
  expiresAt: number;
};

const loginAttempts = new Map<string, LoginAttempt>();
const sessions = new Map<string, Session>();



const encryptRefreshToken = (refreshToken: string) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", refreshEncryptionKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(refreshToken, "utf8"),
    cipher.final(),
  ]);

  return { iv, ciphertext, authTag: cipher.getAuthTag() };
}

const refreshAccessToken = async (session: Session): Promise<void> => {
  const { iv, ciphertext, authTag } = session.encryptedRefreshToken;
  const decipher = createDecipheriv("aes-256-gcm", refreshEncryptionKey, iv);
  decipher.setAuthTag(authTag);

  const refreshToken = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");

  const tokens = await oidc.refreshTokenGrant(keycloak, refreshToken);

  if (!tokens.expires_in || tokens.expires_in < 0) {
    throw new Error("Refresh response is missing a valid access token lifetime");
  }

  if (tokens.refresh_token) {
    session.encryptedRefreshToken = encryptRefreshToken(tokens.refresh_token);
  }
  session.accessToken = tokens.access_token;
  session.accessExpiresAt = Date.now() + tokens.expires_in * 1000;
  console.info("Access token refreshed");
}

app.get("/auth/login", async (_request, response) => {
  const loginId = randomUUID();
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const codeVerifier = oidc.randomPKCECodeVerifier();
  const codeChallenge = await oidc.calculatePKCECodeChallenge(codeVerifier);

  const authorizationUrl = oidc.buildAuthorizationUrl(keycloak, {
    redirect_uri: CALLBACK_URL,
    scope: "openid",
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });

  loginAttempts.set(loginId, {
    state,
    nonce,
    codeVerifier,
    expiresAt: Date.now() + LOGIN_LIFETIME_MS,
  });
  setTimeout(() => loginAttempts.delete(loginId), LOGIN_LIFETIME_MS).unref();

  response.set("Cache-Control", "no-store");
  response.cookie(LOGIN_COOKIE, loginId, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: LOGIN_LIFETIME_MS,
  });
  response.redirect(authorizationUrl.href);
});

app.get("/auth/callback", async (request, response) => {
  response.set("Cache-Control", "no-store");

  const cookies = parseCookies(request.headers.cookie ?? "");
  const loginId = cookies[LOGIN_COOKIE];
  const attempt = loginId ? loginAttempts.get(loginId) : undefined;

  if (!loginId || !attempt || attempt.expiresAt <= Date.now()) {
    response.status(400).json({ error: "Login attempt missing or expired" });
    return;
  }

  loginAttempts.delete(loginId);
  response.clearCookie(LOGIN_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
  });

  const callbackUrl = new URL(CALLBACK_URL);
  callbackUrl.search = new URL(request.originalUrl, CALLBACK_URL).search;

  try {
    const tokens = await oidc.authorizationCodeGrant(keycloak, callbackUrl, {
      expectedState: attempt.state,
      expectedNonce: attempt.nonce,
      pkceCodeVerifier: attempt.codeVerifier,
    });
    const claims = tokens.claims();

    console.info("OIDC token metadata", {
      accessTtlSeconds: tokens.expires_in,
      hasRefreshToken: Boolean(tokens.refresh_token),
    }, {
      claims: JSON.stringify(claims)
    });


    if (!tokens.refresh_token || !tokens.expires_in) {
      response.status(502).json({ error: "Incomplete token response" });
      return;
    }

    const sessionId = randomUUID();
    const now = Date.now();

    sessions.set(sessionId, {
      accessToken: tokens.access_token,
      accessExpiresAt: now + tokens.expires_in * 1000,
      encryptedRefreshToken: encryptRefreshToken(tokens.refresh_token),
      expiresAt: now + SESSION_LIFETIME_MS,
    });
    setTimeout(() => sessions.delete(sessionId), SESSION_LIFETIME_MS).unref();

    response.cookie(SESSION_COOKIE, sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_LIFETIME_MS,
    });


  } catch (error) {
    if (error instanceof oidc.ResponseBodyError) {
      console.error("[DEBUG-oidc-callback]", error.status, error.error);
    } else {
      console.error("[DEBUG-oidc-callback]", error instanceof Error ? error : "UnknownError");
    }

    response.status(400).json({ error: "Login could not be completed" });
    return;
  }

  response.json({ status: "authenticated" });
});

app.get("/auth/session", async (request, response) => {
  response.set("Cache-Control", "no-store");

  const cookies = parseCookies(request.headers.cookie ?? "");
  const sessionId = cookies[SESSION_COOKIE];
  const session = sessionId ? sessions.get(sessionId) : undefined;

  if (!sessionId || !session || session.expiresAt <= Date.now()) {
    response.status(401).json({ authenticated: false });
    return;
  }

  if (session.accessExpiresAt <= Date.now()) {
    session.refreshInProgress ??= refreshAccessToken(session).finally(() => {
      delete session.refreshInProgress;
    });

    try {
      await session.refreshInProgress;
    } catch (error) {
      if (error instanceof oidc.ResponseBodyError && error.error === "invalid_grant") {
        sessions.delete(sessionId);
        response.status(401).json({ authenticated: false });
        return;
      }

      response.status(503).json({ error: "Token refresh failed" });
      return;
    }
  }

  if (sessions.get(sessionId) !== session || session.expiresAt <= Date.now()) {
    response.status(401).json({ authenticated: false });
    return;
  }

  response.json({ authenticated: true });
})


app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});




const server = createServer(
  {
    key: readFileSync(new URL("../.certs/localhost-key.pem", import.meta.url)),
    cert: readFileSync(new URL("../.certs/localhost.pem", import.meta.url)),
  },
  app,
);

server.listen(PORT, HOST, () => {
  console.log(`bionicpro-auth listening on https://localhost:${PORT}`);
});
