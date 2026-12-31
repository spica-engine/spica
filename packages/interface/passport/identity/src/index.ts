import {Id} from "@spica-server/interface-data";
import {FactorMeta} from "@spica-server/interface-passport-authfactor";

export interface IdentitySettingsContents {
  schema: IdentitySchema;
}

export interface IdentitySchema {
  attributes: {
    [key: string]: any;
  };
}

export interface Identity {
  identifier: string;
  password: string;
  deactivateJwtsBefore?: number;
  policies: string[];
  authFactor?: FactorMeta;
  lastPasswords: string[];
  lastLogin: Date;
  failedAttempts: Date[];
}

export interface LoginCredentials {
  identifier: string;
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

export interface IdentityOptions {
  expiresIn: number;
  maxExpiresIn: number;
  issuer: string;
  audience?: string;
  secretOrKey: string;
  defaultIdentityIdentifier?: string;
  defaultIdentityPassword?: string;
  defaultIdentityPolicies?: string[];
  entryLimit?: number;
  blockingOptions: {
    failedAttemptLimit: number;
    blockDurationMinutes: number;
  };
  refreshTokenExpiresIn?: number;
  refreshTokenHashSecret: string;
  passwordHistoryLimit: number;
  identityRealtime: boolean;
  publicUrl?: string;
}

export interface IdentityConfigSettings {
  password?: import("@spica-server/interface-config").PasswordPolicy;
}

export const IDENTITY_OPTIONS = Symbol.for("IDENTITY_OPTIONS");
export const POLICY_PROVIDER = Symbol.for("POLICY_PROVIDER");
