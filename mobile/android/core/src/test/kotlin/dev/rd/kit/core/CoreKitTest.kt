package dev.rd.kit.core

import dev.rd.kit.ui.UiKit
import org.junit.Assert.assertEquals
import org.junit.Test

class CoreKitTest {
    @Test
    fun exposesModuleAndUiDependency() {
        assertEquals("core", CoreKit.MODULE)
        assertEquals("ui", UiKit.MODULE)
    }
}
