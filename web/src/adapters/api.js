import { isStaticMode } from './mode.js'
export { isStaticMode }
import {
  staticGetBalance,
  staticGetBots,
  staticGetCakes,
  staticGetCakesGallery,
  staticGetClaims,
  staticGetPraise,
  staticPostBotShoutout,
  staticPostCakeNote,
  staticPostClaim,
  staticGetGear,
  staticGetGearCatalog,
  staticGetGearManifest,
  staticGetAvatarOptions,
  staticGetRoomView,
  staticPostGear,
  staticPatchAvatar,
  staticPostWishlist,
  staticSetControlMode,
} from './staticStore.js'
// Per-bot wallet/avatar scoping. An empty bot id keeps the legacy default-bot behavior.
function cleanBotId(botId) {
  return typeof botId === 'string' ? botId.trim() : ''
}

function botQuery(path, botId) {
  const id = cleanBotId(botId)
  if (!id) return path
  return `${path}${path.includes('?') ? '&' : '?'}bot_id=${encodeURIComponent(id)}`
}

function withBot(payload, botId) {
  const id = cleanBotId(botId)
  return id ? { ...payload, bot_id: id } : payload
}

async function readJson(response) {
  try {
    return await response.json()
  } catch {
    return null
  }
}

function isClaim(body) {
  return Boolean(
    body
    && typeof body === 'object'
    && typeof body.cake_name === 'string'
    && body.cake_name !== ''
    && typeof body.id === 'string'
    && body.id !== '',
  )
}

export async function postClaim(feedback, botId = '', botName = '') {
  if (isStaticMode) return staticPostClaim(feedback, botId, botName)
  let response
  try {
    response = await globalThis.fetch('/v1/claims', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ feedback }),
    })
  } catch {
    return { awarded: false, status: 0, reason: '', claim: null }
  }
  const body = await readJson(response)
  if (response.status === 201) {
    return {
      awarded: true,
      status: 201,
      reason: '',
      claim: isClaim(body) ? body : null,
    }
  }
  const reason = body && typeof body.reason === 'string' ? body.reason : ''
  return { awarded: false, status: response.status, reason, claim: null }
}

