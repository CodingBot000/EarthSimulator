export const cityIdFromInstance = (cityIds: readonly string[], instanceId: number | undefined) => {
  if (instanceId === undefined || !Number.isInteger(instanceId) || instanceId < 0) return null;
  return cityIds[instanceId] ?? null;
};
