import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { Shell } from "@/components/Shell";
import { FeedbackClient } from "./FeedbackClient";
import "./feedback.css";

export default async function FeedbackPage() {
  const user = await getPageUser();
  if (!user) redirect("/login?redirect=/feedback");
  return (
    <Shell user={user} active="home" title="留言板" back={{ href: "/", label: "首页" }}>
      <FeedbackClient meId={user.id} />
    </Shell>
  );
}
