/*
 * Type-level smoke test. Compiled with `npm run test:types` (no emit).
 * Verifies module augmentation flows through to ConditionName, resource,
 * payload typing, and permission-path autocomplete inference.
 *
 * Everything here is a generic demo (a document store with owner-based edit
 * access) — it is not tied to any particular application.
 */

import { createAuthController } from '@stvn-x/guardkit';
import type { ConditionContext, PermissionPath } from '@stvn-x/guardkit';

// --- Consumer augmentation, exactly as a real app would write it ---
declare module '@stvn-x/guardkit' {
  interface ConditionDataRegistry {
    'is-owner': { ownedIds: number[] };
  }
  interface ConditionPayloadRegistry {
    'is-owner': { resourceId: number };
  }
}

const permissions = {
  document: {
    admin: { view: true, edit: true, delete: true },
    editor: { view: true, edit: { condition: 'is-owner' }, delete: false },
    viewer: { view: true, edit: false, delete: false },
  },
} as const;

type Schema = typeof permissions;

// Helper to assert a value is assignable to a type at compile time.
const expectType = <T>(_value: T): void => undefined;

const controller = createAuthController(() => 'editor', permissions, {
  'is-owner': ({ resource, payload }) => {
    // resource is typed from ConditionDataRegistry
    expectType<{ ownedIds: number[] } | undefined>(resource);
    // payload is typed from ConditionPayloadRegistry
    expectType<{ resourceId: number } | undefined>(payload);
    if (!resource || !payload) return false;
    return resource.ownedIds.includes(payload.resourceId);
  },
});

// Valid permission paths should be accepted.
expectType<PermissionPath<Schema>>('document.view');
expectType<PermissionPath<Schema>>('document.edit');
expectType<PermissionPath<Schema>>('document.delete');

// checkPermission with a condition path requires the typed context.
controller.checkPermission('document.edit', {
  payload: { resourceId: 1 },
  resource: { ownedIds: [1, 2, 3] },
});

// checkPermission on a boolean-only path needs no context.
controller.checkPermission('document.view');

// registerData is keyed by augmented condition names with typed resource.
controller.registerData('is-owner', { ownedIds: [1, 2] });

// Batch helpers accept arrays of valid paths.
controller.hasAll(['document.view']);
controller.hasAny(['document.view', 'document.edit'], {
  payload: { resourceId: 9 },
});

// Context type is exported and usable standalone.
const ctx: ConditionContext<'is-owner'> = {
  payload: { resourceId: 5 },
  resource: { ownedIds: [5] },
};
expectType<ConditionContext<'is-owner'>>(ctx);

// @ts-expect-error — unknown action must be rejected.
controller.checkPermission('document.archive');

// @ts-expect-error — unknown scope must be rejected.
controller.checkPermission('nope.view');
