import { createClient } from "@/lib/supabase/client";
import type { Candidate, Election, IpLock, VoteStatusResponse } from "@/lib/types";

function getEdgeGatewayUrl(): string {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  return `${baseUrl}/functions/v1/vote-gateway`;
}

function getEdgeHeaders(): Record<string, string> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  return {
    "Content-Type": "application/json",
    apikey: key,
    Authorization: `Bearer ${key}`,
  };
}

export async function fetchVoteStatus(
  electionId: string
): Promise<VoteStatusResponse | null> {
  const res = await fetch(
    `/api/vote/status?electionId=${encodeURIComponent(electionId)}`,
    { cache: "no-store" }
  );
  if (res.ok) {
    const data: VoteStatusResponse = await res.json();
    if (data.serverConfigured !== false) {
      return data;
    }
  }

  const edgeRes = await fetch(
    `${getEdgeGatewayUrl()}?action=status&electionId=${encodeURIComponent(electionId)}`,
    { headers: getEdgeHeaders(), cache: "no-store" }
  );
  if (!edgeRes.ok) return null;
  return (await edgeRes.json()) as VoteStatusResponse;
}

export async function submitAnonymousVote(
  electionId: string,
  candidateId: string
): Promise<{
  ok: boolean;
  status: number;
  data: {
    success?: boolean;
    code?: string;
    ipMasked?: string;
    message?: string;
    error?: string;
  };
}> {
  const res = await fetch("/api/vote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ electionId, candidateId }),
  });

  if (res.status !== 503) {
    return {
      ok: res.ok,
      status: res.status,
      data: await res.json(),
    };
  }

  const edgeRes = await fetch(getEdgeGatewayUrl(), {
    method: "POST",
    headers: getEdgeHeaders(),
    body: JSON.stringify({ action: "vote", electionId, candidateId }),
  });

  return {
    ok: edgeRes.ok,
    status: edgeRes.status,
    data: await edgeRes.json(),
  };
}

export async function fetchBootstrapStatus(): Promise<{
  needsSetup: boolean;
  serverConfigured: boolean;
}> {
  const res = await fetch("/api/admin/bootstrap", { cache: "no-store" });
  if (res.ok) {
    const data = await res.json();
    if (data.serverConfigured !== false) {
      return data;
    }
  }

  const edgeRes = await fetch(`${getEdgeGatewayUrl()}?action=bootstrap`, {
    headers: getEdgeHeaders(),
    cache: "no-store",
  });
  if (!edgeRes.ok) {
    return { needsSetup: false, serverConfigured: false };
  }
  return await edgeRes.json();
}

export async function submitAdminBootstrap(
  email: string,
  password: string
): Promise<{
  ok: boolean;
  data: { success?: boolean; error?: string; message?: string };
}> {
  const res = await fetch("/api/admin/bootstrap", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (res.status !== 503) {
    return { ok: res.ok, data: await res.json() };
  }

  const edgeRes = await fetch(getEdgeGatewayUrl(), {
    method: "POST",
    headers: getEdgeHeaders(),
    body: JSON.stringify({ action: "bootstrap", email, password }),
  });
  return { ok: edgeRes.ok, data: await edgeRes.json() };
}

/* Direct Admin Gateway helpers (via vote-gateway Edge Function) */

export async function fetchAdminIpLocks(electionId: string): Promise<IpLock[]> {
  const edgeRes = await fetch(
    `${getEdgeGatewayUrl()}?action=admin_ips&electionId=${encodeURIComponent(electionId)}`,
    { headers: getEdgeHeaders(), cache: "no-store" }
  );
  if (!edgeRes.ok) {
    throw new Error("Gagal memuat daftar IP.");
  }
  const data = await edgeRes.json();
  return (data.locks ?? []) as IpLock[];
}

export async function releaseAdminIpLock(params: {
  lockId?: string;
  electionId?: string;
  releaseAll?: boolean;
  releaseNote?: string;
}): Promise<void> {
  const res = await fetch(getEdgeGatewayUrl(), {
    method: "POST",
    headers: getEdgeHeaders(),
    body: JSON.stringify({ action: "admin_release_ip", ...params }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Gagal melepaskan kunci IP.");
  }
}

export async function uploadAdminAsset(
  bucket: "candidate-photos" | "candidate-pdfs",
  path: string,
  file: File
): Promise<{ publicUrl: string; path: string }> {
  const res = await fetch(getEdgeGatewayUrl(), {
    method: "POST",
    headers: getEdgeHeaders(),
    body: JSON.stringify({ action: "admin_upload_url", bucket, path }),
  });
  const data = await res.json();
  if (!res.ok || !data?.token) {
    throw new Error(data?.error || "Gagal menyiapkan upload file.");
  }

  const supabase = createClient();
  const { error: uploadErr } = await supabase.storage
    .from(bucket)
    .uploadToSignedUrl(data.path, data.token, file, {
      contentType: file.type,
    });

  if (uploadErr) {
    throw new Error(uploadErr.message);
  }

  return {
    publicUrl: data.publicUrl,
    path: data.path,
  };
}

export async function saveAdminCandidate(
  id: string | undefined,
  payload: Record<string, unknown>
): Promise<Candidate> {
  const res = await fetch(getEdgeGatewayUrl(), {
    method: "POST",
    headers: getEdgeHeaders(),
    body: JSON.stringify({ action: "admin_save_candidate", id, payload }),
  });
  const data = await res.json();
  if (!res.ok || !data?.candidate) {
    throw new Error(data?.error || "Gagal menyimpan kandidat.");
  }
  return data.candidate as Candidate;
}

export async function deleteAdminCandidate(candidateId: string): Promise<void> {
  const res = await fetch(getEdgeGatewayUrl(), {
    method: "POST",
    headers: getEdgeHeaders(),
    body: JSON.stringify({ action: "admin_delete_candidate", candidateId }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || "Gagal menghapus kandidat.");
  }
}

export async function saveAdminSettings(
  electionId: string,
  payload: Record<string, unknown>
): Promise<Election> {
  const res = await fetch(getEdgeGatewayUrl(), {
    method: "POST",
    headers: getEdgeHeaders(),
    body: JSON.stringify({ action: "admin_save_settings", electionId, payload }),
  });
  const data = await res.json();
  if (!res.ok || !data?.election) {
    throw new Error(data?.error || "Gagal menyimpan pengaturan.");
  }
  return data.election as Election;
}

export async function resetAdminElection(electionId: string): Promise<void> {
  const res = await fetch(getEdgeGatewayUrl(), {
    method: "POST",
    headers: getEdgeHeaders(),
    body: JSON.stringify({ action: "admin_reset_election", electionId }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || "Gagal mereset data pemilihan.");
  }
}
