import {assignId, ids, idOf, stripId} from "@spica-server/data";
import {Id} from "@spica-server/interface-data";
import {PolicyService} from "./policy.service.js";
import {changeFactory, Policy} from "@spica-server/interface-passport-policy";
import {BadRequestException, NotFoundException} from "@nestjs/common";
import {
  createDuplicatedActionsErrorMessage,
  getDuplicatedActionMaps,
  getInvalidConditionMessages
} from "./utility.js";

export async function find(ps: PolicyService, filter: object, limit?: number, skip?: number) {
  return ps.paginate(filter, limit, skip);
}

const policyIds = () => ids().forCollection("policies");

export function findOne(ps: PolicyService, id: Id) {
  return ps.findById(id);
}

function assertValidStatements(policy: Policy) {
  const duplicatedActionMaps = getDuplicatedActionMaps(policy);

  if (duplicatedActionMaps.length) {
    const message = createDuplicatedActionsErrorMessage(duplicatedActionMaps);
    throw new BadRequestException(message);
  }

  const invalidConditions = getInvalidConditionMessages(policy);

  if (invalidConditions.length) {
    throw new BadRequestException(invalidConditions.join("\n"));
  }
}

export async function insert(ps: PolicyService, body: Policy) {
  assertValidStatements(body);
  if (idOf(body)) {
    assignId(body, policyIds().parse(idOf(body)));
  }
  return ps.insert(body);
}

export async function replace(ps: PolicyService, policy: Policy) {
  assertValidStatements(policy);

  const id = policyIds().parse(idOf(policy));
  stripId(policy);
  const res = await ps.replaceById(id, policy);

  if (!res) {
    throw new NotFoundException(`Policy with ID ${id} not found`);
  }
  return res;
}

export async function remove(
  ps: PolicyService,
  id: Id,
  apikeyFinalizer: changeFactory,
  identityFinalizer: changeFactory
) {
  if (apikeyFinalizer) {
    await apikeyFinalizer(id.toString());
  }

  if (identityFinalizer) {
    await identityFinalizer(id.toString());
  }

  const res = await ps.deleteById(id);

  if (!res) {
    throw new NotFoundException(`Policy with ID ${id} not found`);
  }
  return res;
}
