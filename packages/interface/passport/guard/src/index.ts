import {ExecutionContext} from "@nestjs/common";

export enum ReqAuthStrategy {
  APIKEY = "APIKEY",
  IDENTITY = "IDENTITY",
  USER = "USER"
}
export interface Statement {
  action: string;
  resource: {
    include: string[];
    exclude: string[];
  };
  module: string;
  condition?: string;
}

export interface PrepareUser {
  (request: any): any;
}

export interface IGuardService {
  checkAuthorization({
    request,
    response,
    actions,
    options,
    format
  }: {
    request: any;
    response: any;
    actions: string | string[];
    options?: {resourceFilter: boolean};
    format?: string;
  }): Promise<boolean>;

  checkAuthentication({
    request,
    response,
    allowedStrategies
  }: {
    request: any;
    response: any;
    allowedStrategies?: string[];
  });
}

// Since we can not depend on since
export type PolicyResolver<T = unknown> = (ids: string[]) => Promise<T[]>;

export type ResourceFilterOptions = {pure: true} | {collection: string};

export type ResourceFilterFunction = (data: ResourceFilterOptions, ctx: ExecutionContext) => {};

/**
 * Since we can not depend on policy service directly cause it would create a circular dependency,
 * we have to depend on a factory function that resolves policy ids to real policy objects
 */
export const POLICY_RESOLVER = Symbol.for("POLICY_RESOLVER");
