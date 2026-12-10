<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
const read = () => new Date().toLocaleTimeString('uk', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const time = ref(read());
const timer = setInterval(() => { time.value = read(); }, 5000);
onBeforeUnmount(() => clearInterval(timer));
</script>
<template><time class="clock">{{ time }}</time></template>
