<script setup lang="ts">
/**
 * @component
 * Batch (command line) mode entry point.
 * It renders nothing on screen: the 3D canvas is created by `CliScene`
 * and appended directly to the document. Used only by the `#/cli` route.
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2026-11-28
 *
 * Copyright 2026 Mario Valle
 *
 * This file is part of STMng.
 *
 * STMng is free software: you can redistribute it and/or modify
 * it under the terms of the version 3 of the GNU General Public License
 * as published by the Free Software Foundation.
 *
 * STMng is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with STMng. If not, see https://gnu.org/licenses/ .
 */
import {onMounted} from "vue";
import {runCliClient} from "./CliClient";

onMounted(() => {
    runCliClient();
});

</script>


<template>
  <div class="cli-root" />
</template>


<style scoped>
.cli-root {
  display: none;
}
</style>