export function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
    googleConnected: Boolean(user.googleSub),
    hasPassword: Boolean(user.passwordHash),
  };
}
