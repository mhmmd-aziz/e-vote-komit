import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function normalizeIp(ip: string): string {
  const cleaned = ip.trim();
  if (cleaned.startsWith("::ffff:")) return cleaned.slice(7);
  if (cleaned === "::1") return "127.0.0.1";
  return cleaned;
}

function extractClientIp(req: Request): string {
  // Prefer trusted edge proxy headers set by Cloudflare / Supabase gateway
  const candidates = [
    req.headers.get("cf-connecting-ip"),
    req.headers.get("x-real-ip"),
    req.headers.get("x-forwarded-for"),
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const first = raw.split(",")[0]?.trim();
    if (first) return normalizeIp(first);
  }
  return "127.0.0.1";
}

function maskIp(ip: string): string {
  if (ip.includes(".")) {
    const parts = ip.split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.xxx.xxx`;
    }
  }
  if (ip.includes(":")) {
    const parts = ip.split(":");
    return `${parts.slice(0, 2).join(":")}:••••`;
  }
  return "xxx.xxx.xxx.xxx";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(
      { error: "Supabase service environment is unavailable." },
      500
    );
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const url = new URL(req.url);
  const ip = extractClientIp(req);

  try {
    if (req.method === "GET") {
      const action = url.searchParams.get("action") || "status";

      if (action === "bootstrap") {
        const { count, error } = await supabaseAdmin
          .from("admin_users")
          .select("user_id", { count: "exact", head: true });

        if (error) {
          return jsonResponse(
            { error: "Gagal memeriksa status admin." },
            500
          );
        }

        return jsonResponse({
          needsSetup: (count ?? 0) === 0,
          serverConfigured: true,
        });
      }

      const electionId = url.searchParams.get("electionId");
      if (!electionId) {
        return jsonResponse({ error: "electionId wajib diisi." }, 400);
      }

      const { data, error } = await supabaseAdmin
        .from("ip_locks")
        .select("id, voted_at")
        .eq("election_id", electionId)
        .eq("ip_address", ip)
        .eq("is_active", true)
        .maybeSingle();

      if (error) {
        return jsonResponse({ error: "Gagal memeriksa status IP." }, 500);
      }

      return jsonResponse({
        hasVoted: Boolean(data),
        ipMasked: maskIp(ip),
        votedAt: data?.voted_at ?? null,
        serverConfigured: true,
      });
    }

    if (req.method === "POST") {
      const body = await req.json();
      const action = body?.action || "vote";

      if (action === "bootstrap") {
        const email = String(body?.email || "").trim().toLowerCase();
        const password = String(body?.password || "");

        if (!email || password.length < 8) {
          return jsonResponse(
            { error: "Email valid dan password minimal 8 karakter wajib diisi." },
            400
          );
        }

        const { count, error: countErr } = await supabaseAdmin
          .from("admin_users")
          .select("user_id", { count: "exact", head: true });

        if (countErr) {
          return jsonResponse(
            { error: "Gagal memverifikasi status setup." },
            500
          );
        }

        if ((count ?? 0) > 0) {
          return jsonResponse(
            {
              error:
                "Akun admin sudah pernah dibuat. Pendaftaran admin pertama sudah dikunci.",
            },
            403
          );
        }

        const { data: userData, error: createUserError } =
          await supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            app_metadata: { role: "admin" },
          });

        if (createUserError || !userData.user) {
          return jsonResponse(
            { error: createUserError?.message || "Gagal membuat akun admin." },
            400
          );
        }

        const { error: insertError } = await supabaseAdmin
          .from("admin_users")
          .insert({
            user_id: userData.user.id,
            email,
          });

        if (insertError) {
          await supabaseAdmin.auth.admin.deleteUser(userData.user.id);
          return jsonResponse(
            { error: "Gagal mendaftarkan admin ke database." },
            500
          );
        }

        return jsonResponse({
          success: true,
          message: "Akun admin pertama berhasil dibuat.",
        });
      }

      // Vote action
      const electionId = body?.electionId;
      const candidateId = body?.candidateId;
      if (!electionId || !candidateId) {
        return jsonResponse(
          { error: "electionId dan candidateId wajib diisi." },
          400
        );
      }

      const userAgent = req.headers.get("user-agent") ?? "";
      const { error } = await supabaseAdmin.rpc("cast_anonymous_vote", {
        p_election_id: electionId,
        p_candidate_id: candidateId,
        p_ip_address: ip,
        p_user_agent: userAgent,
      });

      if (error) {
        const msg = error.message || "";
        if (msg.includes("ALREADY_VOTED_FROM_IP")) {
          return jsonResponse(
            {
              code: "ALREADY_VOTED_FROM_IP",
              ipMasked: maskIp(ip),
              error:
                "IP Anda sudah tercatat memilih pada pemilihan ini. Satu IP hanya dapat memilih satu kali. Jika terjadi kesalahan atau menggunakan jaringan bersama, silakan hubungi Admin untuk melepaskan kunci IP.",
            },
            409
          );
        }
        if (msg.includes("ELECTION_NOT_OPEN")) {
          return jsonResponse(
            { error: "Pemilihan saat ini sedang ditutup atau belum dimulai." },
            403
          );
        }
        if (
          msg.includes("ELECTION_NOT_FOUND") ||
          msg.includes("CANDIDATE_NOT_FOUND")
        ) {
          return jsonResponse(
            { error: "Data pemilihan atau kandidat tidak ditemukan." },
            404
          );
        }
        return jsonResponse(
          { error: "Gagal mencatat suara. Silakan coba lagi." },
          500
        );
      }

      return jsonResponse({
        success: true,
        ipMasked: maskIp(ip),
        message: "Suara Anda berhasil masuk secara anonim. Terima kasih!",
      });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch {
    return jsonResponse({ error: "Payload atau request tidak valid." }, 400);
  }
});
