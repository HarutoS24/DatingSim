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
}

export async function getProfiles(personaId = "persona_001"): Promise<ProfilesResponse> {
}

async function postJSON<TRes>(path: string, body: unknown): Promise<TRes> {
}

export function postAvatarTurn(req: AvatarTurnRequest): Promise<AvatarTurnResult> {
}

export function postAvatarCheck(req: AvatarCheckRequest): Promise<AvatarCheckResult> {
}

export function postPartnerTurn(req: PartnerTurnRequest): Promise<PartnerTurnResponse> {
}

// --- Developer-only ---

export async function getBasePersonas(): Promise<BasePersona[]> {
}

export function postDevChat(req: DevChatRequest): Promise<DevChatResponse> {
}
