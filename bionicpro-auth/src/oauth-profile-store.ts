import { DatabaseSync } from "node:sqlite";

type OAuthProfile = {
  provider: string;
  providerUserId: string;
  login: string | null;
  email: string | null;
};

const database = new DatabaseSync(process.env.OAUTH_DB_PATH ?? "oauth.sqlite");

database.exec(`
  CREATE TABLE IF NOT EXISTS oauth_profiles (
    provider TEXT NOT NULL,
    provider_user_id TEXT NOT NULL,
    login TEXT,
    email TEXT,
    PRIMARY KEY (provider, provider_user_id)
  )
`);

const upsertProfile = database.prepare(`
  INSERT INTO oauth_profiles (provider, provider_user_id, login, email)
  VALUES (?, ?, ?, ?)
  ON CONFLICT (provider, provider_user_id) DO UPDATE SET
    login = excluded.login,
    email = excluded.email
`);

export function saveOAuthProfile(profile: OAuthProfile): void {
  upsertProfile.run(
    profile.provider,
    profile.providerUserId,
    profile.login,
    profile.email,
  );
}
