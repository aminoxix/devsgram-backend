// Shared shape for a user as exposed to other users (likes, comments,
// follows, search, conversations) -- one place to add/remove a public field.
export const PUBLIC_USER_SELECT = {
  id: true,
  username: true,
  avatarUrl: true,
  verificationTier: true,
} as const;
