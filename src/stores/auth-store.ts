import { create } from 'zustand'
import type { CloudUser } from '../services/cloud/cloud-backend'

export type AuthStatus =
  /** No cloud configuration in this build: the app runs local-only. */
  | 'disabled'
  | 'loading'
  | 'signed-out'
  | 'signed-in'

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error'

export interface AuthStoreState {
  status: AuthStatus
  user: CloudUser | null
  syncStatus: SyncStatus
  syncError: string | null
  lastSyncedAt: string | null
  authDialogOpen: boolean
  setAuth: (status: AuthStatus, user: CloudUser | null) => void
  setSync: (status: SyncStatus, error?: string | null) => void
  openAuthDialog: () => void
  closeAuthDialog: () => void
}

export const useAuthStore = create<AuthStoreState>()((set) => ({
  status: 'disabled',
  user: null,
  syncStatus: 'idle',
  syncError: null,
  lastSyncedAt: null,
  authDialogOpen: false,
  setAuth: (status, user) =>
    set((state) => ({
      status,
      user,
      ...(user?.uid !== state.user?.uid ? { syncStatus: 'idle' as const, syncError: null, lastSyncedAt: null } : {}),
    })),
  setSync: (syncStatus, error = null) =>
    set(() => ({
      syncStatus,
      syncError: syncStatus === 'error' ? error : null,
      ...(syncStatus === 'synced' ? { lastSyncedAt: new Date().toISOString() } : {}),
    })),
  openAuthDialog: () => set({ authDialogOpen: true }),
  closeAuthDialog: () => set({ authDialogOpen: false }),
}))
