export function make() {
  // ruleid: insecure-random-token
  const resetToken = Math.random().toString(36).slice(2);
  // ok: insecure-random-token
  const jitterMs = Math.floor(Math.random() * 100);
  // ok: insecure-random-token
  const inviteToken = crypto.randomUUID();
  return { resetToken, jitterMs, inviteToken };
}
