import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getProjectForUser } from "@/lib/services/projects";
import { distillPersonaVoiceFromChat, parseDistillMode } from "@/lib/services/interviewer-personas";

// Same cap as the import parse route.
const MAX_TOTAL_CHARS = 64_000_000;

const bodySchema = z.object({
  projectId: z.string().min(1),
  participantKey: z.string().min(1).max(320),
  mode: z.unknown().optional(),
  files: z
    .array(z.object({ content: z.string().min(1), spaceName: z.string().optional(), groupInfo: z.string().optional() }))
    .min(1),
});

// POST /api/interviewer-personas/:id/distill-chat { projectId, participantKey, files, mode }
// Distill the persona's voice from one participant's lines in a Google Chat export the user uploads
// (their own export; pick the participant with /api/import/google-chat/parse first). The export is
// parsed in memory and never stored; only the resulting voice profile is (GitHub #15).
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "projectId, participantKey and files required" }, { status: 400 });
  }
  if (parsed.data.files.reduce((n, f) => n + f.content.length, 0) > MAX_TOTAL_CHARS) {
    return NextResponse.json({ error: "Upload too large. Split the export into smaller batches." }, { status: 413 });
  }
  try {
    await getProjectForUser(user.id, parsed.data.projectId);
  } catch {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  const mode = parseDistillMode(parsed.data.mode);
  if (!mode.ok) return NextResponse.json({ error: mode.error }, { status: 400 });

  try {
    const persona = await distillPersonaVoiceFromChat(
      parsed.data.projectId,
      id,
      parsed.data.files,
      parsed.data.participantKey,
      user.id,
      mode.value,
    );
    return NextResponse.json({ persona });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to distill voice";
    const status =
      message === "Persona not found" ? 404 : /not found in the export|too short|too long|required/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
