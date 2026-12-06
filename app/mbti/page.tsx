import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { Shell } from "@/components/Shell";
import { MbtiHome } from "./MbtiHome";
import "./mbti.css";

export default async function MbtiPage() {
  const user = await getPageUser();
  if (!user) redirect("/login?redirect=/mbti");
  return (
    <Shell user={user} active="home" title="MBTI 人格测试" back={{ href: "/", label: "首页" }} withRail>
      <MbtiHome />
    </Shell>
  );
}
