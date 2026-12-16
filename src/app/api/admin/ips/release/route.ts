import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    lockId?: string;
    electionId?: string;
    releaseAll?: boolean;
    releaseNote?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const releaseNote =
    body.releaseNote?.trim() || "Dilepas oleh admin karena kesalahan/jaringan bersama";
  const now = new Date().toISOString();

  if (body.releaseAll && body.electionId) {
    const { error } = await supabase
      .from("ip_locks")
      .update({
        is_active: false,
        status: "released",
        released_at: now,
        released_by: admin.userId,
        release_note: releaseNote,
      })
      .eq("election_id", body.electionId)
      .eq("is_active", true);

    if (error) {
      return NextResponse.json(
        { error: "Gagal melepaskan semua kunci IP." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Semua kunci IP aktif berhasil dilepas.",
    });
  }

  if (!body.lockId) {
    return NextResponse.json(
      { error: "lockId wajib diisi." },
      { status: 400 }
    );
  }

  const { error } = await supabase
    .from("ip_locks")
    .update({
      is_active: false,
      status: "released",
      released_at: now,
      released_by: admin.userId,
      release_note: releaseNote,
    })
    .eq("id", body.lockId)
    .eq("is_active", true);

  if (error) {
    return NextResponse.json(
      { error: "Gagal melepaskan kunci IP." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    message: "Kunci IP berhasil dilepas. IP tersebut dapat memilih kembali.",
  });
}
