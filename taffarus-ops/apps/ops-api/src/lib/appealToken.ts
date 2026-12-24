export async function signAppealToken(
  actionId: string,
  userId: string,
  secret: string
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${actionId}:${userId}`)
  );
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyAppealToken(
  actionId: string,
  userId: string,
  token: string,
  secret: string
): Promise<boolean> {
  if (!token || !/^[0-9a-f]{64}$/i.test(token)) return false;
  const expected = await signAppealToken(actionId, userId, secret);
  const normalized = token.toLowerCase();
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ normalized.charCodeAt(i);
  }
  return diff === 0;
}
