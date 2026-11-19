export function chooseAgentOutboundDidId(
  assignedDidIds: string[],
  selectedDidId: string,
  defaultDidId: string | null,
): string | null {
  if (assignedDidIds.length === 0) return null;
  if (assignedDidIds.length === 1) return assignedDidIds[0] ?? null;
  if (assignedDidIds.includes(selectedDidId)) return selectedDidId;
  if (defaultDidId && assignedDidIds.includes(defaultDidId)) return defaultDidId;
  return assignedDidIds[0] ?? null;
}

export function chooseRequestedOutboundDidId(
  requestedDidId: string | null | undefined,
  allowedDidIds: string[],
  isAdmin: boolean,
): string | null {
  if (!requestedDidId) return null;
  return isAdmin || allowedDidIds.includes(requestedDidId) ? requestedDidId : null;
}