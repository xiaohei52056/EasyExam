<script setup>
defineProps({
  field: { type: String, required: true },
  message: { type: String, default: '' }
})
</script>

<template>
  <div v-if="message" class="field-error" role="alert" :data-error-for="field">
    {{ message }}
  </div>
</template>