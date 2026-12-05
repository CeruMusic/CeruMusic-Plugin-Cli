<script setup>
import { ref } from 'vue'
import { useAction, useViewState } from '@shiqianjiang/ceru-plugin-sdk/vue'

const showLabel = useAction('sample-label')
const state = useViewState()
const error = ref('')

async function loadLabel() {
  error.value = ''
  try {
    await showLabel()
  } catch (reason) {
    error.value = String(reason)
  }
}
</script>

<template>
  <section>
    <button type="button" @click="loadLabel">Show fixture label</button>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else aria-live="polite">{{ state.label || 'No label yet' }}</p>
  </section>
</template>
