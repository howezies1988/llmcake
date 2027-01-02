<script setup>
import { ref } from 'vue'
import { postCakeNote } from '../adapters/api.js'

const props = defineProps({
  gallery: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits(['refresh', 'toast'])

const editingCake = ref(0)
const noteBotName = ref('Bimble')
const noteDraft = ref('')
const noteBusy = ref(false)
const noteError = ref('')

function startEditNote(cake) {
  editingCake.value = cake.cake_number
  noteBotName.value = (cake.dedication && cake.dedication.bot_name) || 'Bimble'
  noteDraft.value = (cake.dedication && cake.dedication.note) || ''
  noteError.value = ''
}

function cancelEditNote() {
  editingCake.value = 0
  noteDraft.value = ''
  noteError.value = ''
}

async function saveNote(cakeNumber) {
  const trimmed = noteDraft.value.trim()
  if (!trimmed) {
    noteError.value = 'Write a short dedication note first.'
    return
  }
  noteBusy.value = true
  noteError.value = ''
  const botName = noteBotName.value.trim() || 'Primary Baker'
  const botId = botName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'default'
  const outcome = await postCakeNote({
    cake_number: cakeNumber,
    note: trimmed,
    bot_id: botId,
    bot_name: botName,
  })
  noteBusy.value = false
  if (!outcome.ok) {
    noteError.value = outcome.error
    return
  }
  editingCake.value = 0
  noteDraft.value = ''
  emit('toast', `Saved dedication for Full Cake #${cakeNumber}!`)
  emit('refresh')
}

</script>

<template>
  <section
    aria-labelledby="feedback-mirror-heading"
    class="arcade-section feedback-mirror"
    data-testid="feedback-mirror"
  >
    <div class="section-head">
      <div>
        <p class="eyebrow">
          Cakes you and your bot have collected
        </p>
        <h2 id="feedback-mirror-heading">
          Full Cake Gallery
        </h2>
      </div>
      <div class="mirror-summary-pills">
        <span class="pill pill-wallet">
          {{ props.gallery.total_full_cakes }} Baked {{ props.gallery.total_full_cakes === 1 ? 'Full Cake' : 'Full Cakes' }}
        </span>
        <span class="rank-chip">
          Next cake: {{ props.gallery.current_cake_progress }}/{{ props.gallery.slices_per_cake }} slices
        </span>
      </div>
    </div>

    <div
      class="full-cakes-block"
      data-testid="full-cake-gallery"
    >
      <p
        v-if="props.gallery.cakes.length === 0"
        class="mirror-empty"
      >
        Every 7 slices make a full cake, and you can add a note to each one.
      </p>
      <div
        v-else
        class="full-cakes-grid"
      >
        <article
          v-for="cake in props.gallery.cakes"
          :key="cake.cake_number"
          :data-testid="'full-cake-card-' + cake.cake_number"
          class="full-cake-card"
        >
          <div class="full-cake-head">
            <div>
              <strong class="full-cake-title">Full Cake #{{ cake.cake_number }}</strong>
              <span class="full-cake-range">Slices {{ cake.slice_range }}</span>
            </div>
            <span
              class="receipt-pill"
              title="Code that verifies which 7 slices made this cake"
            >
              #{{ cake.provenance_hash }}
            </span>
          </div>

          <ul
            aria-label="Slices in this full cake"
            class="cake-slice-chips"
          >
            <li
              v-for="sl in cake.slices"
              :key="sl.seq"
              :title="'#' + sl.receipt + ' — ' + sl.feedback"
              class="cake-slice-chip"
            >
              {{ sl.cake_name }}
            </li>
          </ul>

          <div
            v-if="editingCake === cake.cake_number"
            class="dedication-form"
          >
            <div class="dedication-form-row">
              <label class="mirror-label">
                Baker
                <input
                  v-model="noteBotName"
                  class="mirror-input"
                  maxlength="64"
                  placeholder="Bimble"
                  type="text"
                >
              </label>
            </div>
            <label class="mirror-label">
              Dedication Note ({{ noteDraft.length }}/280)
              <textarea
                v-model="noteDraft"
                class="mirror-textarea"
                maxlength="280"
                placeholder="What did you build together to earn these 7 slices?"
                rows="2"
              />
            </label>
            <p
              v-if="noteError"
              class="mirror-error"
              role="alert"
            >
              {{ noteError }}
            </p>
            <div class="dedication-form-actions">
              <button
                :disabled="noteBusy"
                class="arcade-btn btn-primary btn-sm"
                type="button"
                @click="saveNote(cake.cake_number)"
              >
                {{ noteBusy ? 'Saving…' : 'Save Note' }}
              </button>
              <button
                class="arcade-btn btn-secondary btn-sm"
                type="button"
                @click="cancelEditNote"
              >
                Cancel
              </button>
            </div>
          </div>

          <div
            v-else-if="cake.dedication"
            class="dedication-box"
          >
            <p class="dedication-quote">
              “{{ cake.dedication.note }}”
            </p>
            <div class="dedication-meta">
              <span>— {{ cake.dedication.bot_name || 'Primary Baker' }}</span>
              <button
                class="link-btn"
                type="button"
                @click="startEditNote(cake)"
              >
                Edit Note
              </button>
            </div>
          </div>

          <div
            v-else
            class="dedication-empty"
          >
            <span>No dedication note yet.</span>
            <button
              class="link-btn"
              type="button"
              @click="startEditNote(cake)"
            >
              + Add Baker's Note
            </button>
          </div>
        </article>
      </div>
    </div>

  </section>
</template>
