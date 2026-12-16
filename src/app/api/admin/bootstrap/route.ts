import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient, hasAdminSecretKey } from "@/lib/supabase/admin";

export async function GET() {
  const configured = hasAdminSecretKey();
  if (!configured) {
    return NextResponse.json({
      needsSetup: false,
      serverConfigured: false,
    });
  }

  try {
    const supabaseAdmin = createAdminClient();
    const { count, error } = await supabaseAdmin
      .from("admin_users")
      .select("user_id", { count: "exact", head: true });

    if (error) {
      return NextResponse.json(
        { error: "Gagal memeriksa status admin." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      needsSetup: (count ?? 0) === 0,
      serverConfigured: true,
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!hasAdminSecretKey()) {
    return NextResponse.json(
      {
        error:
          "SUPABASE_SECRET_KEY (atau SUPABASE_SERVICE_ROLE_KEY) belum dikonfigurasi.",
      },
      { status: 503 }
    );
  }

  let body: { email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload tidak valid." },
      { status: 400 }
    );
  }

  const email = body.email?.trim().toLowerCase();
  const password = body.password;

  if (!email || !password || password.length < 8) {
    return NextResponse.json(
      { error: "Email valid dan password minimal 8 karakter wajib diisi." },
      { status: 400 }
    );
  }

  try {
    const supabaseAdmin = createAdminClient();

    // Only allow creating the first admin when admin_users is empty
    const { count, error: countError } = await supabaseAdmin
      .from("admin_users")
      .select("user_id", { count: "exact", head: true });

    if (countError) {
      return NextResponse.json(
        { error: "Gagal memverifikasi status setup." },
        { status: 500 }
      );
    }

    if ((count ?? 0) > 0) {
      return NextResponse.json(
        {
          error:
            "Akun admin sudah pernah dibuat. Pendaftaran admin pertama sudah dikunci.",
        },
        { status: 403 }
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
      return NextResponse.json(
        {
          error:
            createUserError?.message || "Gagal membuat akun auth admin.",
        },
        { status: 400 }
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
      return NextResponse.json(
        { error: "Gagal mendaftarkan admin ke database." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Akun admin pertama berhasil dibuat. Silakan login.",
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan saat setup admin." },
      { status: 500 }
    );
  }
}
