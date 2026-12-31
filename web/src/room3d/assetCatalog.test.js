import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listAssetCatalog } from './assetCatalog.js'

test('refinement assets record source, license, and material profile', () => {
  const rows = listAssetCatalog()
  assert.ok(rows.length >= 4)
  for (const row of rows) {
    assert.ok(row.id)
    assert.ok(row.source)
    assert.ok(row.license)
    assert.ok(row.dimensions)
    assert.ok(row.material_profile)
    assert.ok(row.compatibility)
  }
})
