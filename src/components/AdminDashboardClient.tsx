"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  ImagePlus,
  Loader2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  User,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Candidate, Election, ElectionStatus, IpLock } from "@/lib/types";

interface AdminDashboardClientProps {
  adminEmail: string;
  initialElection: Election | null;
  initialCandidates: Candidate[];
  serverConfigured: boolean;
}

type AdminTab = "candidates" | "ips" | "results" | "settings";

interface CandidateFormState {
  id?: string;
  candidate_number: number;
  name: string;
  tagline: string;
  vision: string;
  mission: string;
  program_unggulan: string;
  photo_url: string | null;
  photo_path: string | null;
  pdf_url: string | null;
  pdf_path: string | null;
  pdf_filename: string | null;
}

const EMPTY_FORM: CandidateFormState = {
  candidate_number: 1,
  name: "",
  tagline: "",
  vision: "",
  mission: "",
  program_unggulan: "",
  photo_url: null,
  photo_path: null,
  pdf_url: null,
  pdf_path: null,
  pdf_filename: null,
};

export function AdminDashboardClient({
  adminEmail,
  initialElection,
  initialCandidates,
  serverConfigured,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AdminTab>("candidates");
  const [election, setElection] = useState<Election | null>(initialElection);
  const [candidates, setCandidates] = useState<Candidate[]>(initialCandidates);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Candidate Form Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<CandidateFormState>(EMPTY_FORM);
  const [savingCandidate, setSavingCandidate] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);

  // IP Locks state
  const [ipLocks, setIpLocks] = useState<IpLock[]>([]);
  const [ipsLoading, setIpsLoading] = useState(false);
  const [ipSearch, setIpSearch] = useState("");
  const [ipFilter, setIpFilter] = useState<"all" | "locked" | "released">("all");
  const [releasingId, setReleasingId] = useState<string | null>(null);
  const [releaseNoteDraft, setReleaseNoteDraft] = useState("");
  const [releaseModalLock, setReleaseModalLock] = useState<IpLock | null>(null);

  // Settings state
  const [titleInput, setTitleInput] = useState(initialElection?.title ?? "");
  const [subtitleInput, setSubtitleInput] = useState(
    initialElection?.subtitle ?? ""
  );
  const [statusInput, setStatusInput] = useState<ElectionStatus>(
    initialElection?.status ?? "open"
  );
  const [showLiveInput, setShowLiveInput] = useState(
    initialElection?.show_live_results_publicly ?? true
  );
  const [requireIpInput, setRequireIpInput] = useState(
    initialElection?.require_ip_lock ?? true
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");
  const [resetting, setResetting] = useState(false);

  // Copy link feedback
  const [copiedLive, setCopiedLive] = useState(false);

  const showToast = useCallback(
    (type: "success" | "error", message: string) => {
      setToast({ type, message });
      setTimeout(() => {
        setToast((prev) => (prev?.message === message ? null : prev));
      }, 4500);
    },
    []
  );

  const electionId = election?.id ?? null;

  const fetchIpLocks = useCallback(async () => {
    if (!electionId) return;
    setIpsLoading(true);
    try {
      const res = await fetch(
        `/api/admin/ips?electionId=${encodeURIComponent(electionId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        setIpLocks(data.locks ?? []);
      }
    } catch {
      showToast("error", "Gagal memuat daftar IP pemilih.");
    } finally {
      setIpsLoading(false);
    }
  }, [electionId, showToast]);

  // Realtime sync for candidates & elections
  useEffect(() => {
    if (!electionId) return;
    let active = true;
    fetch(`/api/admin/ips?electionId=${encodeURIComponent(electionId)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.locks) {
          setIpLocks(data.locks);
        }
      })
      .catch(() => {});

    const supabase = createClient();
    const channel = supabase
      .channel(`admin-live-${electionId}`)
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
            const created = payload.new as Candidate;
            setCandidates((prev) => {
              if (prev.some((c) => c.id === created.id)) return prev;
              return [...prev, created].sort(
                (a, b) => a.candidate_number - b.candidate_number
              );
            });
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
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [electionId]);

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/admin/login");
    router.refresh();
  };

  const handleCopyLiveLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/live`);
      setCopiedLive(true);
      setTimeout(() => setCopiedLive(false), 2000);
    } catch {
      // Ignore
    }
  };

  // Candidate Form Handlers
  const openAddCandidate = () => {
    const nextNumber =
      candidates.length > 0
        ? Math.max(...candidates.map((c) => c.candidate_number)) + 1
        : 1;
    setForm({
      ...EMPTY_FORM,
      candidate_number: nextNumber,
    });
    setFormOpen(true);
  };

  const openEditCandidate = (candidate: Candidate) => {
    setForm({
      id: candidate.id,
      candidate_number: candidate.candidate_number,
      name: candidate.name,
      tagline: candidate.tagline,
      vision: candidate.vision,
      mission: candidate.mission,
      program_unggulan: candidate.program_unggulan,
      photo_url: candidate.photo_url,
      photo_path: candidate.photo_path,
      pdf_url: candidate.pdf_url,
      pdf_path: candidate.pdf_path,
      pdf_filename: candidate.pdf_filename,
    });
    setFormOpen(true);
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !election) return;

    if (!file.type.startsWith("image/")) {
      showToast("error", "File foto harus berupa gambar (JPG, PNG, WEBP).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("error", "Ukuran foto maksimal 5 MB.");
      return;
    }

    setUploadingPhoto(true);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const filePath = `${election.id}/${crypto.randomUUID()}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from("candidate-photos")
        .upload(filePath, file, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadErr) {
        showToast("error", `Gagal unggah foto: ${uploadErr.message}`);
        return;
      }

      const { data: urlData } = supabase.storage
        .from("candidate-photos")
        .getPublicUrl(filePath);

      setForm((prev) => ({
        ...prev,
        photo_url: urlData.publicUrl,
        photo_path: filePath,
      }));
      showToast("success", "Foto profil kandidat berhasil diunggah.");
    } catch {
      showToast("error", "Terjadi kesalahan saat mengunggah foto.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleUploadPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !election) return;

    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      showToast("error", "File visi misi harus berformat PDF.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast("error", "Ukuran PDF maksimal 15 MB.");
      return;
    }

    setUploadingPdf(true);
    try {
      const supabase = createClient();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const filePath = `${election.id}/${crypto.randomUUID()}-${safeName}`;

      const { error: uploadErr } = await supabase.storage
        .from("candidate-pdfs")
        .upload(filePath, file, {
          contentType: "application/pdf",
          upsert: false,
        });

      if (uploadErr) {
        showToast("error", `Gagal unggah PDF: ${uploadErr.message}`);
        return;
      }

      const { data: urlData } = supabase.storage
        .from("candidate-pdfs")
        .getPublicUrl(filePath);

      setForm((prev) => ({
        ...prev,
        pdf_url: urlData.publicUrl,
        pdf_path: filePath,
        pdf_filename: file.name,
      }));
      showToast("success", "PDF Visi & Misi berhasil diunggah.");
    } catch {
      showToast("error", "Terjadi kesalahan saat mengunggah PDF.");
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleSaveCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!election || savingCandidate) return;

    setSavingCandidate(true);
    try {
      const supabase = createClient();
      const payload = {
        election_id: election.id,
        candidate_number: Number(form.candidate_number),
        name: form.name.trim(),
        tagline: form.tagline.trim(),
        vision: form.vision.trim(),
        mission: form.mission.trim(),
        program_unggulan: form.program_unggulan.trim(),
        photo_url: form.photo_url,
        photo_path: form.photo_path,
        pdf_url: form.pdf_url,
        pdf_path: form.pdf_path,
        pdf_filename: form.pdf_filename,
        updated_at: new Date().toISOString(),
      };

      if (form.id) {
        const { data, error } = await supabase
          .from("candidates")
          .update(payload)
          .eq("id", form.id)
          .select()
          .single();

        if (error) {
          showToast("error", `Gagal menyimpan perubahan: ${error.message}`);
          return;
        }
        if (data) {
          setCandidates((prev) =>
            prev
              .map((c) => (c.id === data.id ? (data as Candidate) : c))
              .sort((a, b) => a.candidate_number - b.candidate_number)
          );
        }
        showToast("success", "Data kandidat berhasil diperbarui.");
      } else {
        const { data, error } = await supabase
          .from("candidates")
          .insert(payload)
          .select()
          .single();

        if (error) {
          showToast("error", `Gagal menambah kandidat: ${error.message}`);
          return;
        }
        if (data) {
          setCandidates((prev) => {
            if (prev.some((c) => c.id === data.id)) return prev;
            return [...prev, data as Candidate].sort(
              (a, b) => a.candidate_number - b.candidate_number
            );
          });
        }
        showToast("success", "Kandidat baru berhasil ditambahkan.");
      }

      setFormOpen(false);
    } finally {
      setSavingCandidate(false);
    }
  };

  const handleDeleteCandidate = async (candidate: Candidate) => {
    if (
      !window.confirm(
        `Hapus kandidat "${candidate.name}"? Semua suara kandidat ini juga akan terhapus.`
      )
    ) {
      return;
    }

    const supabase = createClient();
    const { error } = await supabase
      .from("candidates")
      .delete()
      .eq("id", candidate.id);

    if (error) {
      showToast("error", `Gagal menghapus kandidat: ${error.message}`);
      return;
    }

    if (candidate.photo_path) {
      await supabase.storage
        .from("candidate-photos")
        .remove([candidate.photo_path]);
    }
    if (candidate.pdf_path) {
      await supabase.storage
        .from("candidate-pdfs")
        .remove([candidate.pdf_path]);
    }

    setCandidates((prev) => prev.filter((c) => c.id !== candidate.id));
    showToast("success", "Kandidat berhasil dihapus.");
  };

  // IP Release Handlers
  const handleReleaseSingleIp = async () => {
    if (!releaseModalLock) return;
    setReleasingId(releaseModalLock.id);

    try {
      const res = await fetch("/api/admin/ips/release", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lockId: releaseModalLock.id,
          releaseNote: releaseNoteDraft.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Gagal melepas kunci IP.");
      } else {
        showToast(
          "success",
          `IP ${releaseModalLock.ip_address} berhasil dilepas.`
        );
        await fetchIpLocks();
      }
    } catch {
      showToast("error", "Terjadi kesalahan jaringan.");
    } finally {
      setReleasingId(null);
      setReleaseModalLock(null);
      setReleaseNoteDraft("");
    }
  };

  const handleReleaseAllIps = async () => {
    if (!election?.id) return;
    if (
      !window.confirm(
        "Lepaskan SEMUA kunci IP yang sedang aktif? Semua IP sebelumnya akan bisa memilih lagi."
      )
    ) {
      return;
    }

    try {
      const res = await fetch("/api/admin/ips/release", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          releaseAll: true,
          electionId: election.id,
          releaseNote: "Pelepasan massal oleh admin",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Gagal melepas semua IP.");
      } else {
        showToast("success", "Semua kunci IP aktif berhasil dilepas.");
        await fetchIpLocks();
      }
    } catch {
      showToast("error", "Terjadi kesalahan jaringan.");
    }
  };

  // Settings Handlers
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!election || savingSettings) return;
    setSavingSettings(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("elections")
        .update({
          title: titleInput.trim(),
          subtitle: subtitleInput.trim(),
          status: statusInput,
          show_live_results_publicly: showLiveInput,
          require_ip_lock: requireIpInput,
          updated_at: new Date().toISOString(),
        })
        .eq("id", election.id)
        .select()
        .single();

      if (error) {
        showToast("error", `Gagal menyimpan pengaturan: ${error.message}`);
        return;
      }

      if (data) setElection(data as Election);
      showToast("success", "Pengaturan pemilihan berhasil diperbarui.");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleResetElection = async () => {
    if (!election || resetConfirmText !== "RESET" || resetting) return;
    setResetting(true);

    try {
      const res = await fetch("/api/admin/election/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ electionId: election.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Gagal mereset pemilihan.");
      } else {
        setCandidates((prev) => prev.map((c) => ({ ...c, vote_count: 0 })));
        setIpLocks([]);
        setResetConfirmText("");
        showToast("success", "Semua suara dan kunci IP berhasil direset.");
      }
    } catch {
      showToast("error", "Terjadi kesalahan jaringan.");
    } finally {
      setResetting(false);
    }
  };

  const filteredIpLocks = useMemo(() => {
    const q = ipSearch.trim().toLowerCase();
    return ipLocks.filter((lock) => {
      if (ipFilter === "locked" && !lock.is_active) return false;
      if (ipFilter === "released" && lock.is_active) return false;
      if (!q) return true;
      return (
        lock.ip_address.toLowerCase().includes(q) ||
        (lock.user_agent_hint || "").toLowerCase().includes(q) ||
        (lock.release_note || "").toLowerCase().includes(q)
      );
    });
  }, [ipLocks, ipSearch, ipFilter]);

  const activeIpCount = useMemo(
    () => ipLocks.filter((l) => l.is_active).length,
    [ipLocks]
  );
  const totalVotes = useMemo(
    () => candidates.reduce((sum, c) => sum + (c.vote_count || 0), 0),
    [candidates]
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      {/* Toast Notification */}
      {toast ? (
        <div
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium shadow-xl ${
            toast.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" />
          )}
          <span>{toast.message}</span>
        </div>
      ) : null}

      {/* Top Admin Header */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3 py-0.5 text-xs font-bold text-indigo-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                Dashboard Admin
              </span>
              <span className="text-xs text-slate-500">{adminEmail}</span>
            </div>
            <h1 className="mt-2 text-2xl font-extrabold text-slate-900">
              {election?.title || "Manajemen Pemilihan"}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLiveLink}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              {copiedLive ? (
                <>
                  <Check className="h-4 w-4" />
                  Link /live Disalin
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" />
                  Salin Link Publik (/live)
                </>
              )}
            </button>
            <Link
              href="/live"
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <ExternalLink className="h-4 w-4" />
              Buka Live
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
            >
              <LogOut className="h-4 w-4" />
              Keluar
            </button>
          </div>
        </div>

        {!serverConfigured ? (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">
                SUPABASE_SECRET_KEY belum dikonfigurasi
              </p>
              <p className="mt-0.5 leading-relaxed">
                Anda tetap dapat mengelola kandidat &amp; pengaturan, namun
                endpoint voting pemilih (<code className="font-mono">/api/vote</code>) membutuhkan{" "}
                <code className="font-mono">SUPABASE_SECRET_KEY</code> di{" "}
                <code className="font-mono">.env.local</code> / Vercel
                Environment Variables.
              </p>
            </div>
          </div>
        ) : null}

        {/* Quick Stats */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-500">Kandidat</p>
            <p className="mt-1 text-xl font-extrabold text-slate-900">
              {candidates.length}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-500">Total Suara</p>
            <p className="mt-1 text-xl font-extrabold text-indigo-700">
              {totalVotes}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-500">IP Terkunci</p>
            <p className="mt-1 text-xl font-extrabold text-amber-700">
              {activeIpCount}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-500">Status Voting</p>
            <p className="mt-1 text-sm font-bold uppercase text-emerald-700">
              {election?.status === "open"
                ? "Dibuka"
                : election?.status === "upcoming"
                  ? "Belum Mulai"
                  : "Ditutup"}
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => setActiveTab("candidates")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
              activeTab === "candidates"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Users className="h-4 w-4" />
            Kandidat &amp; Visi Misi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ips")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
              activeTab === "ips"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Lock className="h-4 w-4" />
            IP Pemilih ({activeIpCount} Aktif)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("results")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
              activeTab === "results"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Radio className="h-4 w-4" />
            Hasil Real-Time
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
              activeTab === "settings"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Settings className="h-4 w-4" />
            Pengaturan
          </button>
        </div>
      </section>

      {/* TAB 1: KANDIDAT & VISI MISI */}
      {activeTab === "candidates" ? (
        <section className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Kelola Kandidat, Foto Profil &amp; PDF Visi Misi
              </h2>
              <p className="text-xs text-slate-500">
                Tambahkan kandidat, unggah foto profil, isi form visi misi, dan
                lampirkan dokumen PDF.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddCandidate}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Tambah Kandidat
            </button>
          </div>

          {candidates.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <Users className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-700">
                Belum ada kandidat terdaftar
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Klik tombol &quot;Tambah Kandidat&quot; untuk mulai menambahkan
                kandidat.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {candidates.map((candidate) => (
                <div
                  key={candidate.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex items-start gap-4">
                    <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200">
                      {candidate.photo_url ? (
                        <Image
                          src={candidate.photo_url}
                          alt={candidate.name}
                          fill
                          className="object-cover"
                          sizes="80px"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-400">
                          <User className="h-8 w-8" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-700">
                          No. {String(candidate.candidate_number).padStart(2, "0")}
                        </span>
                        <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                          {candidate.vote_count} suara
                        </span>
                      </div>
                      <h3 className="mt-1.5 truncate text-base font-bold text-slate-900">
                        {candidate.name}
                      </h3>
                      {candidate.tagline ? (
                        <p className="truncate text-xs text-slate-500">
                          {candidate.tagline}
                        </p>
                      ) : null}

                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {candidate.pdf_url ? (
                          <a
                            href={candidate.pdf_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            {candidate.pdf_filename || "PDF Visi Misi"}
                          </a>
                        ) : (
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] text-slate-500">
                            Tanpa PDF
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                    <p className="font-semibold text-slate-700">Visi:</p>
                    <p className="mt-0.5 line-clamp-2">
                      {candidate.vision || "-"}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => openEditCandidate(candidate)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCandidate(candidate)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 2: IP PEMILIH & BUKA KUNCI */}
      {activeTab === "ips" ? (
        <section className="mt-6 space-y-5">
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs leading-relaxed text-indigo-950">
            <p className="font-bold">
              Privasi Pemilih Terjamin (IP Terpisah dari Pilihan Suara)
            </p>
            <p className="mt-1 text-indigo-800">
              Tabel ini hanya mencatat alamat IP yang sudah melakukan voting
              agar IP yang sama tidak dapat memilih dua kali. Jika terjadi
              kesalahan atau beberapa pemilih menggunakan Wi-Fi bersama, Anda
              dapat melepaskan kunci IP agar IP tersebut dapat memilih kembali,
              tanpa pernah mengetahui kandidat yang dipilih sebelumnya.
            </p>
          </div>

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={ipSearch}
                  onChange={(e) => setIpSearch(e.target.value)}
                  placeholder="Cari alamat IP atau catatan..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-500"
                />
              </div>

              <select
                value={ipFilter}
                onChange={(e) =>
                  setIpFilter(e.target.value as "all" | "locked" | "released")
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="all">Semua ({ipLocks.length})</option>
                <option value="locked">Terkunci ({activeIpCount})</option>
                <option value="released">
                  Sudah Dilepas ({ipLocks.length - activeIpCount})
                </option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchIpLocks}
                disabled={ipsLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${ipsLoading ? "animate-spin" : ""}`}
                />
                Refresh
              </button>
              {activeIpCount > 0 ? (
                <button
                  type="button"
                  onClick={handleReleaseAllIps}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  Lepas Semua ({activeIpCount})
                </button>
              ) : null}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Alamat IP</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Waktu Vote</th>
                    <th className="px-4 py-3">Perangkat / Catatan</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ipsLoading && ipLocks.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        Memuat data IP...
                      </td>
                    </tr>
                  ) : filteredIpLocks.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        Belum ada data IP yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredIpLocks.map((lock) => (
                      <tr key={lock.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">
                          {lock.ip_address}
                        </td>
                        <td className="px-4 py-3">
                          {lock.is_active ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">
                              <Lock className="h-3 w-3" />
                              Terkunci
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                              <Unlock className="h-3 w-3" />
                              Dilepas
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {new Date(lock.voted_at).toLocaleString("id-ID")}
                        </td>
                        <td className="max-w-xs px-4 py-3 text-slate-500">
                          <p className="truncate">
                            {lock.user_agent_hint || "-"}
                          </p>
                          {lock.release_note ? (
                            <p className="mt-0.5 text-[11px] font-medium text-emerald-700">
                              Catatan: {lock.release_note}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {lock.is_active ? (
                            <button
                              type="button"
                              disabled={releasingId === lock.id}
                              onClick={() => {
                                setReleaseNoteDraft("");
                                setReleaseModalLock(lock);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
                            >
                              <Unlock className="h-3 w-3" />
                              Lepas Kunci IP
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              {lock.released_at
                                ? `Dilepas ${new Date(lock.released_at).toLocaleTimeString("id-ID")}`
                                : "Sudah dilepas"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}

      {/* TAB 3: HASIL REAL-TIME */}
      {activeTab === "results" ? (
        <section className="mt-6 space-y-5">
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-emerald-950">
                Link Publik Real-Time (`/live`)
              </h2>
              <p className="mt-0.5 text-xs text-emerald-800">
                Bagikan link <code className="font-mono font-bold">/live</code>{" "}
                kepada siapa saja agar dapat memantau hasil suara masuk secara
                real-time.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyLiveLink}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                {copiedLive ? (
                  <>
                    <Check className="h-4 w-4" />
                    Tersalin
                  </>
                ) : (
                  <>
                    <Share2 className="h-4 w-4" />
                    Salin Link Publik
                  </>
                )}
              </button>
              <Link
                href="/live"
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <ExternalLink className="h-4 w-4" />
                Buka
              </Link>
            </div>
          </div>

          <div className="space-y-3">
            {[...candidates]
              .sort((a, b) => b.vote_count - a.vote_count)
              .map((candidate) => {
                const pct =
                  totalVotes > 0
                    ? ((candidate.vote_count / totalVotes) * 100).toFixed(1)
                    : "0.0";
                return (
                  <div
                    key={candidate.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                          No. {String(candidate.candidate_number).padStart(2, "0")}
                        </span>
                        <span className="font-bold text-slate-900">
                          {candidate.name}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-lg font-extrabold tabular-nums text-slate-900">
                          {pct}%
                        </span>
                        <span className="ml-2 text-xs font-medium text-slate-500">
                          ({candidate.vote_count} suara)
                        </span>
                      </div>
                    </div>
                    <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all duration-500"
                        style={{
                          width: `${
                            totalVotes > 0
                              ? (candidate.vote_count / totalVotes) * 100
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </section>
      ) : null}

      {/* TAB 4: PENGATURAN & RESET */}
      {activeTab === "settings" ? (
        <section className="mt-6 grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleSaveSettings}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2"
          >
            <h2 className="text-lg font-bold text-slate-900">
              Pengaturan Pemilihan
            </h2>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Judul Pemilihan
              </label>
              <input
                type="text"
                required
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Deskripsi / Subjudul
              </label>
              <textarea
                rows={3}
                value={subtitleInput}
                onChange={(e) => setSubtitleInput(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Status Pemilihan
              </label>
              <select
                value={statusInput}
                onChange={(e) =>
                  setStatusInput(e.target.value as ElectionStatus)
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              >
                <option value="open">Dibuka (Pemilih dapat memilih)</option>
                <option value="upcoming">
                  Belum Dimulai (Bilik suara terkunci)
                </option>
                <option value="closed">
                  Ditutup (Pemilihan selesai)
                </option>
              </select>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={showLiveInput}
                  onChange={(e) => setShowLiveInput(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                <div>
                  <span className="block text-sm font-semibold text-slate-800">
                    Tampilkan Hasil Real-Time di Link Publik (`/live`)
                  </span>
                  <span className="text-xs text-slate-500">
                    Jika dinonaktifkan, pengunjung `/live` hanya melihat pesan
                    bahwa hasil disembunyikan sementara.
                  </span>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={requireIpInput}
                  onChange={(e) => setRequireIpInput(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                <div>
                  <span className="block text-sm font-semibold text-slate-800">
                    Aktifkan Kunci 1 IP = 1 Suara
                  </span>
                  <span className="text-xs text-slate-500">
                    Mencegah alamat IP yang sama memilih lebih dari sekali.
                  </span>
                </div>
              </label>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {savingSettings ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                "Simpan Pengaturan"
              )}
            </button>
          </form>

          {/* Danger Zone */}
          <div className="h-fit rounded-2xl border border-rose-200 bg-rose-50/60 p-6">
            <h3 className="flex items-center gap-2 text-base font-bold text-rose-900">
              <RotateCcw className="h-4 w-4" />
              Reset Pemilihan
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-rose-800">
              Menghapus seluruh suara masuk dan seluruh daftar kunci IP.
              Kandidat, foto, dan PDF visi misi tetap dipertahankan. Gunakan
              fitur ini setelah uji coba sebelum pemilihan resmi dimulai.
            </p>

            <div className="mt-4">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-rose-800">
                Ketik <code className="font-mono">RESET</code> untuk konfirmasi
              </label>
              <input
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="RESET"
                className="mt-1.5 w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-mono text-rose-900 outline-none focus:border-rose-500"
              />
            </div>

            <button
              type="button"
              disabled={resetConfirmText !== "RESET" || resetting}
              onClick={handleResetElection}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {resetting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Mereset...
                </>
              ) : (
                "Reset Semua Suara & Kunci IP"
              )}
            </button>
          </div>
        </section>
      ) : null}

      {/* CANDIDATE ADD/EDIT MODAL */}
      {formOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => !savingCandidate && setFormOpen(false)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-6 py-4">
              <h3 className="text-lg font-bold text-slate-900">
                {form.id ? "Edit Kandidat" : "Tambah Kandidat Baru"}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveCandidate}
              className="flex-1 space-y-5 overflow-y-auto px-6 py-5"
            >
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Nomor Urut *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.candidate_number}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        candidate_number: Number(e.target.value),
                      }))
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Nama Kandidat / Pasangan *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="Contoh: Budi Santoso & Siti Aminah"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Tagline / Jabatan Singkat
                </label>
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, tagline: e.target.value }))
                  }
                  placeholder="Contoh: Inovatif, Transparan, Melayani"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              {/* Upload Foto & PDF */}
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Foto Profil */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Foto Profil Kandidat
                  </p>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
                      {form.photo_url ? (
                        <Image
                          src={form.photo_url}
                          alt="Preview foto"
                          fill
                          className="object-cover"
                          sizes="64px"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-300">
                          <ImagePlus className="h-6 w-6" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-100">
                        {uploadingPhoto ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Mengunggah...
                          </>
                        ) : (
                          <>
                            <Upload className="h-3.5 w-3.5" />
                            Pilih Foto
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onChange={handleUploadPhoto}
                          disabled={uploadingPhoto}
                          className="hidden"
                        />
                      </label>
                      {form.photo_url ? (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              photo_url: null,
                              photo_path: null,
                            }))
                          }
                          className="mt-1.5 block text-[11px] font-medium text-rose-600 hover:underline"
                        >
                          Hapus Foto
                        </button>
                      ) : (
                        <p className="mt-1 text-[11px] text-slate-500">
                          JPG/PNG/WEBP maks 5 MB
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Upload PDF Visi Misi */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Upload PDF Visi &amp; Misi
                  </p>
                  <div className="mt-3">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-50">
                      {uploadingPdf ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Mengunggah PDF...
                        </>
                      ) : (
                        <>
                          <FileText className="h-3.5 w-3.5" />
                          Pilih File PDF
                        </>
                      )}
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        onChange={handleUploadPdf}
                        disabled={uploadingPdf}
                        className="hidden"
                      />
                    </label>
                    {form.pdf_url ? (
                      <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                        <a
                          href={form.pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate font-semibold text-indigo-600 underline"
                        >
                          {form.pdf_filename || "Lihat PDF"}
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              pdf_url: null,
                              pdf_path: null,
                              pdf_filename: null,
                            }))
                          }
                          className="shrink-0 font-medium text-rose-600 hover:underline"
                        >
                          Hapus
                        </button>
                      </div>
                    ) : (
                      <p className="mt-1.5 text-[11px] text-slate-500">
                        Format .PDF maks 15 MB
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Form Visi, Misi, Program */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Form Visi *
                </label>
                <textarea
                  rows={3}
                  required
                  value={form.vision}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, vision: e.target.value }))
                  }
                  placeholder="Tuliskan visi utama kandidat..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Form Misi * (pisahkan tiap poin dengan baris baru)
                </label>
                <textarea
                  rows={4}
                  required
                  value={form.mission}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, mission: e.target.value }))
                  }
                  placeholder={
                    "1. Meningkatkan transparansi organisasi\n2. Membangun kolaborasi antar divisi\n3. Mempercepat digitalisasi layanan"
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Program Kerja Unggulan (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={form.program_unggulan}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      program_unggulan: e.target.value,
                    }))
                  }
                  placeholder="Tuliskan program kerja unggulan kandidat..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={savingCandidate}
                  onClick={() => setFormOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingCandidate || uploadingPhoto || uploadingPdf}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
                >
                  {savingCandidate ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    "Simpan Kandidat"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* RELEASE IP MODAL */}
      {releaseModalLock ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => !releasingId && setReleaseModalLock(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
              <Unlock className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-lg font-bold text-slate-900">
              Lepas Kunci IP Pemilih
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              IP{" "}
              <span className="font-mono font-bold text-slate-900">
                {releaseModalLock.ip_address}
              </span>{" "}
              akan dibuka kuncinya sehingga perangkat pada IP ini dapat
              memberikan suara lagi.
            </p>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700">
                Catatan Pelepasan (Opsional)
              </label>
              <input
                type="text"
                value={releaseNoteDraft}
                onChange={(e) => setReleaseNoteDraft(e.target.value)}
                placeholder="Contoh: Salah klik / Wi-Fi bersama"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(releasingId)}
                onClick={() => setReleaseModalLock(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={Boolean(releasingId)}
                onClick={handleReleaseSingleIp}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {releasingId ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Melepas...
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5" />
                    Lepas Kunci Sekarang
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
