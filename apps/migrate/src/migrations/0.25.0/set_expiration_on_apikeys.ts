import {Context} from "../../migrate";

const GRACE_PERIOD_MS = 180 * 24 * 60 * 60 * 1000;

export default async function (ctx: Context) {
  await ctx.database
    .collection("apikey")
    .updateMany(
      {expires_at: {$exists: false}},
      {$set: {expires_at: new Date(Date.now() + GRACE_PERIOD_MS)}},
      {session: ctx.session}
    );
}
