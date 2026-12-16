"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Award,
  Check,
  Eye,
  EyeOff,
  FileText,
  Radio,
  RefreshCw,
  Share2,
  User,
  Users,
  Vote,
  ArrowLeft,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Candidate, Election } from "@/lib/types";
import { CandidateModal } from "@/components/CandidateModal";

interface LiveResultsClientProps {
  initialElection: Election | null;
  initialCandidates: Candidate[];
}

const BAR_COLORS = [
  "from-indigo-600 to-indigo-500",
  "from-emerald-600 to-emerald-500",
  "from-amber-500 to-orange-500",
  "from-rose-600 to-pink-500",
  "from-cyan-600 to-sky-500",
  "from-violet-600 to-purple-500",
];

export function LiveResultsClient({
  initialElection,
  initialCandidates,
}: LiveResultsClientProps) {
  const [election, setElection] = useState<Election | null>(initialElection);
  const [candidates, setCandidates] = useState<Candidate[]>(initialCandidates);
  const [realtimeStatus, setRealtimeStatus] = useState<
    "connecting" | "connected" | "fallback"
  >("connecting");
  const [lastUpdated, setLastUpdated] = useState<string>(() =>
    new Date().toLocaleTimeString("id-ID")
  );
  const [copied, setCopied] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [detailCandidate, setDetailCandidate] = useState<Candidate | null>(null);

  const syncNow = useCallback(async () => {
    if (!election?.id) return;
    setRefreshing(true);
    try {
      const supabase = createClient();
      const [{ data: el }, { data: cands }] = await Promise.all([
        supabase
          .from("elections")
          .select("*")
          .eq("id", election.id)
          .maybeSingle(),
        supabase
          .from("candidates")
          .select("*")
          .eq("election_id", election.id)
          .order("candidate_number", { ascending: true }),
      ]);
      if (el) setElection(el as Election);
      if (cands) setCandidates(cands as Candidate[]);
      setLastUpdated(new Date().toLocaleTimeString("id-ID"));
    } finally {
      setRefreshing(false);
    }
  }, [election?.id]);

  useEffect(() => {
    if (!election?.id) return;

    const supabase = createClient();
    const channel = supabase
      .channel(`live-scoreboard-${election.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "candidates",
          filter: `election_id=eq.${election.id}`,
        },
        (payload) => {
          if (payload.eventType === "INSERT" && payload.new) {
            setCandidates((prev) =>
              [...prev, payload.new as Candidate].sort(
                (a, b) => a.candidate_number - b.candidate_number
              )
            );
          } else if (payload.eventType === "UPDATE" && payload.new) {
            const updated = payload.new as Candidate;
            setCandidates((prev) =>
              prev
                .map((c) => (c.id === updated.id ? updated : c))
                .sort((a, b) => a.candidate_number - b.candidate_number)
            );
          } else if (payload.eventType === "DELETE" && payload.old) {
            const deletedId = (payload.old as { id: string }).id;
            setCandidates((prev) => prev.filter((c) => c.id !== deletedId));
          }
          setLastUpdated(new Date().toLocaleTimeString("id-ID"));
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "elections",
          filter: `id=eq.${election.id}`,
        },
        (payload) => {
          if (payload.new) {
            setElection(payload.new as Election);
            setLastUpdated(new Date().toLocaleTimeString("id-ID"));
          }
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("connected");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRealtimeStatus("fallback");
        }
      });

    // Periodic safety sync every 15 seconds in case network drops Realtime
    const interval = setInterval(() => {
      syncNow();
    }, 15000);

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [election?.id, syncNow]);

  const totalVotes = useMemo(
    () => candidates.reduce((acc, c) => acc + (c.vote_count || 0), 0),
    [candidates]
  );

  const sortedByVotes = useMemo(
    () =>
      [...candidates].sort((a, b) => {
        if (b.vote_count !== a.vote_count) return b.vote_count - a.vote_count;
        return a.candidate_number - b.candidate_number;
      }),
    [candidates]
  );

  const topVoteCount = sortedByVotes[0]?.vote_count ?? 0;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  if (!election) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-10">
          <Radio className="mx-auto h-10 w-10 text-slate-400" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">
            Pemilihan Belum Tersedia
          </h1>
          <Link
            href="/"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Header Card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-600" />
                {realtimeStatus === "connected"
                  ? "LIVE • Terhubung Real-Time"
                  : realtimeStatus === "connecting"
                    ? "Menghubungkan Real-Time..."
                    : "Sinkronisasi Otomatis"}
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                Status:{" "}
                {election.status === "open"
                  ? "Pemilihan Dibuka"
                  : election.status === "upcoming"
                    ? "Belum Dimulai"
                    : "Pemilihan Selesai"}
              </span>
            </div>

            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Hasil Perolehan Suara Real-Time
            </h1>
            <p className="mt-1 text-sm text-slate-600">{election.title}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" />
                  Link Publik Tersalin!
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" />
                  Salin Link Publik
                </>
              )}
            </button>

            <button
              type="button"
              onClick={syncNow}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh
            </button>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <Vote className="h-4 w-4" />
              Ke Bilik Suara
            </Link>
          </div>
        </div>

        {/* Summary KPI */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Vote className="h-4 w-4 text-indigo-600" />
              Total Suara Masuk
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-slate-900 sm:text-3xl">
              {totalVotes.toLocaleString("id-ID")}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Users className="h-4 w-4 text-emerald-600" />
              Jumlah Kandidat
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-slate-900 sm:text-3xl">
              {candidates.length}
            </p>
          </div>
          <div className="col-span-2 rounded-2xl border border-slate-100 bg-slate-50 p-4 sm:col-span-1">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Radio className="h-4 w-4 text-rose-500" />
              Pembaruan Terakhir
            </div>
            <p className="mt-1.5 font-mono text-lg font-bold text-slate-900 sm:text-xl">
              {lastUpdated}
            </p>
          </div>
        </div>
      </section>

      {/* Hidden by admin check */}
      {!election.show_live_results_publicly ? (
        <section className="mt-8 rounded-3xl border border-amber-200 bg-amber-50 p-10 text-center">
          <EyeOff className="mx-auto h-10 w-10 text-amber-600" />
          <h2 className="mt-3 text-lg font-bold text-amber-950">
            Hasil Live Sementara Disembunyikan oleh Admin
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-amber-800">
            Halaman ini akan otomatis menampilkan perolehan suara secara
            real-time begitu Admin mengaktifkan visibilitas hasil publik.
          </p>
        </section>
      ) : (
        <section className="mt-8 space-y-4">
          {sortedByVotes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
              Belum ada kandidat yang terdaftar.
            </div>
          ) : (
            sortedByVotes.map((candidate, index) => {
              const percentage =
                totalVotes > 0
                  ? ((candidate.vote_count / totalVotes) * 100).toFixed(1)
                  : "0.0";
              const isLeading =
                totalVotes > 0 && candidate.vote_count === topVoteCount;
              const barGradient = BAR_COLORS[index % BAR_COLORS.length];

              return (
                <div
                  key={candidate.id}
                  className={`rounded-2xl border bg-white p-5 shadow-xs transition ${
                    isLeading
                      ? "border-indigo-200 ring-1 ring-indigo-100"
                      : "border-slate-200"
                  }`}
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-4">
                      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200">
                        {candidate.photo_url ? (
                          <Image
                            src={candidate.photo_url}
                            alt={candidate.name}
                            fill
                            className="object-cover"
                            sizes="64px"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-400">
                            <User className="h-7 w-7" />
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                            No. {String(candidate.candidate_number).padStart(2, "0")}
                          </span>
                          {isLeading ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                              <Award className="h-3.5 w-3.5" />
                              Unggul Sementara
                            </span>
                          ) : null}
                        </div>
                        <h3 className="mt-1 text-lg font-bold text-slate-900">
                          {candidate.name}
                        </h3>
                        {candidate.tagline ? (
                          <p className="text-xs text-slate-500">
                            {candidate.tagline}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:text-right">
                      <div>
                        <p className="text-2xl font-extrabold tabular-nums text-slate-900 sm:text-3xl">
                          {percentage}%
                        </p>
                        <p className="text-xs font-semibold tabular-nums text-slate-500">
                          {candidate.vote_count.toLocaleString("id-ID")} suara
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailCandidate(candidate)}
                          title="Lihat Visi Misi"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Visi Misi</span>
                        </button>
                        {candidate.pdf_url ? (
                          <a
                            href={candidate.pdf_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Buka PDF Visi Misi"
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>PDF</span>
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Animated Progress Bar */}
                  <div className="mt-4 h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${barGradient} transition-all duration-700 ease-out`}
                      style={{
                        width: `${
                          totalVotes > 0
                            ? Math.max(
                                (candidate.vote_count / totalVotes) * 100,
                                candidate.vote_count > 0 ? 2 : 0
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </section>
      )}

      <CandidateModal
        candidate={detailCandidate}
        onClose={() => setDetailCandidate(null)}
      />
    </div>
  );
}
