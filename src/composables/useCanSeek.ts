import { useActiveAudioSource } from "@/composables/activeAudioSource";
import { useActiveSource } from "@/composables/activeSource";
import { MediaType } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { computed, toRef } from "vue";

/**
 * Whether the active player can seek within what it is playing.
 */
export function useCanSeek() {
  const { activeSource } = useActiveSource(toRef(store, "activePlayer"));
  const { activeAudioSource } = useActiveAudioSource(
    toRef(store, "activePlayer"),
  );

  const canSeek = computed(() => {
    if (store.activePlayer?.powered === false) return false;
    const currentMediaDuration = store.activePlayer?.current_media?.duration;
    const currentMediaHasDuration = !!currentMediaDuration;

    // AudioSource queue items carry their own capability flags; defer to them
    // before falling back to the player's source-list source.
    if (activeAudioSource.value) {
      return activeAudioSource.value.can_seek && currentMediaHasDuration;
    }

    // Check if active source allows seeking
    if (activeSource.value) {
      // Disallow seeking for radio streams (or other duration-less streams)
      const isRadio =
        store.activePlayer?.current_media?.media_type == MediaType.RADIO ||
        store.activePlayer?.current_media?.duration == null;
      if (isRadio) return false;

      // If the active source reports can_seek, allow seeking when there is a
      // duration available.
      if (activeSource.value.can_seek && currentMediaHasDuration) return true;
    }
    return false;
  });

  return { canSeek };
}
