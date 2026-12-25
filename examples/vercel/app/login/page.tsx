import { safeNext } from "../../lib/route-policy";

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  return (
    <main>
      <h1>Sign in</h1>
      {/* Placeholder: wire your auth provider here. `next` goes through the open-redirect guard first. */}
      <a href={safeNext(typeof next === "string" ? next : null)}>Continue</a>
    </main>
  );
}
