export function getPublicAppOrigin(
  headers: { get(name: string): string | null },
  env?: Record<string, string | undefined>,
): string;
