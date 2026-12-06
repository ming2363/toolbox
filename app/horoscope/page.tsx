import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { getSign } from "@/lib/server/horoscope";
import { Shell } from "@/components/Shell";
import { HoroscopeApp } from "./HoroscopeApp";
import "./horoscope.css";

export default async function HoroscopePage() {
  const user = await getPageUser();
  if (!user) redirect("/login?redirect=/horoscope");
  const sign = await getSign(user.id);
  return (
    <Shell user={user} active="home" title="星座运势" back={{ href: "/", label: "首页" }} withRail>
      <HoroscopeApp initialSign={sign} />
    </Shell>
  );
}
