/** Fixed namespaces/policy pairs only; never derive identifiers from a request. */
export function isStrictManagedReadOnlyDatabasePolicy() {
  return process.env.WASTEPAY_DB_POLICY_VERSION === 'managed-readonly-v3';
}

export function isManagedReadOnlyDatabasePolicy() {
  return (
    process.env.WASTEPAY_DB_POLICY_VERSION === 'managed-readonly-v2' ||
    isStrictManagedReadOnlyDatabasePolicy()
  );
}

export function isReadOnlyDatabasePolicy() {
  return process.env.WASTEPAY_DB_POLICY_VERSION === 'readonly-v1' || isManagedReadOnlyDatabasePolicy();
}

export function applicationDatabaseSchema() {
  return isManagedReadOnlyDatabasePolicy() ? 'wastepay_data' : 'public';
}

export function expectedReadOnlyReceipt() {
  if (isStrictManagedReadOnlyDatabasePolicy()) return 'p0-managed-readonly-v3';
  if (process.env.WASTEPAY_DB_POLICY_VERSION === 'managed-readonly-v2') return 'p0-managed-readonly-v2';
  if (process.env.WASTEPAY_DB_POLICY_VERSION === 'readonly-v1') return 'p0-readonly-v1';
  return undefined;
}
