// Claim before starting asynchronous loads so a later tap can cancel them too.
type Focus = { owner: object; pause: () => void };
let current: Focus | undefined;

export function claimAudioFocus(owner: object, pause: () => void) {
  const previous = current;
  const next = { owner, pause };
  current = next;
  if (previous && previous.owner !== owner) previous.pause();
  return () => current === next;
}

export function releaseAudioFocus(owner: object) {
  if (current?.owner === owner) current = undefined;
}
