import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const electionId = request.nextUrl.searchParams.get("electionId");
  if (!electionId) {
    return NextResponse.json(
      { error: "electionId wajib diisi." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ip_locks")
    .select("*")
    .eq("election_id", electionId)
    .order("voted_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: "Gagal memuat daftar IP pemilih." },
      { status: 500 }
    );
  }

  return NextResponse.json({ locks: data ?? [] });
}
