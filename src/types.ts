// guardkit — type-safe RBAC + ABAC permission types.
//
// Supports a { scope: { role: { action: boolean | { condition: string } } } }
// permission schema with full autocomplete for checkPermission, AuthGuard,
// and the React hooks.

import type {
  ConditionDataRegistry,
  ConditionPayloadRegistry,
  RegistryMarkerKey,
} from './registry';

export type Primitive = boolean | number | string | null | undefined;

export type PermissionActionValue = boolean | { condition: ConditionName };
export type RolePermissions = Record<string, PermissionActionValue>;
export type ScopePermissions = Record<string, RolePermissions>;
export type PermissionSchema = Record<string, ScopePermissions>;

/**
 * Union of condition names from the app-augmented ConditionDataRegistry.
 * Use these names in the permission schema and when calling
 * registerCondition / registerData.
 */
export type ConditionName = Exclude<keyof ConditionDataRegistry & string, RegistryMarkerKey>;

/**
 * Key type for the registration APIs. Resolves to the augmented condition
 * union when any condition is declared, and falls back to `string` when the
 * registry is empty — so pure-RBAC (boolean-only) and untyped usage stay
 * permissive instead of collapsing to `never`.
 */
export type ConditionKey = [ConditionName] extends [never] ? string : ConditionName;

/**
 * Resolve the resource type for a condition name `K`.
 *
 * Resource is the per-condition data (e.g. the ids of records the user owns).
 * It is supplied via `registerData` or by passing `resource` in the
 * check context; context takes precedence when both are present.
 *
 * If the app augmented `ConditionDataRegistry` with `K`, this type is the
 * declared shape; otherwise it falls back to `Record<string, unknown>`.
 */
export type ConditionResource<K extends string = string> =
  K extends keyof ConditionDataRegistry
    ? ConditionDataRegistry[K]
    : Record<string, unknown>;

/**
 * Resolve the payload type for a condition name `K`.
 * Data passed when consuming AuthGuard or checkPermission for condition-based
 * permissions. Apps augment ConditionPayloadRegistry to get a typed `payload`
 * in condition callbacks.
 */
export type ConditionPayload<K extends string = string> =
  K extends keyof ConditionPayloadRegistry
    ? ConditionPayloadRegistry[K]
    : unknown;

/**
 * Context passed to condition functions when evaluating a permission with a
 * condition.
 *
 * - **resource**: Per-condition data. Comes from `registerData` by default; if
 *   the caller passes `resource` in the check context, that value takes
 *   precedence over the registered one.
 * - **payload**: Data passed at check time (e.g. a record id, entity id) — the
 *   "what we're checking access for." Typed via ConditionPayloadRegistry.
 * - **additionalArgs**: Any extra properties the caller passes in the context.
 */
export type ConditionContext<K extends string = string> = {
  resource?: ConditionResource<K>;
  payload?: ConditionPayload<K>;
  additionalArgs?: Record<string, unknown>;
};

/**
 * A condition function receives a context and returns a boolean.
 * When `K` matches an augmented registry key, `resource` and `payload` are
 * typed via ConditionDataRegistry and ConditionPayloadRegistry respectively.
 */
export type ConditionFunction<K extends string = string> = (
  ctx: ConditionContext<K>
) => boolean;

/**
 * Map of named condition callbacks. If the app declares keys on
 * `ConditionDataRegistry`, those keys will have typed callbacks here.
 */
export type ConditionsMap = {
  [K in ConditionKey]?: ConditionFunction<K>;
};

/**
 * Resolve the current user's role. Injected into createAuthController so the
 * package stays agnostic about how you store sessions (cookies, JWT, context,
 * Zustand, etc.). Return the role string, or null/undefined when there is no
 * authenticated user.
 */
export type GetRole = () => string | null | undefined;

// Utility type: generate "scope.action" string paths for permissions.
// Assumes structure: { scope: { role: { action: boolean } } }.
// Provides autocompletion for all valid "scope.action" paths in a schema.
export type DotPaths<T extends PermissionSchema> = {
  [S in Scope<T>]: T[S] extends object
    ? {
        [R in Role<T>]: T[S][R] extends object
          ? {
              [A in Action<T, S>]: `${S}.${A}`;
            }[Action<T, S>]
          : never;
      }[Role<T>]
    : never;
}[Scope<T>];

// Add `| ({} & string)` to also allow arbitrary strings (loses exhaustiveness).
export type PermissionPath<T extends PermissionSchema> = DotPaths<T>;

