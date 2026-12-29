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

export async function postClaim(feedback) {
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
  const response = await globalThis.fetch('/v1/claims?limit=200&order=desc', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('claims failed')
  const body = await readJson(response)
  if (!body || !Array.isArray(body.claims)) throw new Error('claims failed')
  return body
}

export async function getCakes() {
  const response = await globalThis.fetch('/v1/cakes', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('cakes failed')
  const body = await readJson(response)
  if (!body || !Array.isArray(body.cakes)) throw new Error('cakes failed')
  return body.cakes
}

export async function getBalance(botId = '') {
  const response = await globalThis.fetch(botQuery('/v1/balance', botId), {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('balance failed')
  const body = await readJson(response)
  if (!body || typeof body.balance !== 'number') throw new Error('balance failed')
  return body
}

export async function getGearCatalog() {
  const response = await globalThis.fetch('/v1/gear/catalog', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('catalog failed')
  const body = await readJson(response)
  if (!body || !Array.isArray(body.items)) throw new Error('catalog failed')
  return body
}

export async function getGearManifest() {
  const response = await globalThis.fetch('/v1/gear/manifest', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('manifest failed')
  const body = await readJson(response)
  if (!body || !Array.isArray(body.items)) throw new Error('manifest failed')
  return body
}

export async function getAvatarState(botId = '') {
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
  const response = await globalThis.fetch(botQuery('/v1/avatar/options', botId), {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('avatar options failed')
  const body = await readJson(response)
  if (!body || !body.avatar) throw new Error('avatar options failed')
  return body
}

export async function patchAvatar(avatar, botId = '') {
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
  }
}

// equip may be a boolean (legacy) or an options object { equip, botId }.
// equip: false on an unowned item buys it into inventory without wearing it.
export async function postGear(id, equip, botId = '') {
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
    return { ok: true, error: '', reason: '', item: body }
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
  const response = await globalThis.fetch('/v1/bowl', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('bowl failed')
  const body = await readJson(response)
  if (!body || typeof body.points !== 'number') throw new Error('bowl failed')
  return body
}

export async function postBowlIngredient(payload) {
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

export async function getCartridges(includeHidden = false) {
  const suffix = includeHidden ? '?include_hidden=true' : ''
  const response = await globalThis.fetch('/v1/cartridges' + suffix, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('cartridges failed')
  const body = await readJson(response)
  if (!body || !Array.isArray(body.cartridges)) throw new Error('cartridges failed')
  return body
}

export async function postCartridgeUnlock(id) {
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

export async function postCartridgeSession(id, payload = {}) {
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

export async function postCartridgeAction(id, sessionId, action) {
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
  const response = await globalThis.fetch('/v1/cartridges/' + encodeURIComponent(id) + '/leaderboard', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return []
  const body = await readJson(response)
  return body && Array.isArray(body.entries) ? body.entries : []
}

export async function postDungeonAutoDelve(payload = {}) {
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

export async function postCartridgeExpand(id, upgrade) {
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
  const response = await globalThis.fetch('/v1/cartridges/awards', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return { awards: [], stats: {}, unlocked_count: 0, total_count: 0 }
  const body = await readJson(response)
  return body || { awards: [], stats: {}, unlocked_count: 0, total_count: 0 }
}


export async function getBots() {
  const response = await globalThis.fetch('/v1/bots', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return { bots: [], shoutouts: [] }
  const body = await readJson(response)
  return body || { bots: [], shoutouts: [] }
}

export async function getMilestones() {
  const response = await globalThis.fetch('/v1/milestones', {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return { milestones: [], release_cakes: 0, bug_squash_tarts: 0 }
  const body = await readJson(response)
  return body || { milestones: [], release_cakes: 0, bug_squash_tarts: 0 }
}

export async function getDailyChallenge() {
  const response = await globalThis.fetch('/v1/cartridges/daily?tz=' + encodeURIComponent(browserTimeZone()), {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return null
  return await readJson(response)
}

export async function postDungeonFloorNote(payload) {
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
  const response = await globalThis.fetch('/v1/praise?limit=' + encodeURIComponent(String(limit)), {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return { praise: [], total: 0 }
  const body = await readJson(response)
  return body && Array.isArray(body.praise) ? body : { praise: [], total: 0 }
}

export async function getCakesGallery() {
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
