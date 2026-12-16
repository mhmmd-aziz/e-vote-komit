"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  CheckCircle2,
  Eye,
  FileText,
  Lock,
  Radio,
  ShieldAlert,
  ShieldCheck,
  User,
  Vote,
  AlertTriangle,
  Loader2,
  ArrowRight,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Candidate, Election, VoteStatusResponse } from "@/lib/types";
import { CandidateModal } from "@/components/CandidateModal";

interface VotingPortalProps {
  initialElection: Election | null;
  initialCandidates: Candidate[];
}

export function VotingPortal({
  initialElection,
  initialCandidates,
}: VotingPortalProps) {
  const [election, setElection] = useState<Election | null>(initialElection);
  const [candidates, setCandidates] = useState<Candidate[]>(initialCandidates);
  const [voteStatus, setVoteStatus] = useState<VoteStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(() =>
    Boolean(initialElection?.id)
  );

  const [detailCandidate, setDetailCandidate] = useState<Candidate | null>(null);
  const [confirmCandidate, setConfirmCandidate] = useState<Candidate | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const fetchVoteStatus = useCallback(async (electionId: string) => {
    setStatusLoading(true);
    try {
      const res = await fetch(
        `/api/vote/status?electionId=${encodeURIComponent(electionId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data: VoteStatusResponse = await res.json();
        setVoteStatus(data);
      }
    } catch {
      // Ignore network hiccup
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const electionId = election?.id ?? null;

  useEffect(() => {
    if (!electionId) {
      return;
    }

    let active = true;
    fetch(`/api/vote/status?electionId=${encodeURIComponent(electionId)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: VoteStatusResponse | null) => {
        if (active && data) {
          setVoteStatus(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setStatusLoading(false);
      });

    const supabase = createClient();
    const channel = supabase
      .channel(`voting-portal-${electionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "elections",
          filter: `id=eq.${electionId}`,
        },
        (payload) => {
          if (payload.new) {
            setElection(payload.new as Election);
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "candidates",
          filter: `election_id=eq.${electionId}`,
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
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [electionId]);

  const handleConfirmVote = async () => {
    if (!election || !confirmCandidate || submitting) return;
    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          electionId: election.id,
          candidateId: confirmCandidate.id,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setFeedback({
          type: "error",
          message: data.error || "Gagal menyimpan pilihan Anda.",
        });
        if (data.code === "ALREADY_VOTED_FROM_IP") {
          setVoteStatus((prev) =>
            prev
              ? { ...prev, hasVoted: true }
              : {
                  hasVoted: true,
                  ipMasked: data.ipMasked || "xxx.xxx.xxx.xxx",
                  votedAt: new Date().toISOString(),
                  serverConfigured: true,
                }
          );
        }
      } else {
        setFeedback({
          type: "success",
          message:
            data.message ||
            "Suara Anda berhasil masuk secara anonim. Terima kasih telah berpartisipasi!",
        });
        setVoteStatus((prev) => ({
          hasVoted: true,
          ipMasked: data.ipMasked || prev?.ipMasked || "xxx.xxx.xxx.xxx",
          votedAt: new Date().toISOString(),
          serverConfigured: true,
        }));
      }
    } catch {
      setFeedback({
        type: "error",
        message: "Terjadi gangguan jaringan. Silakan coba lagi.",
      });
    } finally {
      setSubmitting(false);
      setConfirmCandidate(null);
    }
  };

  if (!election) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-10 shadow-xs">
          <Vote className="mx-auto h-12 w-12 text-slate-400" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">
            Belum Ada Pemilihan Aktif
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Silakan masuk ke panel Admin untuk menyiapkan pemilihan dan kandidat.
          </p>
          <Link
            href="/admin"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            Buka Panel Admin
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  const isElectionOpen = election.status === "open";
  const isAlreadyLocked =
    Boolean(election.require_ip_lock) && Boolean(voteStatus?.hasVoted);
  const canVote =
    isElectionOpen &&
    !isAlreadyLocked &&
    !statusLoading &&
    voteStatus?.serverConfigured !== false;

  const statusBadge =
    election.status === "open" ? (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-600" />
        Pemilihan Sedang Dibuka
      </span>
    ) : election.status === "upcoming" ? (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
        Belum Dimulai
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
        Pemilihan Ditutup
      </span>
    );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
        <div className="absolute -right-24 -top-24 h-64 w-64 rounded-full bg-indigo-50/80 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-emerald-50/80 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5">
              {statusBadge}
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                100% Anonim
              </span>
              {election.require_ip_lock ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                  <Lock className="h-3.5 w-3.5" />1 IP = 1 Suara
                </span>
              ) : null}
            </div>

            <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl lg:text-4xl">
              {election.title}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base">
              {election.subtitle}
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row lg:flex-col">
            <Link
              href="/live"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              <Radio className="h-4 w-4 text-emerald-400" />
              Lihat Hasil Real-Time
            </Link>
            {voteStatus?.ipMasked ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-center text-xs text-slate-600">
                IP Terdeteksi:{" "}
                <span className="font-mono font-semibold text-slate-900">
                  {voteStatus.ipMasked}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Server Config Warning */}
      {voteStatus?.serverConfigured === false ? (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="text-sm">
            <p className="font-semibold">
              Konfigurasi Server Belum Lengkap (`SUPABASE_SECRET_KEY`)
            </p>
            <p className="mt-0.5 text-amber-800">
              Tambahkan{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">
                SUPABASE_SECRET_KEY
              </code>{" "}
              di{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">
                .env.local
              </code>{" "}
              / Vercel Environment Variables agar pencatatan suara anonim &amp;
              pembatasan IP aktif.
            </p>
          </div>
        </div>
      ) : null}

      {/* Feedback Message */}
      {feedback ? (
        <div
          className={`mt-6 flex items-start gap-3 rounded-2xl border p-4 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          ) : (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          )}
          <div className="flex-1">
            <p className="font-semibold">{feedback.message}</p>
            {feedback.type === "success" ? (
              <Link
                href="/live"
                className="mt-2 inline-flex items-center gap-1.5 font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
              >
                Pantau hasil perolehan suara secara real-time
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Already Voted Banner */}
      {isAlreadyLocked && !feedback?.message ? (
        <div className="mt-6 flex flex-col justify-between gap-4 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-950 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
            <div>
              <p className="font-semibold">
                IP Anda ({voteStatus?.ipMasked}) sudah menggunakan hak pilih.
              </p>
              <p className="mt-0.5 text-indigo-800">
                Suara disimpan secara anonim dan tidak terhubung ke identitas
                Anda. Jika terjadi kesalahan atau menggunakan Wi-Fi bersama,
                hubungi Admin untuk melepas kunci IP.
              </p>
            </div>
          </div>
          <Link
            href="/live"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
          >
            <Radio className="h-3.5 w-3.5" />
            Lihat Hasil Live
          </Link>
        </div>
      ) : null}

      {/* Candidates Section */}
      <section className="mt-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Daftar Kandidat ({candidates.length})
            </h2>
            <p className="text-sm text-slate-500">
              Pelajari visi, misi, dan dokumen PDF setiap kandidat sebelum
              memilih.
            </p>
          </div>
          <button
            type="button"
            onClick={() => election.id && fetchVoteStatus(election.id)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
          >
            Cek Ulang Status IP
          </button>
        </div>

        {candidates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <User className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-600">
              Belum ada kandidat yang ditambahkan oleh Admin.
            </p>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {candidates.map((candidate) => (
              <article
                key={candidate.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:border-indigo-200 hover:shadow-md"
              >
                {/* Photo */}
                <div className="relative aspect-[4/3] w-full bg-slate-100">
                  {candidate.photo_url ? (
                    <Image
                      src={candidate.photo_url}
                      alt={candidate.name}
                      fill
                      className="object-cover"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400">
                      <User className="h-16 w-16" />
                      <span className="mt-1 text-xs font-medium">
                        Foto belum diunggah
                      </span>
                    </div>
                  )}
                  <div className="absolute left-3 top-3 rounded-xl bg-slate-900/85 px-3 py-1 text-xs font-bold text-white backdrop-blur-xs">
                    No. {String(candidate.candidate_number).padStart(2, "0")}
                  </div>
                  {candidate.pdf_url ? (
                    <a
                      href={candidate.pdf_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-xl bg-white/95 px-2.5 py-1 text-xs font-semibold text-rose-700 shadow-xs backdrop-blur-xs transition hover:bg-white"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      PDF
                    </a>
                  ) : null}
                </div>

                {/* Content */}
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lg font-bold text-slate-900">
                    {candidate.name}
                  </h3>
                  {candidate.tagline ? (
                    <p className="mt-0.5 text-xs font-medium text-indigo-600">
                      {candidate.tagline}
                    </p>
                  ) : null}

                  <div className="mt-4 flex-1 space-y-2 rounded-xl bg-slate-50 p-3.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Ringkasan Visi
                    </p>
                    <p className="line-clamp-3 text-sm leading-relaxed text-slate-700">
                      {candidate.vision || "Visi belum diisi."}
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="mt-5 flex flex-col gap-2">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailCandidate(candidate)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Visi &amp; Misi
                      </button>
                      {candidate.pdf_url ? (
                        <a
                          href={candidate.pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          PDF
                        </a>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      disabled={!canVote}
                      onClick={() => setConfirmCandidate(candidate)}
                      className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                        canVote
                          ? "bg-indigo-600 text-white shadow-sm hover:bg-indigo-700"
                          : "cursor-not-allowed bg-slate-100 text-slate-400"
                      }`}
                    >
                      {statusLoading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Memeriksa Status...
                        </>
                      ) : isAlreadyLocked ? (
                        <>
                          <Lock className="h-4 w-4" />
                          Sudah Memilih
                        </>
                      ) : !isElectionOpen ? (
                        "Pemilihan Belum Dibuka / Ditutup"
                      ) : (
                        <>
                          <Vote className="h-4 w-4" />
                          Pilih Kandidat No.{" "}
                          {String(candidate.candidate_number).padStart(2, "0")}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Candidate Detail Modal */}
      <CandidateModal
        candidate={detailCandidate}
        onClose={() => setDetailCandidate(null)}
        onVoteClick={(cand) => setConfirmCandidate(cand)}
        canVote={canVote}
      />

      {/* Vote Confirmation Modal */}
      {confirmCandidate ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => !submitting && setConfirmCandidate(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600">
              <Vote className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-slate-900">
              Konfirmasi Pilihan Anda
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Anda akan memberikan suara untuk{" "}
              <span className="font-bold text-slate-900">
                No. {String(confirmCandidate.candidate_number).padStart(2, "0")}{" "}
                — {confirmCandidate.name}
              </span>
              .
            </p>
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
              <p className="font-semibold text-slate-800">
                Jaminan Anonimitas &amp; Kunci IP:
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                <li>Pilihan kandidat Anda 100% anonim.</li>
                <li>
                  Alamat IP Anda dicatat terpisah hanya untuk mencegah voting
                  ganda.
                </li>
              </ul>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmCandidate(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmVote}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Mengirim Suara...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Ya, Kirim Suara
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
