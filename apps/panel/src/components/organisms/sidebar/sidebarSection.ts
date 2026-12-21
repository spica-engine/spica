const pathToSidebarId: Array<[RegExp, string]> = [
  [/^\/(bucket|diagram)(\/|$)/, "bucket"],
  [/^\/function/, "function"],
  [/^\/passport\/observability(\/|$)/, "observability"],
  [/^\/(passport|activity)(\/|$)/, "accessManagement"],
  [/^\/config(\/|$)/, "config"],
  [/^\/webhook(\/|$)/, "webhook"],
  [/^\/storage(\/|$)/, "storage"],
  [/^\/dashboard(\/|$)/, "dashboard"]
];

export function getSectionIdForPath(pathname: string): string | undefined {
  return pathToSidebarId.find(([pattern]) => pattern.test(pathname))?.[1];
}

export function getActiveItemFromPath<T extends {id: string; separator?: true}>(
  pathname: string,
  items: T[]
): T {
  const sectionId = getSectionIdForPath(pathname);
  const found = sectionId ? items.find(item => item.id === sectionId) : undefined;
  return found ?? items.find(item => !item.separator) ?? items[0];
}