export async function getClaims() {
  if (isStaticMode) return staticGetClaims()
  const response = await globalThis.fetch('/v1/claims?limit=200&order=desc', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('claims failed')
  const body = await readJson(response)
  if (!body || !Array.isArray(body.claims)) throw new Error('claims failed')
  return body
}

export async function getCakes() {
  if (isStaticMode) return staticGetCakes()
  const response = await globalThis.fetch('/v1/cakes', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('cakes failed')
  const body = await readJson(response)
  if (!body || !Array.isArray(body.cakes)) throw new Error('cakes failed')
  return body.cakes
}

export async function getBalance(botId = '') {
  if (isStaticMode) return staticGetBalance(botId)
  const response = await globalThis.fetch(botQuery('/v1/balance', botId), {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('balance failed')
  const body = await readJson(response)
  if (!body || typeof body.balance !== 'number') throw new Error('balance failed')
  return body
}

export async function getGearCatalog() {
  if (isStaticMode) return staticGetGearCatalog()
  const response = await globalThis.fetch('/v1/gear/catalog', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('catalog failed')
  const body = await readJson(response)
  if (!body || !Array.isArray(body.items)) throw new Error('catalog failed')
  return body
}

export async function getGearManifest() {
  if (isStaticMode) return staticGetGearManifest()
  const response = await globalThis.fetch('/v1/gear/manifest', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('manifest failed')
  const body = await readJson(response)
  if (!body || !Array.isArray(body.items)) throw new Error('manifest failed')
  return body
}

export async function getAvatarState(botId = '') {
  if (isStaticMode) {
    const [options, gear, ledger, balance, room] = await Promise.all([
      staticGetAvatarOptions(botId),
      staticGetGear(botId),
      staticGetClaims(),
      staticGetBalance(botId),
      staticGetRoomView(botId),
    ])
    return {
      ...room,
      character: options.avatar ? options.avatar.character : gear.avatar.character,
      avatar: options.avatar || gear.avatar,
      equipped: gear.items.filter((item) => item.equipped).map((item) => item.id),
      ledger,
      balance,
      state_hash: room.state_hash,
    }
  }
  const response = await globalThis.fetch(botQuery('/v1/avatar/state', botId), {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('avatar state failed')
  const body = await readJson(response)
  if (!body || !body.character || !body.ledger || typeof body.state_hash !== 'string') {
    throw new Error('avatar state failed')
  }
  return body
}

export async function getAvatarOptions(botId = '') {
  if (isStaticMode) return staticGetAvatarOptions(botId)
  const response = await globalThis.fetch(botQuery('/v1/avatar/options', botId), {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('avatar options failed')
  const body = await readJson(response)
  if (!body || !body.avatar) throw new Error('avatar options failed')
  return body
}

export async function patchAvatar(avatar, botId = '') {
  if (isStaticMode) return staticPatchAvatar(avatar, botId)
  let response
  try {
    response = await globalThis.fetch('/v1/avatar', {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(withBot(avatar && typeof avatar === 'object' ? avatar : {}, botId)),
    })
  } catch {
    return { ok: false }
  }
  const body = await readJson(response)
  return { ok: response.ok, avatar: body }
}

export async function getGear(botId = '') {
  if (isStaticMode) return staticGetGear(botId)
  const response = await globalThis.fetch(botQuery('/v1/gear', botId), {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('gear failed')
  const body = await readJson(response)
  if (!body || !Array.isArray(body.items)) throw new Error('gear failed')
  const refunded = typeof body.refunded_retired_slices === 'number' ? body.refunded_retired_slices : 0
  return {
    items: body.items,
    wishlistId: typeof body.wishlist_id === 'string' ? body.wishlist_id : '',
    treats: Array.isArray(body.treats) ? body.treats : [],
    botId: typeof body.bot_id === 'string' ? body.bot_id : '',
    botName: typeof body.bot_name === 'string' ? body.bot_name : '',
    refundedRetiredSlices: refunded,
    refunded_retired_slices: refunded,
    combos: Array.isArray(body.combos) ? body.combos : [],
    comboProgress: Array.isArray(body.combo_progress) ? body.combo_progress : [],
    completedCombos: Array.isArray(body.completed_combos) ? body.completed_combos : [],
    ownedIds: Array.isArray(body.owned_ids) ? body.owned_ids : [],
    equippedIds: Array.isArray(body.equipped_ids) ? body.equipped_ids : [],
    controlMode: typeof body.control_mode === 'string' ? body.control_mode : (body.controlMode || 'agent_led'),
    purchases: Array.isArray(body.purchases) ? body.purchases : [],
    pendingClaim: body.pendingClaim || body.pending_claim || null,
    lookLocked: Boolean(body.look_locked || body.lookLocked),
  }
}

// equip may be a boolean (legacy) or an options object { equip, botId }.
// equip: false on an unowned item buys it into inventory without wearing it.
export async function postControlMode(mode, botId = '') {
  if (isStaticMode) return staticSetControlMode(botId || 'default', mode)
  let response
  try {
    response = await globalThis.fetch('/v1/gear/mode', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(withBot({ mode }, botId)),
    })
  } catch {
    return { ok: false }
  }
  const body = await readJson(response)
  return { ok: response.ok, controlMode: body && body.control_mode, purchases: body && body.purchases }
}

export async function postGear(id, equip, botId = '', decidedBy = '') {
  if (isStaticMode) return staticPostGear(id, equip, botId, decidedBy || undefined)
  let equipFlag = equip
  let bot = botId
  if (equip && typeof equip === 'object') {
    equipFlag = equip.equip !== false
    if (!bot && typeof equip.botId === 'string') bot = equip.botId
    if (!bot && typeof equip.bot_id === 'string') bot = equip.bot_id
  }
  let response
  try {
    response = await globalThis.fetch(`/v1/gear/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(withBot({ equip: Boolean(equipFlag) }, bot)),
    })
  } catch {
    return { ok: false, error: 'network', reason: '' }
  }
  const body = await readJson(response)
  if (response.ok) {
    return {
      ok: true,
      error: '',
      reason: '',
      item: body,
      cost: body && typeof body.cost === 'number' ? body.cost : 0,
      balance: body && typeof body.balance === 'number' ? body.balance : null,
      decidedBy: body && typeof body.decided_by === 'string' ? body.decided_by : '',
      purchaseUrl: body && typeof body.purchase_url === 'string' ? body.purchase_url : '',
      replyLine: body && typeof body.reply_line === 'string' ? body.reply_line : '',
    }
  }
  if (response.status === 409 && body && body.error === 'agent-led') {
    return {
      ok: false,
      error: 'agent-led',
      reason: typeof body.reason === 'string' ? body.reason : 'Your bot chooses its own items. Ask your bot, or choose to pick items yourself.',
    }
  }
  return {
    ok: false,
    error: body && typeof body.error === 'string' ? body.error : 'failed',
    reason: body && typeof body.reason === 'string' ? body.reason : '',
  }
}

// postWishlist(itemId) | postWishlist(itemId, botId) | postWishlist(itemId, active, botId).
// active === false clears the pin (sends an empty item_id).
export async function postWishlist(itemId, active, botId = '') {
  if (isStaticMode) return staticPostWishlist(itemId, typeof active === 'string' ? active : botId)
  let bot = botId
  let target = itemId
  if (typeof active === 'string') {
    if (!bot) bot = active
  } else if (active === false) {
    target = ''
  }
  let response
  try {
    response = await globalThis.fetch('/v1/gear/wishlist', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(withBot({ item_id: target }, bot)),
    })
  } catch {
    return { ok: false, wishlistId: '' }
  }
  const body = await readJson(response)
  if (!response.ok) return { ok: false, wishlistId: '' }
  return {
    ok: true,
    wishlistId: body && typeof body.wishlist_id === 'string' ? body.wishlist_id : '',
  }
}

export async function getBowl() {
  if (isStaticMode) return { ingredients: [], counts: { flour: 0, sugar_eggs: 0, frosting: 0 }, points: 0, bake_threshold: 3, ready_to_bake: false, golden_candle: false, slice_quality: 'light' }
  const response = await globalThis.fetch('/v1/bowl', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('bowl failed')
  const body = await readJson(response)
  if (!body || typeof body.points !== 'number') throw new Error('bowl failed')
  return body
}

export async function postBowlIngredient(payload) {
  if (isStaticMode) return { ok: false, error: 'This feature is only available in the local bakery.', reason: 'static-mode', bowl: null }
  let response
  try {
    response = await globalThis.fetch('/v1/bowl/ingredients', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
  } catch {
    return { ok: false, error: 'network', reason: '', bowl: null }
  }
  const body = await readJson(response)
  if (response.ok) {
    return { ok: true, error: '', reason: '', bowl: body }
  }
  return {
    ok: false,
    error: body && typeof body.error === 'string' ? body.error : 'failed',
    reason: body && typeof body.reason === 'string' ? body.reason : '',
    bowl: null,
  }
}

export async function postBowlBake() {
  if (isStaticMode) return { ok: false, error: 'This feature is only available in the local bakery.', reason: 'static-mode', data: null }
  let response
  try {
    response = await globalThis.fetch('/v1/bowl/bake', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    })
  } catch {
    return { ok: false, error: 'network', reason: '', data: null }
  }
  const body = await readJson(response)
  if (response.ok) {
    return { ok: true, error: '', reason: '', data: body }
  }
  return {
    ok: false,
    error: body && typeof body.error === 'string' ? body.error : 'failed',
    reason: body && typeof body.reason === 'string' ? body.reason : '',
    data: null,
  }
}

export async function postTreat(treatId, botId = '') {
  if (isStaticMode) return { ok: false, error: 'This feature is only available in the local bakery.', reason: 'static-mode', treat: null }
  let response
  try {
    response = await globalThis.fetch('/v1/gear/treat', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(withBot({ treat_id: treatId }, botId)),
    })
  } catch {
    return { ok: false, error: 'network', reason: '', treat: null }
  }
  const body = await readJson(response)
  if (response.ok) {
    return { ok: true, error: '', reason: '', treat: body }
  }
  return {
    ok: false,
    error: body && typeof body.error === 'string' ? body.error : 'failed',
    reason: body && typeof body.reason === 'string' ? body.reason : '',
    treat: null,
  }
}

async function loadArcadeAdapter() {
  return import('./arcadeWasm.js')
}

export async function getCartridges(includeHidden = false, botId = '') {
  if (isStaticMode) {
    const a = await loadArcadeAdapter()
    return a.arcadeGetCartridges(includeHidden, botId)
  }
  const suffix = includeHidden ? '?include_hidden=true' : ''
  const response = await globalThis.fetch('/v1/cartridges' + suffix, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('cartridges failed')
  const body = await readJson(response)
  if (!body || !Array.isArray(body.cartridges)) throw new Error('cartridges failed')
  return body
}

export async function postCartridgeUnlock(id, botId = '') {
  if (isStaticMode) {
    const a = await loadArcadeAdapter()
    return a.arcadePostUnlock(id, botId)
  }
  const response = await globalThis.fetch('/v1/cartridges/' + encodeURIComponent(id) + '/unlock', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  })
  const body = await readJson(response)
  if (response.ok) return { ok: true, data: body }
  return {
    ok: false,
    error: body && typeof body.error === 'string' ? body.error : 'unlock-failed',
    reason: body && typeof body.reason === 'string' ? body.reason : '',
  }
}

function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export async function postCartridgeSession(id, payload = {}, botId = '') {
  if (isStaticMode) {
    const a = await loadArcadeAdapter()
    return a.arcadePostSession(id, payload, botId)
  }
  const response = await globalThis.fetch('/v1/cartridges/' + encodeURIComponent(id) + '/sessions', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ tz: browserTimeZone(), ...payload }),
  })
  const body = await readJson(response)
  if (response.ok) return { ok: true, session: body }
  return {
    ok: false,
    error: body && typeof body.error === 'string' ? body.error : 'session-failed',
    reason: body && typeof body.reason === 'string' ? body.reason : '',
  }
}

export async function getCartridgeSession(id, sessionId) {
  if (isStaticMode) {
    const a = await loadArcadeAdapter()
    return a.arcadeGetSession(id, sessionId)
  }
  const response = await globalThis.fetch(
    '/v1/cartridges/' + encodeURIComponent(id) + '/sessions/' + encodeURIComponent(sessionId) + '?tz=' + encodeURIComponent(browserTimeZone()),
    { headers: { Accept: 'application/json' } },
  )
  const body = await readJson(response)
  if (response.ok) return { ok: true, session: body }
  return {
    ok: false,
    error: body && typeof body.error === 'string' ? body.error : 'not-found',
    reason: body && typeof body.reason === 'string' ? body.reason : '',
  }
}

export async function postCartridgeAction(id, sessionId, action) {
  if (isStaticMode) {
    const a = await loadArcadeAdapter()
    return a.arcadePostAction(id, sessionId, action)
  }
  const response = await globalThis.fetch(
    '/v1/cartridges/' + encodeURIComponent(id) + '/sessions/' + encodeURIComponent(sessionId) + '/actions',
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ tz: browserTimeZone(), ...action }),
    },
  )
  const body = await readJson(response)
  if (response.ok) return { ok: true, data: body }
  return {
    ok: false,
    error: body && typeof body.error === 'string' ? body.error : 'action-failed',
    reason: body && typeof body.reason === 'string' ? body.reason : '',
  }
}

export async function getCartridgeLeaderboard(id) {
  if (isStaticMode) {
    const a = await loadArcadeAdapter()
    return a.arcadeGetLeaderboard(id)
  }
  const response = await globalThis.fetch('/v1/cartridges/' + encodeURIComponent(id) + '/leaderboard', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return []
  const body = await readJson(response)
  return body && Array.isArray(body.entries) ? body.entries : []
}

export async function postDungeonAutoDelve(payload = {}, botId = '') {
  if (isStaticMode) {
    const a = await loadArcadeAdapter()
    return a.arcadePostAutoDelve(payload, botId)
  }
  const response = await globalThis.fetch('/v1/cartridges/dungeon-crawler/auto-delve', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ tz: browserTimeZone(), ...payload }),
  })
  const body = await readJson(response)
  if (response.ok) return { ok: true, replay: body }
  return {
    ok: false,
    error: body && typeof body.error === 'string' ? body.error : 'auto-delve-failed',
    reason: body && typeof body.reason === 'string' ? body.reason : '',
  }
}

export async function postCartridgeExpand(id, upgrade, botId = '') {
  if (isStaticMode) {
    const a = await loadArcadeAdapter()
    return a.arcadePostExpand(id, upgrade, botId)
  }
  const response = await globalThis.fetch('/v1/cartridges/' + encodeURIComponent(id) + '/expand', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ upgrade }),
  })
  const body = await readJson(response)
  if (response.ok) return { ok: true, data: body }
  return {
    ok: false,
    error: body && typeof body.error === 'string' ? body.error : 'expand-failed',
    reason: body && typeof body.reason === 'string' ? body.reason : '',
  }
}

export async function getCartridgeAwards() {
  if (isStaticMode) {
    const a = await loadArcadeAdapter()
    return a.arcadeGetAwards()
  }
  const response = await globalThis.fetch('/v1/cartridges/awards', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return { awards: [], stats: {}, unlocked_count: 0, total_count: 0 }
  const body = await readJson(response)
  return body || { awards: [], stats: {}, unlocked_count: 0, total_count: 0 }
}


export async function getBots() {
  if (isStaticMode) return staticGetBots()
  const response = await globalThis.fetch('/v1/bots', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return { bots: [], shoutouts: [] }
  const body = await readJson(response)
  return body || { bots: [], shoutouts: [] }
}

export async function getMilestones() {
  if (isStaticMode) return { milestones: [], release_cakes: 0, bug_squash_tarts: 0 }
  const response = await globalThis.fetch('/v1/milestones', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return { milestones: [], release_cakes: 0, bug_squash_tarts: 0 }
  const body = await readJson(response)
  return body || { milestones: [], release_cakes: 0, bug_squash_tarts: 0 }
}

export async function getDailyChallenge() {
  if (isStaticMode) {
    const a = await loadArcadeAdapter()
    return a.arcadeGetDaily()
  }
  const response = await globalThis.fetch('/v1/cartridges/daily?tz=' + encodeURIComponent(browserTimeZone()), {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return null
  return await readJson(response)
}

export async function postDungeonFloorNote(payload) {
  if (isStaticMode) {
    const a = await loadArcadeAdapter()
    return a.arcadePostFloorNote(payload)
  }
  const response = await globalThis.fetch('/v1/cartridges/dungeon-crawler/notes', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  const body = await readJson(response)
  if (response.ok) return { ok: true, data: body }
  return {
    ok: false,
    error: body && typeof body.error === 'string' ? body.error : 'note-failed',
  }
}

export async function getPraise(limit = 10) {
  if (isStaticMode) return staticGetPraise(limit)
  const response = await globalThis.fetch('/v1/praise?limit=' + encodeURIComponent(String(limit)), {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return { praise: [], total: 0 }
  const body = await readJson(response)
  return body && Array.isArray(body.praise) ? body : { praise: [], total: 0 }
}

export async function getCakesGallery() {
  if (isStaticMode) return staticGetCakesGallery()
  const response = await globalThis.fetch('/v1/cakes/gallery', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    return { cakes: [], total_full_cakes: 0, current_cake_progress: 0, slices_per_cake: 7 }
  }
  const body = await readJson(response)
  return body && Array.isArray(body.cakes)
    ? body
    : { cakes: [], total_full_cakes: 0, current_cake_progress: 0, slices_per_cake: 7 }
}

export async function postCakeNote(payload) {
  if (isStaticMode) return staticPostCakeNote(payload)
  const response = await globalThis.fetch('/v1/cakes/notes', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  const body = await readJson(response)
  if (response.ok) return { ok: true, note: body && body.note ? body.note : null }
  return {
    ok: false,
    error: body && typeof body.message === 'string' && body.message ? body.message : 'Could not save dedication note.',
  }
}

export async function postBotShoutout(payload) {
  if (isStaticMode) return staticPostBotShoutout(payload)
  const response = await globalThis.fetch('/v1/bots/shoutouts', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  const body = await readJson(response)
  if (response.ok) return { ok: true, shoutout: body && body.shoutout ? body.shoutout : null }
  return {
    ok: false,
    error: body && typeof body.message === 'string' && body.message ? body.message : 'Could not send shoutout.',
  }
}
