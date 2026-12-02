import { redirect } from "next/navigation";
import { GoogleLoginCard } from "@/components/auth/google-login-card";
import { getActiveServerSession, getConfiguredGoogleClientId, OWNER_EMAIL } from "@/lib/users";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [session, clientId, query] = await Promise.all([
    getActiveServerSession().catch(() => null),
    getConfiguredGoogleClientId().catch(() => null),
    searchParams,
  ]);

  if (session) {
    redirect(query.next && query.next.startsWith("/") ? query.next : "/");
  }

  return (
    <GoogleLoginCard
      initialClientId={clientId}
      ownerEmail={OWNER_EMAIL}
      nextPath={query.next || "/"}
    />
  );
}
