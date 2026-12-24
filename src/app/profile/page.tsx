import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { profileView } from "@/lib/commerce";
import ProfileEditor from "@/components/ProfileEditor";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const u = await currentUser();
  if (!u) redirect("/");
  return <ProfileEditor initial={profileView(u)} email={u.email} />;
}
