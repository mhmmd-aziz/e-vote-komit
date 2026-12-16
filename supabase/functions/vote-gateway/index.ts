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
          return jsonResponse({ error: "Gagal memeriksa status admin." }, 500);
        }
        return jsonResponse({
          needsSetup: (count ?? 0) === 0,
          serverConfigured: true,
        });
      }

      if (action === "admin_ips") {
        const electionId = url.searchParams.get("electionId");
        if (!electionId) {
          return jsonResponse({ error: "electionId wajib diisi." }, 400);
        }
        const { data, error } = await supabaseAdmin
          .from("ip_locks")
          .select("*")
          .eq("election_id", electionId)
          .order("voted_at", { ascending: false });

        if (error) {
          return jsonResponse({ error: "Gagal memuat daftar IP." }, 500);
        }
        return jsonResponse({ locks: data ?? [] });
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

      if (action === "admin_upload_url") {
        const bucket = body?.bucket;
        const path = body?.path;
        if (
          !["candidate-photos", "candidate-pdfs"].includes(bucket) ||
          typeof path !== "string" ||
          !path
        ) {
          return jsonResponse({ error: "Bucket atau path tidak valid." }, 400);
        }

        const { data, error } = await supabaseAdmin.storage
          .from(bucket)
          .createSignedUploadUrl(path);

        if (error || !data) {
          return jsonResponse(
            { error: error?.message || "Gagal membuat URL unggah." },
            500
          );
        }

        const { data: pub } = supabaseAdmin.storage
          .from(bucket)
          .getPublicUrl(path);

        return jsonResponse({
          signedUrl: data.signedUrl,
          token: data.token,
          path: data.path,
          publicUrl: pub.publicUrl,
        });
      }

      if (action === "admin_save_candidate") {
        const id = body?.id as string | undefined;
        const payload = body?.payload;
        if (!payload || !payload.election_id || !payload.name) {
          return jsonResponse({ error: "Data kandidat tidak lengkap." }, 400);
        }

        if (id) {
          const { data, error } = await supabaseAdmin
            .from("candidates")
            .update({ ...payload, updated_at: new Date().toISOString() })
            .eq("id", id)
            .select()
            .single();
          if (error) return jsonResponse({ error: error.message }, 400);
          return jsonResponse({ candidate: data });
        } else {
          const { data, error } = await supabaseAdmin
            .from("candidates")
            .insert({ ...payload, updated_at: new Date().toISOString() })
            .select()
            .single();
          if (error) return jsonResponse({ error: error.message }, 400);
          return jsonResponse({ candidate: data });
        }
      }

      if (action === "admin_delete_candidate") {
        const candidateId = body?.candidateId;
        if (!candidateId) {
          return jsonResponse({ error: "candidateId wajib diisi." }, 400);
        }

        const { data: cand } = await supabaseAdmin
          .from("candidates")
          .select("photo_path, pdf_path")
          .eq("id", candidateId)
          .maybeSingle();

        const { error } = await supabaseAdmin
          .from("candidates")
          .delete()
          .eq("id", candidateId);

        if (error) return jsonResponse({ error: error.message }, 400);

        if (cand?.photo_path) {
          await supabaseAdmin.storage
            .from("candidate-photos")
            .remove([cand.photo_path]);
        }
        if (cand?.pdf_path) {
          await supabaseAdmin.storage
            .from("candidate-pdfs")
            .remove([cand.pdf_path]);
        }

        return jsonResponse({ success: true });
      }

      if (action === "admin_release_ip") {
        const now = new Date().toISOString();
        const releaseNote =
          String(body?.releaseNote || "").trim() ||
          "Dilepas oleh admin karena kesalahan/jaringan bersama";

        if (body?.releaseAll && body?.electionId) {
          const { error } = await supabaseAdmin
            .from("ip_locks")
            .update({
              is_active: false,
              status: "released",
              released_at: now,
              release_note: releaseNote,
            })
            .eq("election_id", body.electionId)
            .eq("is_active", true);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ success: true });
        }

        if (!body?.lockId) {
          return jsonResponse({ error: "lockId wajib diisi." }, 400);
        }

        const { error } = await supabaseAdmin
          .from("ip_locks")
          .update({
            is_active: false,
            status: "released",
            released_at: now,
            release_note: releaseNote,
          })
          .eq("id", body.lockId)
          .eq("is_active", true);

        if (error) return jsonResponse({ error: error.message }, 500);
        return jsonResponse({ success: true });
      }

      if (action === "admin_save_settings") {
        const electionId = body?.electionId;
        const payload = body?.payload;
        if (!electionId || !payload) {
          return jsonResponse({ error: "Data pengaturan tidak lengkap." }, 400);
        }

        const { data, error } = await supabaseAdmin
          .from("elections")
          .update({ ...payload, updated_at: new Date().toISOString() })
          .eq("id", electionId)
          .select()
          .single();

        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ election: data });
      }

      if (action === "admin_reset_election") {
        const electionId = body?.electionId;
        if (!electionId) {
          return jsonResponse({ error: "electionId wajib diisi." }, 400);
        }

        const { error } = await supabaseAdmin.rpc("reset_election_data", {
          p_election_id: electionId,
        });
        if (error) return jsonResponse({ error: error.message }, 500);
        return jsonResponse({ success: true });
      }

      if (action === "bootstrap") {
        const email = String(body?.email || "").trim().toLowerCase();
        const password = String(body?.password || "");

        if (!email || password.length < 8) {
          return jsonResponse(
            {
              error:
                "Email valid dan password minimal 8 karakter wajib diisi.",
            },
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

      // Default: Vote action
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
