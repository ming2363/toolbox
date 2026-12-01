import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { Shell } from "@/components/Shell";
import { MeClient } from "./MeClient";

export default async function MePage() {
  const user = await getPageUser();
  if (!user) redirect("/login?redirect=/me");
  return (
    <Shell user={user} active="me" title="个人中心" back={{ href: "/", label: "首页" }}>
      <MeClient user={user} />
    </Shell>
  );
}
