import util from "util";
import {mongodb, _mongodb} from "./mongo";

export const objectId = util.deprecate((id?: string | number | _mongodb.ObjectId) => {
  if (typeof id === "number") {
    return mongodb.ObjectId.createFromTime(id);
  }
  return new mongodb.ObjectId(id);
}, "objectId is deprecated, please replace it with ObjectId class.");

export const ObjectId = mongodb.ObjectId;
