import type { SyncChange, SyncPullResponse } from "./protocol";
import type { SyncTransport } from "./outbox";

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
}

export interface AuthSession {
  token: string;
  user: AuthenticatedUser;
  workspaceId: string;
  deviceId: string;
}

interface AuthResponse {
  token: string;
  user: AuthenticatedUser;
  workspaceId: string;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  role: "owner" | "admin" | "member" | "viewer";
}

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export class FastFlowApiClient implements SyncTransport {
  constructor(
    private readonly baseUrl: string,
    private readonly getToken: () => string | null,
    private readonly fetcher: typeof fetch = (...args) => globalThis.fetch(...args),
  ) {}

  async register(input: { email: string; password: string; displayName: string }): Promise<AuthResponse> {
    return this.request("/auth/register", { method: "POST", body: input }, false) as Promise<AuthResponse>;
  }

  async login(input: { email: string; password: string }): Promise<AuthResponse> {
    return this.request("/auth/login", { method: "POST", body: input }, false) as Promise<AuthResponse>;
  }

  async createDevice(input: { name: string; platform: string }): Promise<{ id: string }> {
    return this.request("/devices", { method: "POST", body: input }) as Promise<{ id: string }>;
  }

  async health(): Promise<{ status: string }> {
    return this.request("/health", { method: "GET" }, false) as Promise<{ status: string }>;
  }

  async listWorkspaces(): Promise<{ workspaces: WorkspaceSummary[] }> {
    return this.request("/workspaces", { method: "GET" }) as Promise<{ workspaces: WorkspaceSummary[] }>;
  }

  async inviteWorkspaceMember(
    workspaceId: string,
    input: { email: string; role: "admin" | "member" | "viewer" },
  ): Promise<{ workspaceId: string; userId: string; role: string }> {
    return this.request(`/workspaces/${encodeURIComponent(workspaceId)}/members`, {
      method: "POST",
      body: input,
    }) as Promise<{ workspaceId: string; userId: string; role: string }>;
  }

  async logout(): Promise<void> {
    await this.request("/auth/logout", { method: "POST" });
  }

  async push(changes: SyncChange[]): Promise<{ acceptedIds: string[] }> {
    return this.request("/sync/push", { method: "POST", body: { changes } }) as Promise<{ acceptedIds: string[] }>;
  }

  async pull(workspaceId: string, cursor: string | null): Promise<SyncPullResponse> {
    const params = new URLSearchParams({ workspaceId });
    if (cursor) params.set("cursor", cursor);
    return this.request(`/sync/pull?${params.toString()}`, { method: "GET" }) as Promise<SyncPullResponse>;
  }

  private async request(
    path: string,
    init: { method: string; body?: unknown },
    authenticated = true,
  ): Promise<unknown> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    const token = this.getToken();
    if (authenticated && token) headers.Authorization = `Bearer ${token}`;
    const fetcher = this.fetcher;
    const response = await fetcher(`${this.baseUrl.replace(/\/$/, "")}${path}`, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
          ? payload.error
          : `Request failed (${response.status})`;
      throw new ApiRequestError(response.status, message);
    }
    return payload;
  }
}
