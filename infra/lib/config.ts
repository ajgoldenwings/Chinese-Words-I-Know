/** Reads a required setting. Locally it comes from infra/.env.local, in GitHub Actions from repository variables. */
export function required(name: string, value: string | undefined = process.env[name]): string {
  if (!value) throw new Error(`Missing ${name}. See infra/.env.example.`);
  return value;
}

/** Reads an optional setting. An empty string (an unset GitHub variable) counts as not set. */
export function optional(name: string): string | undefined {
  return process.env[name] || undefined;
}
