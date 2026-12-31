import {defineEntity, now} from "@spica-server/data-postgresql-orm";
import {ApiKey} from "@spica-server/interface-passport-apikey";
import {Identity} from "@spica-server/interface-passport-identity";
import {Policy} from "@spica-server/interface-passport-policy";
import {RefreshToken} from "@spica-server/interface-passport-refresh_token";
import {Id} from "@spica-server/interface-data";
import {Strategy, StrategyLogin} from "@spica-server/interface-passport";
import {User, UserVerification} from "@spica-server/interface-passport-user";

export type StoredVerification = UserVerification & {id?: Id; provider?: string};

const encryptedWithHash = {
  encrypted: {type: "text"},
  iv: {type: "text"},
  authTag: {type: "text"},
  hash: {type: "text"}
} as const;

const credentials = {
  password: {type: "text"},
  deactivateJwtsBefore: {type: "double precision"},
  policies: {type: "text[]", notNull: true, default: []},
  authFactor: {
    embedded: {
      type: {type: "text"},
      title: {type: "text"},
      description: {type: "text"},
      secret: {type: "text"},
      config: {type: "jsonb"}
    }
  },
  lastPasswords: {type: "text[]", notNull: true, default: []},
  lastLogin: {type: "timestamptz", keepNull: true},
  failedAttempts: {type: "timestamptz[]", notNull: true, default: []}
} as const;

export const identities = defineEntity<Identity>({
  table: "identities",
  columns: {
    identifier: {type: "text", notNull: true},
    ...credentials
  },
  indexes: [
    {columns: ["identifier"], unique: true},
    {columns: ["policies"], using: "gin"}
  ]
});

export const users = defineEntity<User>({
  table: "users",
  columns: {
    username: {type: "text", notNull: true},
    ...credentials,
    bannedUntil: {type: "timestamptz"},
    email: {embedded: encryptedWithHash},
    email_verified_at: {type: "timestamptz"},
    phone: {embedded: encryptedWithHash},
    phone_verified_at: {type: "timestamptz"},
    attributes: {type: "jsonb"},
    signUpStrategy: {
      embedded: {id: {type: "text", column: "id"}, title: {type: "text"}, type: {type: "text"}}
    }
  },
  indexes: [
    {columns: ["username"], unique: true},
    {columns: ["policies"], using: "gin"},
    {columns: ["email.hash"], unique: true},
    {columns: ["phone.hash"], unique: true}
  ]
});

export const verifications = defineEntity<StoredVerification>({
  table: "verifications",
  columns: {
    userId: {type: "uuid", notNull: true},
    destination: {type: "text"},
    attempts: {type: "integer"},
    code: {type: "text"},
    strategy: {type: "text", notNull: true},
    purpose: {type: "text", notNull: true},
    provider: {type: "text"},
    is_used: {type: "boolean", notNull: true, default: false},
    requestCount: {type: "integer"},
    createdAt: {type: "timestamptz", notNull: true, default: now()}
  },
  indexes: [
    {
      name: "verifications_pending_key",
      columns: ["userId", "strategy", "purpose"],
      unique: true,
      where: {is_used: false}
    },
    {columns: ["createdAt"]}
  ]
});

export const strategyLogins = defineEntity<StrategyLogin>({
  table: "strategy_logins",
  columns: {
    state: {type: "text", notNull: true},
    strategy: {type: "text", notNull: true},
    subject: {type: "text", notNull: true},
    secret: {type: "text", notNull: true},
    redirectUrl: {type: "text", notNull: true},
    claimed: {type: "boolean", notNull: true, default: false},
    code: {type: "text"},
    account: {type: "text"},
    expiresAt: {type: "timestamptz", notNull: true},
    created_at: {type: "timestamptz", notNull: true, default: now()}
  },
  indexes: [{columns: ["state"], unique: true}, {columns: ["created_at"]}]
});

export const policies = defineEntity<Policy>({
  table: "policies",
  columns: {
    name: {type: "text", notNull: true},
    description: {type: "text"},
    statement: {type: "jsonb", notNull: true, default: []}
  }
});

export const apiKeys = defineEntity<ApiKey>({
  table: "apikeys",
  columns: {
    key: {type: "text"},
    name: {type: "text", notNull: true},
    description: {type: "text"},
    policies: {type: "text[]", notNull: true, default: []},
    active: {type: "boolean", notNull: true, default: true},
    expires_at: {type: "timestamptz"},
    last_used_at: {type: "timestamptz"}
  },
  indexes: [
    {columns: ["key"], unique: true},
    {columns: ["policies"], using: "gin"}
  ]
});

export const refreshTokens = defineEntity<RefreshToken>({
  table: "refresh_tokens",
  columns: {
    identity: {type: "text", column: "identity_id"},
    user: {type: "text", column: "user_id"},
    token: {type: "text", notNull: true},
    created_at: {type: "timestamptz"},
    expired_at: {type: "timestamptz"},
    last_used_at: {type: "timestamptz"},
    disabled: {type: "boolean"}
  },
  indexes: [{columns: ["token"], unique: true}, {columns: ["expired_at"]}]
});

export const strategies = defineEntity<Strategy>({
  table: "strategies",
  columns: {
    type: {type: "text", notNull: true},
    name: {type: "text"},
    title: {type: "text"},
    icon: {type: "text"},
    options: {type: "jsonb"}
  }
});
