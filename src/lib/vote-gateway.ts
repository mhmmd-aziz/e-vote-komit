import type { VoteStatusResponse } from "@/lib/types";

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
): Promise<{ ok: boolean; data: { success?: boolean; error?: string; message?: string } }> {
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
