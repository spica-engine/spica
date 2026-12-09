import {Inject, Injectable} from "@nestjs/common";
import {ids, idOf} from "@spica-server/data";
import {
  IncomingCustomOAuth,
  IncomingOAuthPreset,
  OAuthRequestDetails,
  OAuthStrategy,
  OAuthStrategyService,
  Strategy,
  PassportOptions,
  PASSPORT_OPTIONS,
  REQUEST_SERVICE
} from "@spica-server/interface-passport";
import {StrategyRepository} from "@spica-server/interface-passport";
import {RequestService} from "../../../options.js";
import {v4 as uuidv4} from "uuid";

const STRATEGY_COLLECTION = "strategy";

// Stored params may already contain percent-escapes, so only unsafe characters are encoded.
export function encodeQueryValue(value: unknown) {
  return encodeURI(String(value)).replace(/%25([0-9a-f]{2})/gi, "%$1");
}

@Injectable()
export class CustomOAuthService implements OAuthStrategyService {
  readonly type = "oauth";

  protected _idp = "custom";
  get idp() {
    return this._idp;
  }

  constructor(
    private strategies: StrategyRepository,
    @Inject(PASSPORT_OPTIONS) private options: PassportOptions,
    @Inject(REQUEST_SERVICE) private req: RequestService
  ) {}

  async getToken(strategy: OAuthStrategy, code?: string) {
    strategy.options.access_token.params = {
      ...(strategy.options.access_token.params || {}),
      code
    };

    const tokenResponse = await this.sendRequest(strategy.options.access_token);
    if (!tokenResponse.access_token) {
      throw Error("Access token could not find.");
    }
    return tokenResponse;
  }

  getIdentifier(strategy: OAuthStrategy, tokenResponse) {
    strategy.options.identifier.headers = {
      ...(strategy.options.identifier.headers || {}),
      Authorization: `Bearer ${tokenResponse.access_token}`
    };

    return this.sendRequest(strategy.options.identifier).then(user => {
      return {user, attributes: this.pickAttributes(strategy, user)};
    });
  }

  protected getAttributeMapping(strategy: OAuthStrategy): Record<string, string> {
    return strategy.options.attributes || {};
  }

  protected pickAttributes(strategy: OAuthStrategy, user: unknown): Record<string, unknown> {
    if (!user || typeof user != "object") {
      return {};
    }

    return Object.fromEntries(
      Object.entries(this.getAttributeMapping(strategy))
        .filter(([, field]) => Object.prototype.hasOwnProperty.call(user, field))
        .map(([attribute, field]) => [attribute, user[field]])
    );
  }

  async assert(strategy: OAuthStrategy, body?: unknown, code?: string): Promise<any> {
    const tokenResponse = await this.getToken(strategy, code);
    return this.getIdentifier(strategy, tokenResponse);
  }

  getLoginUrl(strategy: OAuthStrategy): {url: string; state: string} {
    let url = strategy.options.code.base_url;

    const params = [];

    for (const [param, value] of Object.entries(strategy.options.code.params)) {
      params.push(`${param}=${encodeQueryValue(value)}`);
    }

    const state = uuidv4();

    params.push(`state=${state}`);

    url = `${url}?${params.join("&")}`;

    return {url, state};
  }

  getStrategy(id: string): Promise<Strategy> {
    return this.strategies.findById(
      ids().forCollection(STRATEGY_COLLECTION).parse(id)
    ) as Promise<OAuthStrategy>;
  }

  prepareToInsert(strategy: IncomingCustomOAuth | IncomingOAuthPreset) {
    return strategy as OAuthStrategy;
  }

  afterInsert(strategy: OAuthStrategy): Promise<Strategy> {
    const redirectUri = `${this.options.publicUrl}/passport/user/strategy/${idOf(strategy)}/complete`;
    return this.strategies.setOAuthRedirectUri(
      ids().forCollection(STRATEGY_COLLECTION).parse(idOf(strategy)),
      redirectUri
    );
  }

  sendRequest(requestDetails: OAuthRequestDetails): Promise<any> {
    return this.req.request({
      url: requestDetails.base_url,
      params: requestDetails.params,
      method: requestDetails.method,
      headers: requestDetails.headers,
      data: requestDetails.data,
      responseType: "json"
    });
  }
}
