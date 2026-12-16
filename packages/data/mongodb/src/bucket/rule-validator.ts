import {Injectable} from "@nestjs/common";
import {categorizePropertyMap} from "@spica-server/bucket-common";
import {DatabaseService, ObjectId} from "@spica-server/database";
import {idOf} from "@spica-server/data";
import * as expression from "@spica-server/expression";
import {Bucket, BucketRuleValidator} from "@spica-server/interface-bucket";

const SCALAR_TYPES = ["string", "number", "boolean", "date"];

@Injectable()
export class MongoBucketRuleValidator implements BucketRuleValidator {
  constructor(private readonly db: DatabaseService) {}

  async validateReadRule(bucket: Bucket): Promise<void> {
    const propertyMap = expression.extractPropertyMap(bucket.acl.read);
    expression.aggregate(
      bucket.acl.read,
      {
        auth: {
          identifier: "",
          policies: []
        },
        document: {}
      },
      "match"
    );

    const {documentPropertyMap} = categorizePropertyMap(propertyMap);
    for (const path of documentPropertyMap) {
      await this.assertResolvable(bucket, path);
    }
  }

  // MongoDB has never checked field level rules when a bucket is saved, and rules that saved before
  // must keep saving.
  async validateFieldRules(): Promise<void> {}

  private async assertResolvable(bucket: Bucket, path: string[]) {
    let properties: Record<string, any> | undefined = bucket.properties;

    for (const [index, segment] of path.entries()) {
      const property = properties?.[segment];
      const isLast = index == path.length - 1;
      if (!property || isLast) {
        return;
      }

      const name = path.slice(0, index + 1).join(".");
      if (property.type == "relation") {
        const related = await this.findBucket(bucket, property.bucketId);
        if (!related) {
          throw new Error(`"${name}" is a relation to a bucket that does not exist.`);
        }
        properties = related.properties;
      } else if (property.type == "object") {
        properties = property.properties;
      } else if (property.type == "array" && property.items?.type == "object") {
        properties = property.items.properties;
      } else if (SCALAR_TYPES.includes(property.type)) {
        throw new Error(
          `"${path.join(".")}" goes through "${name}", which is a ${property.type} and has no fields.`
        );
      } else {
        return;
      }
    }
  }

  private async findBucket(own: Bucket, bucketId: string): Promise<Bucket | undefined> {
    if (idOf(own) && String(idOf(own)) == String(bucketId)) {
      return own;
    }
    if (!ObjectId.isValid(bucketId)) {
      return undefined;
    }
    return (
      (await this.db.collection<Bucket>("buckets").findOne({_id: new ObjectId(bucketId)})) ??
      undefined
    );
  }
}
