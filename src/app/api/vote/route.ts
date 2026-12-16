import { NextResponse, type NextRequest } from "next/server";
import { getClientIp, maskIp } from "@/lib/ip";
import { createAdminClient, hasAdminSecretKey } from "@/lib/supabase/admin";

export async function POST(request: NextRequest) {
  if (!hasAdminSecretKey()) {
    return NextResponse.json(
      {
        error:
          "Server belum dikonfigurasi: SUPABASE_SECRET_KEY (atau SUPABASE_SERVICE_ROLE_KEY) belum diisi.",
      },
      { status: 503 }
    );
  }

  let body: { electionId?: string; candidateId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Format payload tidak valid." },
      { status: 400 }
    );
  }

  const { electionId, candidateId } = body;
  if (!electionId || !candidateId) {
    return NextResponse.json(
      { error: "electionId dan candidateId wajib diisi." },
      { status: 400 }
    );
  }

  const ip = getClientIp(request);
  const userAgent = request.headers.get("user-agent") ?? "";

  try {
    const supabaseAdmin = createAdminClient();
    const { error } = await supabaseAdmin.rpc("cast_anonymous_vote", {
      p_election_id: electionId,
      p_candidate_id: candidateId,
      p_ip_address: ip,
      p_user_agent: userAgent,
    });

    if (error) {
      const msg = error.message || "";
      if (msg.includes("ALREADY_VOTED_FROM_IP")) {
        return NextResponse.json(
          {
            code: "ALREADY_VOTED_FROM_IP",
            ipMasked: maskIp(ip),
            error:
              "IP Anda sudah tercatat memilih pada pemilihan ini. Satu IP hanya dapat memilih satu kali. Jika terjadi kesalahan atau menggunakan jaringan bersama, silakan hubungi Admin untuk melepaskan kunci IP.",
          },
          { status: 409 }
        );
      }
      if (msg.includes("ELECTION_NOT_OPEN")) {
        return NextResponse.json(
          { error: "Pemilihan saat ini sedang ditutup atau belum dimulai." },
          { status: 403 }
        );
      }
      if (
        msg.includes("ELECTION_NOT_FOUND") ||
        msg.includes("CANDIDATE_NOT_FOUND")
      ) {
        return NextResponse.json(
          { error: "Data pemilihan atau kandidat tidak ditemukan." },
          { status: 404 }
        );
      }
      return NextResponse.json(
        { error: "Gagal mencatat suara. Silakan coba lagi." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      ipMasked: maskIp(ip),
      message: "Suara Anda berhasil masuk secara anonim. Terima kasih!",
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat menyimpan suara." },
      { status: 500 }
    );
  }
}
