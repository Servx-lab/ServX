export interface AuthUser {
  id: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  dateOfBirth?: string | null;
  occupation?: string | null;
  headline?: string | null;
  bio?: string | null;
  location?: string | null;
  website?: string | null;
  linkedin?: string | null;
  github?: string | null;
}


export interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  isGitHubLinked: boolean;
  /** The server has the sign-in, and with it any new GitHub token. */
  isGitHubReady: boolean;
  signInWithGitHub: (shouldNavigate?: boolean) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  linkGitHub: (shouldNavigate?: boolean) => Promise<void>;
  refreshGitHubConnection: () => Promise<void>;
  disconnectGitHub: () => Promise<void>;
  logout: () => Promise<void>;
  isDevicePendingApproval: boolean;
  isDeviceSetupRequired: boolean;
  isDeviceDenied: boolean;
}

export interface SyncUserPayload {
  name?: string;
  avatarUrl?: string;
  githubAccessToken?: string;
  githubRefreshToken?: string;
}
