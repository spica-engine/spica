import {Inject, Injectable} from "@nestjs/common";
import {PassportStrategy} from "@nestjs/passport";
import passport from "passport";
import {ExtractJwt} from "passport-jwt";
import {idOf} from "@spica-server/data";
import {APIKEY_REPOSITORY, ApiKey, ApiKeyRepository} from "@spica-server/interface-passport-apikey";
import {isExpired, LAST_USED_REFRESH_INTERVAL_MS} from "./expiry.js";

class _ApiKeyStrategy extends passport.Strategy {
  constructor(
    private tokenExtractor: (req) => string,
    private callback: Function
  ) {
    super();
  }

  authenticate(req: any) {
    const token = this.tokenExtractor(req);
    if (!token) {
      this["fail"](new Error("No auth token"));
    } else {
      this.callback(token, (err, key, reason) => {
        if (err) {
          this["error"](err);
        } else if (!key) {
          this["fail"](reason);
        } else {
          this["success"](key, reason);
        }
      });
    }
  }
}

@Injectable()
export class ApiKeyStrategy extends PassportStrategy(_ApiKeyStrategy, "apikey") {
  constructor(@Inject(APIKEY_REPOSITORY) private apiKeys: ApiKeyRepository) {
    super(ExtractJwt.fromAuthHeaderWithScheme("APIKEY"));
  }
  async validate(key: string) {
    const apiKey = await this.apiKeys.findActiveByKey(key);
    if (!apiKey || isExpired(apiKey)) {
      return null;
    }
    this.recordUsage(apiKey);
    return apiKey;
  }

  private recordUsage(apiKey: ApiKey) {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - LAST_USED_REFRESH_INTERVAL_MS);
    if (apiKey.last_used_at && new Date(apiKey.last_used_at) >= staleBefore) {
      return;
    }
    this.apiKeys.markUsed(idOf(apiKey), now, staleBefore).catch(() => undefined);
  }
}
