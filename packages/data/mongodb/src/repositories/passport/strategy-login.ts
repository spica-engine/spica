import {Injectable} from "@nestjs/common";
import {BaseCollection, DatabaseService} from "@spica-server/database";
import {StrategyLogin, StrategyLoginRepository} from "@spica-server/interface-passport";

const RETENTION_SECONDS = 15 * 60;

@Injectable()
export class MongoStrategyLoginRepository
  extends BaseCollection<StrategyLogin>("strategy_login")
  implements StrategyLoginRepository
{
  constructor(db: DatabaseService) {
    super(db);
  }

  async applyExpiry() {
    await this.upsertTTLIndex(RETENTION_SECONDS);
    this.createIndex({state: 1}, {unique: true});
  }

  async add(login: StrategyLogin) {
    await this.insertOne(login);
  }

  claim(target: Pick<StrategyLogin, "state" | "strategy" | "subject">) {
    return this.findOneAndUpdate({...target, claimed: false}, {$set: {claimed: true}});
  }

  async authorize(
    state: string,
    grant: Required<Pick<StrategyLogin, "code" | "account" | "expiresAt">>
  ) {
    await this.updateOne({state}, {$set: grant});
  }

  redeem(target: Pick<StrategyLogin, "state" | "subject" | "secret"> & {code: string}) {
    return this.findOneAndDelete(target);
  }
}
