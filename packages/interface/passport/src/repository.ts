import {
  DeletableById,
  ExpiringRepository,
  Id,
  ReplaceableById,
  Repository
} from "@spica-server/interface-data";
import {Strategy} from "./interface.js";

export interface StrategyRepository
  extends Repository<Strategy>, ReplaceableById<Strategy>, DeletableById {
  /**
   * Points both OAuth token requests of the strategy at the redirect uri and resolves to the
   * updated strategy.
   */
  setOAuthRedirectUri(id: Id, redirectUri: string): Promise<Strategy | null>;
}

export const STRATEGY_REPOSITORY = Symbol.for("STRATEGY_REPOSITORY");

export type StrategyLoginSubject = "user" | "identity";

export interface StrategyLogin {
  state: string;
  strategy: string;
  subject: StrategyLoginSubject;
  secret: string;
  redirectUrl: string;
  claimed: boolean;
  code?: string;
  account?: string;
  expiresAt: Date;
  created_at: Date;
}

export interface StrategyLoginRepository extends ExpiringRepository {
  add(login: StrategyLogin): Promise<void>;
  /** Resolves to the pending login only for the first caller. */
  claim(
    target: Pick<StrategyLogin, "state" | "strategy" | "subject">
  ): Promise<StrategyLogin | null>;
  authorize(
    state: string,
    grant: Required<Pick<StrategyLogin, "code" | "account" | "expiresAt">>
  ): Promise<void>;
  /** Removes the login that matches every field, so a code can be used only once. */
  redeem(
    target: Pick<StrategyLogin, "state" | "subject" | "secret"> & {code: string}
  ): Promise<StrategyLogin | null>;
}

export const STRATEGY_LOGIN_REPOSITORY = Symbol.for("STRATEGY_LOGIN_REPOSITORY");
