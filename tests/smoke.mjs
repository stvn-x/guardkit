// Runtime smoke test against the built ESM bundle.
// Generic demo only (a document store with owner-based edit access).
import assert from 'node:assert';
import { createAuthController } from '../dist/index.js';

const permissions = {
  document: {
    admin: { view: true, edit: true, delete: true },
    editor: { view: true, edit: { condition: 'is-owner' }, delete: false },
    viewer: { view: true, edit: false, delete: false },
  },
};

let role = 'editor';
const auth = createAuthController(() => role, permissions, {
  'is-owner': ({ resource, payload }) =>
    !!resource && !!payload && resource.ownedIds.includes(payload.resourceId),
});

// boolean actions
assert.equal(auth.checkPermission('document.view'), true, 'editor can view');

// condition: allowed when resourceId is owned
assert.equal(
  auth.checkPermission('document.edit', { payload: { resourceId: 1 }, resource: { ownedIds: [1, 2] } }),
  true,
  'editor edits owned document 1'
);
// condition: denied when resourceId is not owned
assert.equal(
  auth.checkPermission('document.edit', { payload: { resourceId: 9 }, resource: { ownedIds: [1, 2] } }),
  false,
  'editor cannot edit document 9'
);

// registerData path (no resource passed at check time)
auth.registerData('is-owner', { ownedIds: [5] });
assert.equal(
  auth.checkPermission('document.edit', { payload: { resourceId: 5 } }),
  true,
  'registered data is used'
);
// ctx.resource overrides registered data
assert.equal(
  auth.checkPermission('document.edit', { payload: { resourceId: 5 }, resource: { ownedIds: [] } }),
  false,
  'ctx.resource overrides registered'
);

// role-sensitive: viewer cannot edit
role = 'viewer';
assert.equal(auth.checkPermission('document.edit'), false, 'viewer cannot edit');
assert.equal(auth.isRole('viewer'), true, 'isRole reflects current role');

// unauthenticated
role = null;
assert.equal(auth.checkPermission('document.view'), false, 'no role => denied');

// batch helpers
role = 'admin';
assert.equal(auth.hasAll(['document.view', 'document.edit']), true, 'admin hasAll');
role = 'viewer';
assert.equal(auth.hasAny(['document.view', 'document.edit']), true, 'viewer hasAny view');
assert.equal(auth.hasAll(['document.view', 'document.edit']), false, 'viewer not hasAll');

// unregistered condition throws
const broken = createAuthController(() => 'editor', permissions);
assert.throws(
  () => broken.checkPermission('document.edit', { payload: { resourceId: 1 } }),
  /not registered/,
  'throws on unregistered condition'
);

console.log('OK: all runtime smoke assertions passed');
