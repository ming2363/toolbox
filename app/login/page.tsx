import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { safeRedirect } from "@/lib/server/auth/redirect";
import { LoginForm } from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ redirect?: string }> }) {
  const target = safeRedirect((await searchParams).redirect);
  if (await getPageUser()) redirect(target);
  return <LoginForm redirectTo={target} />;
}
