import { Suspense } from "react";
import { Navbar } from "@/components/Navbar";
import { VotingPortal } from "@/components/VotingPortal";
import { getActiveElectionAndCandidates } from "@/lib/election-data";

export const dynamic = "force-dynamic";

async function VotingContent() {
  const { election, candidates } = await getActiveElectionAndCandidates();
  return (
    <VotingPortal initialElection={election} initialCandidates={candidates} />
  );
}

function VotingSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <div className="h-44 animate-pulse rounded-3xl bg-slate-200/70" />
      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-96 animate-pulse rounded-2xl bg-slate-200/70"
          />
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1">
        <Suspense fallback={<VotingSkeleton />}>
          <VotingContent />
        </Suspense>
      </main>
      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
        E-Vote Komit • Suara masuk bersifat anonim dan terverifikasi 1 IP per
        pilihan
      </footer>
    </div>
  );
}
