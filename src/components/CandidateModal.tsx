"use client";

import Image from "next/image";
import { X, FileText, ExternalLink, Download, User, Sparkles, Target, CheckCircle2 } from "lucide-react";
import type { Candidate } from "@/lib/types";

interface CandidateModalProps {
  candidate: Candidate | null;
  onClose: () => void;
  onVoteClick?: (candidate: Candidate) => void;
  canVote?: boolean;
}

export function CandidateModal({
  candidate,
  onClose,
  onVoteClick,
  canVote = false,
}: CandidateModalProps) {
  if (!candidate) return null;

  const missionLines = candidate.mission
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-slate-50/80 px-6 py-4">
          <div className="flex items-center gap-4">
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-slate-200 ring-2 ring-white shadow-sm">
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
                  <User className="h-8 w-8" />
                </div>
              )}
            </div>
            <div>
              <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                Kandidat No. {String(candidate.candidate_number).padStart(2, "0")}
              </span>
              <h3 className="mt-1 text-lg font-bold text-slate-900 sm:text-xl">
                {candidate.name}
              </h3>
              {candidate.tagline ? (
                <p className="text-sm text-slate-500">{candidate.tagline}</p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700"
            aria-label="Tutup modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Visi */}
          <section className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
            <h4 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-indigo-800">
              <Sparkles className="h-4 w-4" />
              Visi
            </h4>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {candidate.vision || "Belum ada visi yang ditambahkan."}
            </p>
          </section>

          {/* Misi */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h4 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-800">
              <Target className="h-4 w-4 text-emerald-600" />
              Misi
            </h4>
            {missionLines.length > 0 ? (
              <ul className="mt-2.5 space-y-2">
                {missionLines.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{item.replace(/^[-•*\d.)]+\s*/, "")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                Belum ada misi yang ditambahkan.
              </p>
            )}
          </section>

          {/* Program Unggulan */}
          {candidate.program_unggulan ? (
            <section className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
              <h4 className="text-sm font-bold uppercase tracking-wider text-emerald-800">
                Program Kerja Unggulan
              </h4>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {candidate.program_unggulan}
              </p>
            </section>
          ) : null}

          {/* PDF Visi Misi */}
          <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-100 text-rose-600">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Dokumen PDF Visi &amp; Misi
                  </p>
                  <p className="text-xs text-slate-500">
                    {candidate.pdf_filename ||
                      (candidate.pdf_url
                        ? "Dokumen PDF tersedia"
                        : "Belum ada PDF yang diunggah")}
                  </p>
                </div>
              </div>

              {candidate.pdf_url ? (
                <div className="flex items-center gap-2">
                  <a
                    href={candidate.pdf_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Buka PDF
                  </a>
                  <a
                    href={candidate.pdf_url}
                    download={candidate.pdf_filename || "visi-misi.pdf"}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Unduh
                  </a>
                </div>
              ) : null}
            </div>

            {candidate.pdf_url ? (
              <div className="mt-4 overflow-hidden rounded-lg border border-slate-200 bg-white">
                <iframe
                  src={`${candidate.pdf_url}#view=FitH`}
                  title={`PDF Visi Misi ${candidate.name}`}
                  className="h-80 w-full"
                />
              </div>
            ) : null}
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Tutup
          </button>
          {canVote && onVoteClick ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onVoteClick(candidate);
              }}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Pilih Kandidat Ini
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
