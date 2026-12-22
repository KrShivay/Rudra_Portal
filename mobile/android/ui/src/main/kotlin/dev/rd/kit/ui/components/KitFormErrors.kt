package dev.rd.kit.ui.components

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester

/**
 * Shared FE-d form error coordinator: keeps [FocusRequester] and [BringIntoViewRequester]
 * instances per field key in visual order, and scrolls to + focuses the first field with a
 * non-blank error message.
 */
@OptIn(ExperimentalFoundationApi::class)
@Stable
class KitFormFocusState(
    private val fieldOrder: List<String>,
) {
    private val focusRequesters = LinkedHashMap<String, FocusRequester>()
    private val bringIntoViewRequesters = LinkedHashMap<String, BringIntoViewRequester>()

    fun focusRequester(field: String): FocusRequester =
        focusRequesters.getOrPut(field) { FocusRequester() }

    @OptIn(ExperimentalFoundationApi::class)
    fun bringIntoViewRequester(field: String): BringIntoViewRequester =
        bringIntoViewRequesters.getOrPut(field) { BringIntoViewRequester() }

    fun firstErrorField(errors: Map<String, String?>): String? =
        fieldOrder.firstOrNull { !errors[it].isNullOrBlank() }
            ?: errors.entries.firstOrNull { !it.value.isNullOrBlank() }?.key

    @OptIn(ExperimentalFoundationApi::class)
    suspend fun scrollToAndFocusFirst(
        errors: Map<String, String?>,
        lazyListState: LazyListState? = null,
        lazyItemIndex: ((String) -> Int?)? = null,
    ) {
        val first = firstErrorField(errors) ?: return
        if (lazyListState != null && lazyItemIndex != null) {
            lazyItemIndex(first)?.let { idx ->
                runCatching { lazyListState.animateScrollToItem(idx.coerceAtLeast(0)) }
            }
        }
        runCatching { bringIntoViewRequesters[first]?.bringIntoView() }
        runCatching { focusRequesters[first]?.requestFocus() }
    }
}

@Composable
fun rememberKitFormFocusState(vararg fieldOrder: String): KitFormFocusState {
    val keys = fieldOrder.toList()
    return remember(keys) { KitFormFocusState(keys) }
}

@OptIn(ExperimentalFoundationApi::class)
fun Modifier.kitFormField(
    state: KitFormFocusState,
    field: String,
    focusable: Boolean = true,
): Modifier = this
    .bringIntoViewRequester(state.bringIntoViewRequester(field))
    .then(if (focusable) Modifier.focusRequester(state.focusRequester(field)) else Modifier)

@Composable
fun KitScrollToFirstErrorEffect(
    errors: Map<String, String?>,
    formState: KitFormFocusState,
    lazyListState: LazyListState? = null,
    lazyItemIndex: ((String) -> Int?)? = null,
) {
    LaunchedEffect(errors) {
        if (errors.values.any { !it.isNullOrBlank() }) {
            formState.scrollToAndFocusFirst(errors, lazyListState, lazyItemIndex)
        }
    }
}

/** Maps server `fieldErrors` (path -> message list) onto client form field keys. */
object KitFieldErrorMapper {
    fun firstMessage(
        fieldErrors: Map<String, List<String>>,
        vararg keys: String,
    ): String? = keys.firstNotNullOfOrNull { key ->
        fieldErrors[key]?.firstOrNull { it.isNotBlank() }
    }

    fun mapServerErrors(
        fieldErrors: Map<String, List<String>>,
        vararg aliases: Pair<String, List<String>>,
    ): Map<String, String> {
        if (fieldErrors.isEmpty()) return emptyMap()
        return buildMap {
            for ((targetKey, serverKeys) in aliases) {
                val msg = serverKeys.firstNotNullOfOrNull { key ->
                    fieldErrors[key]?.firstOrNull { it.isNotBlank() }
                }
                if (msg != null) put(targetKey, msg)
            }
        }
    }
}
