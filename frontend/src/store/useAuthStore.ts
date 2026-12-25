import { create } from "zustand";
import {
  fetchCurrentProfile,
  loginUser,
  registerUser,
  removeStoredToken,
  type AuthResponse,
  type UserProfile,
  type WorkspaceProfile,
} from "../api/auth";

interface AuthState {
  user: UserProfile | null;
  workspace: WorkspaceProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isAuthModalOpen: boolean;
  authModalMode: "login" | "register";

  openAuthModal: (mode?: "login" | "register") => void;
  closeAuthModal: () => void;
  initAuth: () => Promise<void>;
  login: (email: string, pass: string) => Promise<AuthResponse>;
  register: (email: string, pass: string, wsName?: string) => Promise<AuthResponse>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  workspace: null,
  isAuthenticated: false,
  isLoading: true,
  isAuthModalOpen: false,
  authModalMode: "login",

  openAuthModal: (mode = "login") =>
    set({ isAuthModalOpen: true, authModalMode: mode }),

  closeAuthModal: () => set({ isAuthModalOpen: false }),

  initAuth: async () => {
    try {
      set({ isLoading: true });
      const profile = await fetchCurrentProfile();
      if (profile && profile.user) {
        set({
          user: profile.user,
          workspace: profile.workspace,
          isAuthenticated: true,
          isLoading: false,
        });
      } else {
        set({
          user: null,
          workspace: null,
          isAuthenticated: false,
          isLoading: false,
        });
      }
    } catch {
      set({
        user: null,
        workspace: null,
        isAuthenticated: false,
        isLoading: false,
      });
    }
  },

  login: async (email: string, pass: string) => {
    const data = await loginUser(email, pass);
    set({
      user: data.user,
      workspace: data.workspace,
      isAuthenticated: true,
      isAuthModalOpen: false,
    });
    return data;
  },

  register: async (email: string, pass: string, wsName?: string) => {
    const data = await registerUser(email, pass, wsName);
    set({
      user: data.user,
      workspace: data.workspace,
      isAuthenticated: true,
      isAuthModalOpen: false,
    });
    return data;
  },


  logout: () => {
    removeStoredToken();
    set({
      user: null,
      workspace: null,
      isAuthenticated: false,
    });
  },
}));
