import { currentUser } from "@/lib/auth";
import { profileView } from "@/lib/commerce";
import { llmConfigured } from "@/lib/llm";
import Genie from "@/components/Genie";
import Welcome from "@/components/Welcome";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await currentUser();
  if (!user) return <Welcome />;
  return <Genie profile={profileView(user)} llmReady={llmConfigured()} />;
}
