import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { Shell } from "@/components/Shell";
import { MbtiTest } from "./MbtiTest";
import "../mbti.css";

export default async function MbtiTestPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const user = await getPageUser();
  const kind = (await searchParams).kind === "64" ? "64" : "16";
  const path = kind === "64" ? "/mbti/test?kind=64" : "/mbti/test";
  if (!user) redirect(`/login?redirect=${encodeURIComponent(path)}`);
  return (
    <Shell user={user} active="home" title="人格测试" back={{ href: "/mbti", label: "MBTI" }}>
      <MbtiTest kind={kind} />
    </Shell>
  );
}
