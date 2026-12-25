import axios from "axios";

export interface UserProfile {
  id: string;
  email: string;
  is_active: boolean;
  created_at: string;
}

export interface WorkspaceProfile {
  id: string;
  name: string;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
  workspace: WorkspaceProfile;
}

const TOKEN_KEY = "kb_access_token";

const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");
if (apiBase) {
  axios.defaults.baseURL = apiBase;
}

// Initialize axios interceptor to attach bearer token

axios.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const getStoredToken = (): string | null => {
  return localStorage.getItem(TOKEN_KEY);
};

export const storeToken = (token: string) => {
  localStorage.setItem(TOKEN_KEY, token);
};

export const removeStoredToken = () => {
  localStorage.removeItem(TOKEN_KEY);
};

export const loginUser = async (email: string, password: string): Promise<AuthResponse> => {
  const res = await axios.post<AuthResponse>("/api/auth/login", { email, password });
  storeToken(res.data.access_token);
  return res.data;
};

export const registerUser = async (
  email: string,
  password: string,
  workspace_name?: string
): Promise<AuthResponse> => {
  const res = await axios.post<AuthResponse>("/api/auth/register", {
    email,
    password,
    workspace_name: workspace_name || "Personal Workspace",
  });
  storeToken(res.data.access_token);
  return res.data;
};

export const fetchCurrentProfile = async (): Promise<AuthResponse | null> => {
  const token = getStoredToken();
  if (!token) {
    return null;
  }
  try {
    const res = await axios.get<AuthResponse>("/api/auth/me");
    return res.data;
  } catch (err) {
    removeStoredToken();
    return null;
  }
};
