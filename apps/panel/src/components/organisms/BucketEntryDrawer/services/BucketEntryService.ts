import type {Properties} from "src/store/api/bucketApi";
import type {FieldRegistry} from "src/domain/fields/types";
import {BucketEntryValidator, type ValidationResult} from "./BucketEntryValidator";
import {BucketEntryTransformer} from "./BucketEntryTransformer";
import {describeApiError} from "./apiErrors";

export interface IBucketApiClient {
  createEntry(bucketId: string, data: Record<string, any>): Promise<any>;
}

export interface SubmitResult {
  success: boolean;
  data?: any;
  error?: string;
}

export class BucketEntryService {
  private validator: BucketEntryValidator;
  private transformer: BucketEntryTransformer;

  constructor(
    private fieldRegistry: FieldRegistry,
    private apiClient: IBucketApiClient
  ) {
    this.validator = new BucketEntryValidator(fieldRegistry);
    this.transformer = new BucketEntryTransformer(fieldRegistry);
  }

  validate(
    value: Record<string, any>,
    properties: Properties,
    requiredFields: string[]
  ): ValidationResult {
    return this.validator.validate(value, properties, requiredFields);
  }


  findFirstErrorId(
    errors: Record<string, any>,
    properties: Properties
  ): string | null {
    return this.validator.findFirstErrorId(errors, properties);
  }


  generateInitialValues(properties: Properties): Record<string, any> {
    return this.transformer.generateInitialValues(properties);
  }


  async submitEntry(
    bucketId: string,
    value: Record<string, any>,
    properties: Properties,
    requiredFields: string[]
  ): Promise<SubmitResult> {
    try {
      const cleaned = this.prepareData(value, properties, requiredFields);
      const result = await this.apiClient.createEntry(bucketId, cleaned);

      return {
        success: true,
        data: result
      };
    } catch (error) {
      return {
        success: false,
        error: describeApiError(error, "Failed to create entry")
      };
    }
  }

  prepareData(
    value: Record<string, any>,
    properties: Properties,
    requiredFields: string[],
    original?: Record<string, any> | null
  ): Record<string, any> {
    const normalized = this.transformer.normalizeForSave(value, properties);
    return this.transformer.cleanAllValues(normalized, properties, requiredFields, original);
  }

  toMergePatch(
    prepared: Record<string, any>,
    original: Record<string, any> | null | undefined,
    properties: Properties
  ): Record<string, any> {
    return this.transformer.toMergePatch(prepared, original, properties);
  }
}

