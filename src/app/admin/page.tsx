import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { AdminDashboardClient } from "@/components/AdminDashboardClient";
import { requireAdmin } from "@/lib/auth";
import { getActiveElectionAndCandidates } from "@/lib/election-data";
import { hasAdminSecretKey } from "@/lib/supabase/admin";

async function AdminContent() {
  const admin = await requireAdmin();
  if (!admin) {
    redirect("/admin/login");
  }

  const { election, candidates } = await getActiveElectionAndCandidates();

  return (
    <AdminDashboardClient
      adminEmail={admin.email}
      initialElection={election}
      initialCandidates={candidates}
      serverConfigured={hasAdminSecretKey()}
    />
  );
}

function AdminSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="h-52 animate-pulse rounded-3xl bg-slate-200/70" />
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {[1, 2].map((i) => (
          <div
            key={i}
            className="h-56 animate-pulse rounded-2xl bg-slate-200/70"
          />
        ))}
      </div>
    </div>
  );
}

export default function AdminPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1">
        <Suspense fallback={<AdminSkeleton />}>
          <AdminContent />
        </Suspense>
      </main>
    </div>
  );
}
