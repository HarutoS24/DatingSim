import type {
  AvatarCheckRequest,
  AvatarCheckResult,
  AvatarTurnRequest,
  AvatarTurnResult,
  BasePersona,
  DevChatRequest,
  DevChatResponse,
  PartnerTurnRequest,
  PartnerTurnResponse,
  ProfilesResponse,
} from "../types/conversation";

const API_BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:8080";

export type HealthResponse = {
  status: string;
};

export async function getHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/api/health`);
  if (!res.ok) {
    throw new Error(`health check failed: ${res.status}`);
  }
  return res.json();
}

export async function getProfiles(personaId = "persona_001"): Promise<ProfilesResponse> {
  const res = await fetch(`${API_BASE}/api/profiles?personaId=${encodeURIComponent(personaId)}`);
  if (!res.ok) {
    throw new Error(`profiles fetch failed: ${res.status}`);
  }
  return res.json();
}

async function postJSON<TRes>(path: string, body: unknown): Promise<TRes> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = "";
    try {
      const j = await res.json();
      detail = j.error ?? "";
    } catch {
      // ignore
    }
    throw new Error(`${path} failed: ${res.status}${detail ? ` (${detail})` : ""}`);
  }
  return res.json();
}

export function postAvatarTurn(req: AvatarTurnRequest): Promise<AvatarTurnResult> {
  return postJSON<AvatarTurnResult>("/api/chat/avatar", req);
}

export function postAvatarCheck(req: AvatarCheckRequest): Promise<AvatarCheckResult> {
  return postJSON<AvatarCheckResult>("/api/chat/avatar/check", req);
}

export function postPartnerTurn(req: PartnerTurnRequest): Promise<PartnerTurnResponse> {
  return postJSON<PartnerTurnResponse>("/api/chat/partner", req);
}

// --- Developer-only ---

export async function getBasePersonas(): Promise<BasePersona[]> {
  const res = await fetch(`${API_BASE}/api/dev/base-personas`);
  if (!res.ok) {
    throw new Error(`base-personas fetch failed: ${res.status}`);
  }
  return res.json();
}

export function postDevChat(req: DevChatRequest): Promise<DevChatResponse> {
  return postJSON<DevChatResponse>("/api/dev/chat", req);
}
