import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { Shell } from "@/components/Shell";
import { MbtiResult } from "../../MbtiResult";
import "../../mbti.css";

export default async function MbtiResultPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getPageUser();
  if (!user) redirect("/login");
  const { id } = await params;
  return (
    <Shell user={user} active="home" title="测试结果" back={{ href: "/mbti", label: "MBTI" }}>
      <MbtiResult id={id} />
    </Shell>
  );
}
