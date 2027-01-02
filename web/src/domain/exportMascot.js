function triggerDownload(blob, filename) {
  const url = globalThis.URL.createObjectURL(blob)
  const link = globalThis.document.createElement('a')
  link.href = url
  link.download = filename
  globalThis.document.body.appendChild(link)
  link.click()
  link.remove()
  globalThis.setTimeout(() => globalThis.URL.revokeObjectURL(url), 1000)
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export async function exportMascotCard({
  mascotEl,
  rank,
  rankTitle,
  slices,
  fullCakes,
  streakDays,
  equippedNames,
}) {
  if (!mascotEl) return false

  const rankLine = `Rank ${rank} · ${rankTitle}`
  const statsParts = [
    `${slices} ${slices === 1 ? 'Slice' : 'Slices'}`,
    `${fullCakes} ${fullCakes === 1 ? 'Full Cake' : 'Full Cakes'}`,
  ]
  if (streakDays > 0) {
    statsParts.push(`${streakDays}d Streak`)
  }
  const statsLine = statsParts.join(' · ')
  const gearLine = equippedNames.length > 0
    ? `Wearing: ${equippedNames.slice(0, 3).join(', ')}${equippedNames.length > 3 ? ` +${equippedNames.length - 3}` : ''}`
    : 'Fresh out of the oven'

  try {
    if (typeof mascotEl.decode === 'function') {
      await mascotEl.decode()
    }
    const canvas = globalThis.document.createElement('canvas')
    canvas.width = 1120
    canvas.height = 1280
    const ctx = canvas.getContext('2d')
    if (!ctx) return false
    ctx.scale(2, 2)

    ctx.fillStyle = '#FFF7EA'
    roundRect(ctx, 0, 0, 560, 640, 34)
    ctx.fill()
    ctx.fillStyle = '#2A1B2E'
    roundRect(ctx, 18, 18, 520, 600, 28)
    ctx.fill()
    ctx.fillStyle = '#FFFDF9'
    roundRect(ctx, 10, 10, 520, 600, 28)
    ctx.fill()
    ctx.lineWidth = 6
    ctx.strokeStyle = '#2A1B2E'
    ctx.stroke()

    ctx.fillStyle = '#FF4D8D'
    roundRect(ctx, 34, 34, 136, 36, 18)
    ctx.fill()
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.fillStyle = '#FFFFFF'
    ctx.font = '900 18px ui-rounded, Nunito, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('llmcake', 102, 52)

    ctx.fillStyle = '#2EC4FF'
    roundRect(ctx, 336, 34, 170, 36, 18)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#2A1B2E'
    ctx.font = '800 15px ui-rounded, Nunito, system-ui, sans-serif'
    ctx.fillText(rankLine, 421, 52)

    const boxX = 60
    const boxY = 84
    const boxW = 420
    const boxH = 380
    const srcW = mascotEl.naturalWidth || 443
    const srcH = mascotEl.naturalHeight || 394
    const scale = Math.min(boxW / srcW, boxH / srcH)
    const drawW = srcW * scale
    const drawH = srcH * scale
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(
      mascotEl,
      boxX + (boxW - drawW) / 2,
      boxY + (boxH - drawH) / 2,
      drawW,
      drawH,
    )

    ctx.fillStyle = '#FFF7EA'
    roundRect(ctx, 34, 476, 472, 106, 20)
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#2A1B2E'
    ctx.stroke()
    ctx.fillStyle = '#2A1B2E'
    ctx.font = '900 22px ui-rounded, Nunito, system-ui, sans-serif'
    ctx.fillText(statsLine, 270, 514)
    ctx.fillStyle = '#6B566E'
    ctx.font = '700 16px ui-rounded, Nunito, system-ui, sans-serif'
    ctx.fillText(gearLine, 270, 550)

    const pngBlob = await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('no-blob'))
      }, 'image/png')
    })
    triggerDownload(pngBlob, 'llmcake-mascot.png')
    return true
  } catch {
    return false
  }
}
