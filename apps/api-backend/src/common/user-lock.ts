/** Makes count-then-insert limits hold: requests with the same key run one after another until commit. */
export async function lockFor(tx: any, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}
