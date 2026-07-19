import { supabase } from "@/lib/supabase";
import { stopSequence } from "@/lib/sequence";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

// One-click unsubscribe (UEMA-compliant): adds the address to the suppression
// list and marks the lead unsubscribed. No login, no questions, immediate.
async function unsubscribeAction(outreachId: string): Promise<void> {
  "use server";
  const { data: o } = await supabase
    .from("outreach")
    .select("id, lead:lead_id(id, email)")
    .eq("id", outreachId)
    .maybeSingle();
  const lead = (o as unknown as { lead?: { id: string; email: string | null } } | null)?.lead;
  if (!lead) return;

  if (lead.email) {
    await supabase.from("suppressions").upsert({ email: lead.email, reason: "unsubscribed" }, { onConflict: "email" });
  }
  await supabase.from("leads").update({ status: "unsubscribed" }).eq("id", lead.id);
  await stopSequence(outreachId, "unsubscribed"); // halt any pending follow-ups
  await supabase.from("events").insert({ outreach_id: outreachId, kind: "unsubscribed" });
  revalidatePath("/");
}

export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const { id } = await params;
  const { done } = await searchParams;

  if (done) {
    return (
      <div className="max-w-md mx-auto text-center py-20">
        <h1 className="text-xl font-bold">You're unsubscribed</h1>
        <p className="text-sm text-stone-500 mt-2">We won't email you again. Sorry to have bothered you.</p>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto text-center py-20 space-y-5">
      <h1 className="text-xl font-bold">Unsubscribe</h1>
      <p className="text-sm text-stone-500">Click below and we'll never email this address again.</p>
      <form
        action={async () => {
          "use server";
          await unsubscribeAction(id);
          const { redirect } = await import("next/navigation");
          redirect(`/u/${id}?done=1`);
        }}
      >
        <button className="rounded-lg bg-stone-800 px-6 py-3 text-white text-sm font-semibold">
          Unsubscribe me
        </button>
      </form>
    </div>
  );
}
