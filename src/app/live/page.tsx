import { Suspense } from "react";
import { Navbar } from "@/components/Navbar";
import { LiveResultsClient } from "@/components/LiveResultsClient";
import { getActiveElectionAndCandidates } from "@/lib/election-data";

export const dynamic = "force-dynamic";

async function LiveResultsContent() {
  const { election, candidates } = await getActiveElectionAndCandidates();
  return (
    <LiveResultsClient
      initialElection={election}
      initialCandidates={candidates}
    />
  );
}

function LiveSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <div className="h-48 animate-pulse rounded-3xl bg-slate-200/70" />
      <div className="mt-8 space-y-4">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-2xl bg-slate-200/70"
          />
        ))}
      </div>
    </div>
  );
}

export default function LivePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1">
        <Suspense fallback={<LiveSkeleton />}>
          <LiveResultsContent />
        </Suspense>
      </main>
      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
        Link Publik Real-Time • Data diperbarui otomatis melalui Supabase Realtime
      </footer>
    </div>
  );
}
