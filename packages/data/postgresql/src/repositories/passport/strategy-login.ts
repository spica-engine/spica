import {Inject, Injectable} from "@nestjs/common";
import {Orm} from "@spica-server/data-postgresql-orm";
import {StrategyLogin, StrategyLoginRepository} from "@spica-server/interface-passport";
import {strategyLogins} from "../../entities/index.js";
import {PostgresExpiry} from "../../expiry/expiry.js";
import {ORM} from "../../orm.js";

const RETENTION_SECONDS = 15 * 60;

@Injectable()
export class PostgresStrategyLoginRepository implements StrategyLoginRepository {
  constructor(
    @Inject(ORM) private readonly orm: Orm,
    @Inject(PostgresExpiry) private readonly expiry: PostgresExpiry
  ) {}

  async applyExpiry() {
    await this.expiry.expire(strategyLogins, "created_at", RETENTION_SECONDS);
  }

  async add(login: StrategyLogin) {
    await this.orm.insert(strategyLogins, login);
  }

  async claim(target: Pick<StrategyLogin, "state" | "strategy" | "subject">) {
    const [login] = await this.orm.updateMany(
      strategyLogins,
      {...target, claimed: false},
      {claimed: true},
      {returning: "before"}
    );
    return login ?? null;
  }

  async authorize(
    state: string,
    grant: Required<Pick<StrategyLogin, "code" | "account" | "expiresAt">>
  ) {
    await this.orm.updateMany(strategyLogins, {state}, grant);
  }

  async redeem(target: Pick<StrategyLogin, "state" | "subject" | "secret"> & {code: string}) {
    const [login] = await this.orm.deleteMany(strategyLogins, target);
    return login ?? null;
  }
}
