
export interface ApikeyAsset {
  schema: ApiKey;
}

export interface ApiKey {
  key?: string;
  name: string;
  description?: string;
  policies: Array<string>;
  active: boolean;
  expires_at?: Date | string;
  last_used_at?: Date | string;
}
