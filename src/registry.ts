/*
 * Augmentable registry interfaces for guardkit.
 *
 * Augment these from your app to get fully typed condition callbacks. Use the
 * exact published module specifier so the augmentation merges with the
 * interfaces guardkit re-exports:
 *
 *   declare module '@stvn-x/guardkit' {
 *     interface ConditionDataRegistry {
 *       'is-owner': { ownedIds: number[] };
 *     }
 *     interface ConditionPayloadRegistry {
 *       'is-owner': { resourceId: number };
 *     }
 *   }
 *
 * After augmenting, `ConditionName` resolves to the union of your condition
 * keys, and `resource` / `payload` are typed inside the matching callbacks.
 */

/** Resource shapes passed via registerData(name, resource). */
export interface ConditionDataRegistry {
  /** Marker key — avoids empty-interface lint. Excluded from ConditionName. */
  readonly __conditionDataRegistryMarker?: never;
}

/** Payload shapes passed in the check context (e.g. a record id, entity id). */
export interface ConditionPayloadRegistry {
  readonly __conditionPayloadRegistryMarker?: never;
}

/** Internal marker keys that must never surface as real condition names. */
export type RegistryMarkerKey =
  | '__conditionDataRegistryMarker'
  | '__conditionPayloadRegistryMarker';
