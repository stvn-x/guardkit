# guardkit

Type-safe **RBAC + ABAC** permission toolkit with dynamic conditions, full autocompletion, and optional React bindings.

- **Role-based** — `{ scope: { role: { action: boolean } } }` schema.
- **Attribute-based** — actions can resolve to a named `condition` evaluated at check time against a `resource` and a `payload`.
- **End-to-end type safety** — permission paths, roles, scopes, condition names, and condition `resource`/`payload` shapes are all inferred. You get autocomplete for `checkPermission`, `AuthGuard`, and the hooks.
- **Session-agnostic** — you inject how to read the current role; guardkit never touches cookies, storage, or your auth provider.
- **Ships ESM + CJS + types** — works in TypeScript and JavaScript projects.

## Install

```bash
npm install @stvn-x/guardkit react
```

> **v0.1 note:** React is a required peer dependency because the React bindings
> ship from the single package entry. A future release will split a
> framework-agnostic `@stvn-x/guardkit/core` entry for non-React (e.g.
> server-side) usage.

## Quick start

```ts
import { createAuthController } from '@stvn-x/guardkit';

const permissions = {
  'document': {
    admin:  { view: true, edit: true },
    editor: { view: true, edit: { condition: 'is-owner' } },
    viewer: { view: true, edit: false },
  },
} as const;

export const auth = createAuthController(
  () => getCurrentUser()?.role ?? null, // inject your own role resolver
  permissions,
  {
    'is-owner': ({ resource, payload }) =>
      !!resource && !!payload && resource.ownedIds.includes(payload.resourceId),
  }
);

// boolean action — no context needed
auth.checkPermission('document.view');

// condition action — context is required and fully typed
auth.checkPermission('document.edit', {
  payload: { resourceId: 42 },
  resource: { ownedIds: [42, 7] },
});
```

## Typing your conditions

Augment the registry **using the package name** so resource/payload are typed everywhere:

```ts
declare module '@stvn-x/guardkit' {
  interface ConditionDataRegistry {
    'is-owner': { ownedIds: number[] };
  }
  interface ConditionPayloadRegistry {
    'is-owner': { resourceId: number };
  }
}
```

After this, `ConditionName` is `'is-owner'`, and `resource` / `payload` are typed inside the matching callback and at every call site.

## Registering data once

Instead of passing `resource` on every check, register it once (e.g. after login). A `resource` passed in the check context always overrides the registered one.

```ts
auth.registerData('is-owner', { ownedIds: [42, 7] });
auth.checkPermission('document.edit', { payload: { resourceId: 42 } });
```

## React

```tsx
const { AuthGuard, hooks } = auth;

<AuthGuard
  permission="document.edit"
  context={{ payload: { resourceId: 42 } }}
  fallback={<NoAccess />}
  onDenied={() => track('denied')}
>
  <EditButton />
</AuthGuard>;

function EditButton() {
  const canEdit = hooks.useHas('document.edit', { payload: { resourceId: 42 } });
  return <button disabled={!canEdit}>Edit</button>;
}
```

## API

| Member | Description |
| --- | --- |
| `createAuthController(getRole, permissions, conditions?)` | Create an isolated controller. |
| `getPermissions()` / `setPermissions(schema)` | Read / replace the schema at runtime. |
| `registerCondition(name, fn)` | Register a condition callback. |
| `registerData(name, resource)` | Register default resource data for a condition. |
| `checkPermission(path, ctx?)` | Evaluate a single `scope.action` path. |
| `hasAll(paths, ctx?)` / `hasAny(paths, ctx?)` | Batch checks. |
| `isRole(role)` | Compare the current role. |
| `AuthGuard` | Component gate with `fallback` and `onDenied`. |
| `hooks.useHas(path, ctx?)` | Reactive boolean for the current render. |
| `hooks.useCheckPermission()` | Returns a stable check function. |

## Notes & limitations

- Checks are **not** reactive to role/permission/data changes on their own — a React re-render must occur for `useHas` to recompute. Drive re-renders from your existing auth/session state.
- `createAuthController` creates one isolated controller per call. Use one per app/domain; don't share mutable schemas across them unintentionally.

## License

MIT
