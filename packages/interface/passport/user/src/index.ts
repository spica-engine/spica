import {Id, Keyed} from "@spica-server/interface-data";
import {EncryptedData} from "@spica-server/core-encryption";
import {FactorMeta} from "@spica-server/interface-passport-authfactor";

export type SignUpStrategy = Keyed<{
  title: string;
  type: string;
}>;

export interface User {
  username: string;
  password: string;
  deactivateJwtsBefore?: number;
  policies: string[];
  authFactor?: FactorMeta;
  lastPasswords: string[];
  lastLogin: Date;
  failedAttempts: Date[];
  bannedUntil?: Date;
  email?: EncryptedData<true>;
  email_verified_at?: Date;
  phone?: EncryptedData<true>;
  phone_verified_at?: Date;
  attributes?: Record<string, unknown>;
  signUpStrategy?: SignUpStrategy;
}

export interface LoginCredentials {
  username: string;
  password: string;
  state?: string;
  code?: string;
  secret?: string;
  expires?: number;
}

export interface Service {
  $resource: string;
  $format?: string;
  title: string;
  actions: string[];
}

export interface PaginationResponse<T> {
  meta: {total: number};
  data: T[];
}

export interface UserOptions {
  expiresIn: number;
  maxExpiresIn: number;
  issuer: string;
  audience?: string;
  secretOrKey: string;
  entryLimit?: number;
  blockingOptions: {
    failedAttemptLimit: number;
    blockDurationMinutes: number;
  };
  refreshTokenExpiresIn?: number;
  refreshTokenHashSecret: string;
  verificationCodeExpiresIn?: number;
  passwordHistoryLimit: number;
  userRealtime: boolean;
  verificationHashSecret?: string;
  providerEncryptionSecret?: string;
  providerHashSecret?: string;
  publicUrl?: string;
}

export interface UserVerification {
  userId: Id;
  destination: string;
  attempts: number;
  code: string;
  strategy: string;
  purpose: string;
  is_used: boolean;
  requestCount?: number;
}

export interface RateLimitGroupConfig {
  limit: number;
  ttl: number;
}

export interface RateLimitConfig {
  login?: RateLimitGroupConfig;
  providerVerification?: RateLimitGroupConfig;
  forgotPassword?: RateLimitGroupConfig;
  refreshToken?: RateLimitGroupConfig;
  createUser?: RateLimitGroupConfig;
}

export interface UserConfigSettings {
  verificationProcessMaxAttempt: number;
  password?: import("@spica-server/interface-config").PasswordPolicy;
  passwordlessLogin?: PasswordlessLoginConfig;
  resetPasswordProvider?: Array<{
    provider: "email" | "phone";
    strategy: string;
    url?: string;
  }>;
  providerVerificationConfig?: Array<{
    provider: "email" | "phone";
    strategy: "Otp" | "MagicLink";
    url?: string;
  }>;
  loginRedirectUrls?: Array<{url: string}>;
  rateLimits?: RateLimitConfig;
}
export interface PasswordlessLoginConfig {
  passwordlessLoginProvider: Array<{
    provider: "email" | "phone";
    strategy: string;
    url?: string;
  }>;
}
export const USER_OPTIONS = Symbol.for("USER_OPTIONS");
export const POLICY_PROVIDER = Symbol.for("POLICY_PROVIDER");

export type DecryptedUser = Omit<User, "email" | "phone"> & {
  email?: string;
  email_verified_at?: Date;
  phone?: string;
  phone_verified_at?: Date;
};

export type UserSelfUpdate = {password: string};
