/**
 * Server-only environment access. Anything prefixed NEXT_PUBLIC_ is compiled into the browser bundle,
 * so secrets must never use that prefix. Features whose secret is missing are hidden, not half-working.
 */
const PUBLIC_PREFIX = "NEXT_PUBLIC_";
const SECRET_HINT = /(SECRET|SERVICE_ROLE|PRIVATE|TOKEN|API_KEY|PASSWORD)/;

export function requireServerEnv(name: string, env: Record<string, string | undefined> = process.env): string {
  if (name.startsWith(PUBLIC_PREFIX)) throw new Error(`${name} is public; server secrets must not use ${PUBLIC_PREFIX}`);
  const value = env[name];
  if (!value) throw new Error(`Missing required env var ${name}`); // fail loudly, name the variable
  return value;
}

/** Build-time guard: no NEXT_PUBLIC_ variable may look like a secret. */
export function leakedPublicSecrets(env: Record<string, string | undefined>): string[] {
  return Object.keys(env).filter((k) => k.startsWith(PUBLIC_PREFIX) && SECRET_HINT.test(k));
}

export function featureEnabled(required: string[], env: Record<string, string | undefined> = process.env): boolean {
  return required.every((k) => !!env[k]);
}
