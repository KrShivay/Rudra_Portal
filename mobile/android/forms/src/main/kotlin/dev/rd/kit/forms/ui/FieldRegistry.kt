package dev.rd.kit.forms.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FormField
import dev.rd.kit.forms.OptionsRepository
import dev.rd.kit.ui.components.KitFormFocusState

data class FieldRenderContext(
    val field: FormField,
    val value: Any?,
    val allValues: Map<String, Any?>,
    val error: String?,
    val fieldErrors: Map<String, String>,
    val enabled: Boolean,
    val focusState: KitFormFocusState,
    val optionsRepository: OptionsRepository,
    val onValueChange: (Any?) -> Unit,
    val onAddressPartChange: (partName: String, value: String) -> Unit,
    val onBlur: () -> Unit,
    /** Publishes the flags of the selected option(s) so `hasFlag` conditions can read them. */
    val onOptionFlags: (List<String>) -> Unit = {},
    val onNextFocus: (() -> Unit)? = null,
    val modifier: Modifier = Modifier,
) {
    override fun toString(): String = "FieldRenderContext(field=${field.key}, <redacted>)"
}

fun interface FieldRenderer {
    @Composable
    fun Render(ctx: FieldRenderContext)
}

/**
 * Extensible registry mapping [FieldType] (or custom wire type / field key) to a Compose [FieldRenderer].
 */
class FieldRegistry(
    private val renderers: MutableMap<String, FieldRenderer> = LinkedHashMap(),
) {
    fun register(type: FieldType, renderer: FieldRenderer): FieldRegistry = apply {
        renderers[type.wireName] = renderer
    }

    fun register(wireType: String, renderer: FieldRenderer): FieldRegistry = apply {
        renderers[wireType] = renderer
    }

    fun resolve(field: FormField): FieldRenderer? =
        renderers[field.key] ?: renderers[field.type.wireName]

    fun registeredKeys(): Set<String> = renderers.keys.toSet()

    fun copy(): FieldRegistry = FieldRegistry(renderers.toMutableMap())

    companion object {
        fun default(): FieldRegistry = BuiltInFieldRenderers.createRegistry()
    }
}