// --- Path -> Condition inference helpers ---
type PathScope<P extends string> = P extends `${infer S}.${string}` ? S : never;
type PathAction<P extends string> = P extends `${string}.${infer A}` ? A : never;
type ConditionFromValue<V> = V extends { condition: infer K extends ConditionName }
  ? K
  : never;

/**
 * Given a schema T and a dot path P ("scope.action"), produce the union of
 * condition names referenced by that action across all roles within the scope.
 * If an action is boolean for all roles, this resolves to never (no condition).
 */
export type ActionConditionForPath<
  T extends PermissionSchema,
  P extends PermissionPath<T>
> = PathScope<P> extends infer S extends Scope<T>
  ? PathAction<P> extends infer A extends string
    ? {
        [R in Role<T>]: ConditionFromValue<T[S][R][A]>;
      }[Role<T>]
    : never
  : never;

/**
 * Extract all scope names from a permission schema.
 * Provides autocomplete for scopes defined in the injected schema.
 */
export type Scope<T extends PermissionSchema> = keyof T & string;

/**
 * Extract all role names from a permission schema.
 * Provides autocomplete for roles defined in the injected schema.
 */
export type Role<T extends PermissionSchema> = {
  [S in Scope<T>]: keyof T[S] & string;
}[Scope<T>];

/**
 * Extract all action names for a given scope from a permission schema.
 * Provides autocomplete for actions defined in the injected schema.
 */
export type Action<T extends PermissionSchema, S extends Scope<T>> = {
  [R in Role<T>]: keyof T[S][R] & string;
}[Role<T>];

export type AuthGuardProps<
  T extends PermissionSchema,
  P extends PermissionPath<T>
> = (ActionConditionForPath<T, P> extends never
  ? {
      permission: P;
      context?: undefined;
    }
  : {
      permission: P;
      context: ConditionContext<ActionConditionForPath<T, P>>;
    }) & {
  /** Rendered when the permission check fails. Defaults to null. */
  fallback?: ReactNodeLike;
  /** Called when the permission check fails (e.g. redirect, analytics). */
  onDenied?: () => void;
  children?: ReactNodeLike;
};

/**
 * Minimal React-node-shaped type so the core type surface does not hard-depend
 * on @types/react. The controller casts to React's real types internally.
 */
export type ReactNodeLike = unknown;

/**
 * Runtime controller API returned by createAuthController.
 *
 * T - permission schema shape injected for this controller instance.
 */
export type AuthController<T extends PermissionSchema> = {
  /** Get the current permission schema for this controller. */
  getPermissions: () => T;
  /** Replace the permission schema for this controller. */
  setPermissions: (p: T) => void;

  /**
   * Register a condition callback for a condition name.
   * If the caller passes `resource` in the check context, that value is used
   * instead of the data registered via registerData.
   */
  registerCondition<K extends ConditionKey>(name: K, fn: ConditionFunction<K>): void;

  /**
   * Register runtime data for a condition name. Used when the condition is
   * evaluated unless the caller passes `resource` in the check context, in
   * which case the passed value takes precedence.
   */
  registerData<K extends ConditionKey>(name: K, resource: ConditionResource<K>): void;

  /**
   * Evaluate a permission path like "scope.action" with a context.
   * Context is required when the permission has conditions, optional otherwise.
   */
  checkPermission: <P extends PermissionPath<T>>(
    path: P,
    ctx?: ConditionContext<ActionConditionForPath<T, P>>
  ) => boolean;

  /** True only if every path passes. Paths with conditions share one context. */
  hasAll: <P extends PermissionPath<T>>(
    paths: P[],
    ctx?: ConditionContext<ActionConditionForPath<T, P>>
  ) => boolean;

  /** True if any path passes. Paths with conditions share one context. */
  hasAny: <P extends PermissionPath<T>>(
    paths: P[],
    ctx?: ConditionContext<ActionConditionForPath<T, P>>
  ) => boolean;

  /** Check if the current user's role matches the given role. */
  isRole: (role: Role<T>) => boolean;

  /** AuthGuard component to wrap protected UI. */
  AuthGuard: <P extends PermissionPath<T>>(props: AuthGuardProps<T, P>) => unknown;

  hooks: {
    /** Hook returning a permission check function bound to this controller. */
    useCheckPermission: () => <P extends PermissionPath<T>>(
      path: P,
      ctx?: ConditionContext<ActionConditionForPath<T, P>>
    ) => boolean;
    /** Hook returning the current boolean permission state. */
    useHas: <P extends PermissionPath<T>>(
      path: P,
      ctx?: ConditionContext<ActionConditionForPath<T, P>>
    ) => boolean;
  };
};
