import {BucketSchemaExtension} from "@spica-server/interface-bucket";
import schema from "./bucket.schema.json" with {type: "json"};
import {indexWhereKeyword} from "./index-where.js";

export * from "./index-where.js";

export const mongoBucketSchema: BucketSchemaExtension = {schema, keywords: [indexWhereKeyword]};
