import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { canDo, getSessionAdmin, type AdminAction } from "@/lib/permissions";
import { createPresignedUploadUrl } from "@/lib/r2";

const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

// Generous on purpose — well above any product photo or homepage hero
// clip actually in use — this exists to stop an absurdly large upload
// (wrong file picked, huge unedited camera export) from ever reaching
// R2, not to fine-tune real content.
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 250 * 1024 * 1024;

// Only formats every browser can show. SVG is left out because it can carry
// scripts, and HEIC because most browsers can't display it.
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "image/avif"];

// Who may put files where: any one of the listed permissions is enough.
const FOLDER_ACTIONS: Record<string, AdminAction[]> = {
  products: ["PRODUCTS_CREATE", "PRODUCTS_EDIT"],
  homepage: ["HOMEPAGE_EDIT_CONTENT", "HOMEPAGE_EDIT_TILES", "HOMEPAGE_EDIT_PROMO_BANNER"],
  "instagram-drafts": ["INSTAGRAM_DRAFTS_REVIEW"],
};

export async function POST(request: Request) {
  // Checks isActive, not just "has a valid session" — a deactivated
  // admin's browser session otherwise stayed able to upload arbitrary
  // files until it naturally expired, the only admin endpoint that
  // didn't honor deactivation.
  const admin = await getSessionAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const filename = typeof body?.filename === "string" ? body.filename : "";
  const contentType = typeof body?.contentType === "string" ? body.contentType : "";
  const folder = typeof body?.folder === "string" ? body.folder : "";
  const size = typeof body?.size === "number" ? body.size : null;

  const actions = Object.hasOwn(FOLDER_ACTIONS, folder) ? FOLDER_ACTIONS[folder] : null;
  if (!actions || !actions.some((action) => canDo(admin, action))) {
    return NextResponse.json({ error: "You don't have permission to upload here." }, { status: 403 });
  }

  const isImage = ALLOWED_IMAGE_TYPES.includes(contentType);
  if (!isImage && !ALLOWED_VIDEO_TYPES.includes(contentType)) {
    return NextResponse.json({ error: "Unsupported file type." }, { status: 400 });
  }

  const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  // The size is signed into the upload link, so storage refuses a file of any
  // other length.
  if (size === null || !Number.isInteger(size) || size <= 0) {
    return NextResponse.json({ error: "That file looks empty." }, { status: 400 });
  }
  if (size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return NextResponse.json(
      { error: `File is too large. Maximum size is ${maxMb}MB.` },
      { status: 400 },
    );
  }

  const extension = filename.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const key = `${folder}/${randomBytes(8).toString("hex")}.${extension}`;

  try {
    const { uploadUrl, publicUrl } = await createPresignedUploadUrl(key, contentType, size);
    return NextResponse.json({ uploadUrl, publicUrl });
  } catch (error) {
    console.error("[R2 presign error]", error);
    return NextResponse.json({ error: "Could not start upload." }, { status: 500 });
  }
}
