const KEYWORDS_BY_TYPE: Record<string, string[]> = {
  required: ["object"],
  properties: ["object"],
  items: ["array", "multiselect"],
  minItems: ["array", "multiselect"],
  maxItems: ["array", "multiselect"],
  uniqueItems: ["array", "multiselect"],
  minimum: ["number"],
  maximum: ["number"],
  pattern: ["string", "textarea", "richtext", "color", "storage"]
};

export function findSchemaProblems(property: any, path = property?.title ?? "field"): string[] {
  if (!property || typeof property !== "object") return [];
  const problems: string[] = [];
  const type = property.type;

  for (const [keyword, types] of Object.entries(KEYWORDS_BY_TYPE)) {
    if (property[keyword] !== undefined && !types.includes(type)) {
      problems.push(`${path}: "${keyword}" is not allowed on a ${type} field`);
    }
  }

  if (Array.isArray(property.required)) {
    const known = Object.keys(property.properties ?? {});
    for (const name of property.required) {
      if (!known.includes(name)) problems.push(`${path}: required field "${name}" does not exist`);
    }
  }

  for (const [key, child] of Object.entries(property.properties ?? {})) {
    problems.push(...findSchemaProblems(child, `${path}.${key}`));
  }
  if (property.items && typeof property.items === "object") {
    problems.push(...findSchemaProblems(property.items, `${path}[]`));
  }
  return problems;
}
