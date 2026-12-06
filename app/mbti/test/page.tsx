import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { Shell } from "@/components/Shell";
import { MbtiTest } from "./MbtiTest";
import "../mbti.css";

export default async function MbtiTestPage() {
  const user = await getPageUser();
  if (!user) redirect("/login?redirect=/mbti/test");
  return (
    <Shell user={user} active="home" title="人格测试" back={{ href: "/mbti", label: "MBTI" }}>
      <MbtiTest />
    </Shell>
  );
}
