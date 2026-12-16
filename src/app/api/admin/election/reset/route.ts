import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { electionId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload tidak valid." },
      { status: 400 }
    );
  }

  if (!body.electionId) {
    return NextResponse.json(
      { error: "electionId wajib diisi." },
      { status: 400 }
    );
  }

  const supabase = await createClient();

  // Delete votes (trigger decrements candidate vote_count), delete ip_locks, and ensure vote_count = 0
  const { error: votesErr } = await supabase
    .from("votes")
    .delete()
    .eq("election_id", body.electionId);

  if (votesErr) {
    return NextResponse.json(
      { error: "Gagal mereset data suara." },
      { status: 500 }
    );
  }

  const { error: locksErr } = await supabase
    .from("ip_locks")
    .delete()
    .eq("election_id", body.electionId);

  if (locksErr) {
    return NextResponse.json(
      { error: "Gagal mereset data kunci IP." },
      { status: 500 }
    );
  }

  await supabase
    .from("candidates")
    .update({ vote_count: 0 })
    .eq("election_id", body.electionId);

  return NextResponse.json({
    success: true,
    message: "Semua suara dan kunci IP berhasil direset ke 0.",
  });
}
