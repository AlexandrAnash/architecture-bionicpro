export async function fetchYandexProfile(
  brokerTokenUrl: URL,
  keycloakAccessToken: string,
) {
  const brokerResponse = await fetch(brokerTokenUrl, {
    headers: { Authorization: `Bearer ${keycloakAccessToken}` },
    signal: AbortSignal.timeout(5_000),
  });

  if (!brokerResponse.ok) {
    throw new Error(`Keycloak broker returned HTTP ${brokerResponse.status}`);
  }

  const brokerToken = (await brokerResponse.json()) as {
    access_token?: unknown;
  } | null;

  const yandexAccessToken = brokerToken?.access_token;
  if (typeof yandexAccessToken !== "string" || !yandexAccessToken) {
    throw new Error("Keycloak broker did not return a Yandex access token");
  }

  const profileResponse = await fetch("https://login.yandex.ru/info", {
    headers: { Authorization: `OAuth ${yandexAccessToken}` },
    signal: AbortSignal.timeout(5_000),
  });

  if (!profileResponse.ok) {
    throw new Error(`Yandex profile API returned HTTP ${profileResponse.status}`);
  }

  const profile = (await profileResponse.json()) as {
    id?: unknown;
    login?: unknown;
    default_email?: unknown;
  } | null;

  if (typeof profile?.id !== "string" || !profile.id) {
    throw new Error("Yandex profile is missing its user ID");
  }

  return {
    provider: "yandex",
    providerUserId: profile.id,
    login: typeof profile.login === "string" ? profile.login : null,
    email: typeof profile.default_email === "string" ? profile.default_email : null,
  };
}
