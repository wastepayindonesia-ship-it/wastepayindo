import {
  isStrictManagedReadOnlyDatabasePolicy as isStrictManagedReadOnlyDatabasePolicyImpl,
  isManagedReadOnlyDatabasePolicy as isManagedReadOnlyDatabasePolicyImpl,
  isReadOnlyDatabasePolicy as isReadOnlyDatabasePolicyImpl,
  applicationDatabaseSchema as applicationDatabaseSchemaImpl,
  expectedReadOnlyReceipt as expectedReadOnlyReceiptImpl,
} from './policy.mjs';

/** Fixed namespaces/policy pairs only; never derive identifiers from a request. */
export function isStrictManagedReadOnlyDatabasePolicy(): boolean {
  return isStrictManagedReadOnlyDatabasePolicyImpl();
}

export function isManagedReadOnlyDatabasePolicy(): boolean {
  return isManagedReadOnlyDatabasePolicyImpl();
}

export function isReadOnlyDatabasePolicy(): boolean {
  return isReadOnlyDatabasePolicyImpl();
}

export function applicationDatabaseSchema(): 'public' | 'wastepay_data' {
  return applicationDatabaseSchemaImpl() as 'public' | 'wastepay_data';
}

export function expectedReadOnlyReceipt(): string | undefined {
  return expectedReadOnlyReceiptImpl();
}
