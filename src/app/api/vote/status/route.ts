import { NextResponse, type NextRequest } from "next/server";
import { getClientIp, maskIp } from "@/lib/ip";
import { createAdminClient, hasAdminSecretKey } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const electionId = request.nextUrl.searchParams.get("electionId");

  if (!hasAdminSecretKey()) {
    return NextResponse.json({
      hasVoted: false,
      ipMasked: maskIp(ip),
      votedAt: null,
      serverConfigured: false,
    });
  }

  if (!electionId) {
    return NextResponse.json(
      { error: "electionId wajib diisi." },
      { status: 400 }
    );
  }

  try {
    const supabaseAdmin = createAdminClient();
    const { data, error } = await supabaseAdmin
      .from("ip_locks")
      .select("id, voted_at")
      .eq("election_id", electionId)
      .eq("ip_address", ip)
      .eq("is_active", true)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: "Gagal memeriksa status IP." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      hasVoted: Boolean(data),
      ipMasked: maskIp(ip),
      votedAt: data?.voted_at ?? null,
      serverConfigured: true,
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan saat memeriksa status IP." },
      { status: 500 }
    );
  }
}
