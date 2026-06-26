import * as React from 'react';

import type {
  ActionConditionForPath,
  AuthController,
  AuthGuardProps,
  ConditionContext,
  ConditionFunction,
  ConditionKey,
  ConditionResource,
  ConditionsMap,
  GetRole,
  PermissionPath,
  PermissionSchema,
  Role,
} from './types';

/**
 * Create an isolated auth controller.
 *
 * @template T - permission schema type for this controller
 * @param getRole - resolves the current user's role (or null/undefined when
 *   unauthenticated). Injected so guardkit stays agnostic about session
 *   storage — wrap your cookie/JWT/context/store lookup here.
 * @param initialPermissions - initial permission schema
 * @param initialConditions - optional initial condition map (typed callbacks)
 * @returns AuthController<T> - controller exposing registration, checks, hooks
 */
export function createAuthController<T extends PermissionSchema>(
  getRole: GetRole,
  initialPermissions: T,
  initialConditions?: ConditionsMap
): AuthController<T> {
  const PATH_SEGMENTS = 2;

  let permissions = initialPermissions;

  // In-memory storage for registered condition data by condition name.
  // Apps call `registerData(name, resource)` to populate this map.
  const data: Map<string, unknown> = new Map();

  // Runtime registry of condition functions (name -> fn). We accept an
  // initial map so callers can pre-register typed condition callbacks.
  const conditions: Map<string, ConditionFunction> = new Map(
    initialConditions
      ? (Object.entries(initialConditions) as Array<[string, ConditionFunction]>)
      : []
  );

  function getPermissions(): T {
    return permissions;
  }

  function setPermissions(p: T): void {
    permissions = p;
  }

  /**
   * Register runtime data for a condition name. Stores the resource passed to
   * the condition callback when a permission referencing this condition is
   * evaluated. If the caller passes `resource` in the check context, that
   * value takes precedence over the registered one.
   */
  function registerData<K extends ConditionKey>(name: K, resource: ConditionResource<K>): void {
    data.set(name, resource);
  }

  /**
   * Register a condition callback for a condition name. The callback receives
   * a context with `resource` (registered data, or the caller's override),
   * `payload` (passed at check time), and any other context fields.
   */
  function registerCondition<K extends ConditionKey>(name: K, fn: ConditionFunction<K>): void {
    conditions.set(name, fn as ConditionFunction);
  }

  /**
   * Evaluate a permission path ("scope.action") for the current user.
   * Resolves the user's role via getRole, looks up the action in the schema,
   * and — if the action references a condition — invokes the condition with
   * the resolved context.
   */
  function checkPermission<P extends PermissionPath<T>>(
    path: P,
    ctx?: ConditionContext<ActionConditionForPath<T, P>>
  ): boolean {
    const parts = path.split('.');
    if (parts.length !== PATH_SEGMENTS) return false;

    const role = getRole();
    if (!role) return false;

    const [scope, action] = parts;
    if (!scope || !action) return false;
    const value = permissions?.[scope]?.[role]?.[action];

    if (value === undefined || value === false) return false;
    if (value === true) return true;

    if (typeof value === 'object' && value.condition) {
      const fn = conditions.get(value.condition);
      if (!fn) throw new Error(`Condition '${value.condition}' not registered.`);

      const registeredResource = data.get(value.condition) as Record<string, unknown> | undefined;
      // Caller's context.resource overrides registered data when provided.
      const resource = ctx?.resource !== undefined ? ctx.resource : registeredResource;

      return fn({ ...(ctx ?? {}), resource });
    }

    return false;
  }

  function hasAll<P extends PermissionPath<T>>(
    paths: P[],
    ctx?: ConditionContext<ActionConditionForPath<T, P>>
  ): boolean {
    return paths.every((path) => checkPermission(path, ctx));
  }

  function hasAny<P extends PermissionPath<T>>(
    paths: P[],
    ctx?: ConditionContext<ActionConditionForPath<T, P>>
  ): boolean {
    return paths.some((path) => checkPermission(path, ctx));
  }

  function isRole(role: Role<T>): boolean {
    return getRole() === role;
  }

  // React bindings. checkPermission closes over the mutable `permissions`,
  // `conditions`, and `data` references (they are mutated in place, never
  // reassigned to a new object), so an empty dep array is correct here.
  function useCheckPermission() {
    return React.useCallback(
      <P extends PermissionPath<T>>(
        path: P,
        ctx?: ConditionContext<ActionConditionForPath<T, P>>
      ) => checkPermission(path, ctx),
      []
    );
  }

  /**
   * Returns whether the current user has the given permission.
   *
   * checkPermission is synchronous and cheap (map lookups + one condition
   * call), so we compute during render via useMemo rather than holding a
   * loading state. Note: this is not reactive to role/permission/data changes
   * on its own — a re-render must be triggered for the value to update.
   */
  function useHas<P extends PermissionPath<T>>(
    path: P,
    ctx?: ConditionContext<ActionConditionForPath<T, P>>
  ): boolean {
    const ctxKey = serializeCtx(ctx);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ctxKey captures ctx by value; including ctx itself would re-run on every inline-object render
    return React.useMemo(() => checkPermission(path, ctx), [path, ctxKey]);
  }

  function AuthGuard<P extends PermissionPath<T>>(props: AuthGuardProps<T, P>) {
    const { permission, children, fallback = null, onDenied } = props;
    const context = 'context' in props ? props.context : undefined;

    const allowed = useHas(permission, context as ConditionContext<ActionConditionForPath<T, P>>);

    React.useEffect(() => {
      if (!allowed) onDenied?.();
    }, [allowed, onDenied]);

    return allowed
      ? React.createElement(React.Fragment, null, children as React.ReactNode)
      : React.createElement(React.Fragment, null, fallback as React.ReactNode);
  }

  return {
    getPermissions,
    setPermissions,
    registerCondition,
    registerData,
    checkPermission,
    hasAll,
    hasAny,
    isRole,
    AuthGuard,
    hooks: {
      useCheckPermission,
      useHas,
    },
  } as AuthController<T>;
}

/**
 * Serialize a check context into a stable string key for hook dependencies.
 * Falls back to a unique-ish marker when the context cannot be serialized
 * (e.g. it carries non-plain values), forcing a recompute that render.
 */
function serializeCtx(ctx: unknown): string {
  if (ctx === undefined) return '';
  try {
    return JSON.stringify(ctx) ?? '';
  } catch {
    return '__unserializable__';
  }
}
