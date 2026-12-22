package dev.rd.kit.location

import java.io.File
import java.util.zip.ZipFile
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Release builds of :location must not ship debug, simulator, demo or test-only classes. */
class ReleaseLocationAbsenceTest {

    private val banned = Regex("(Simulated|Simulator|Fake|Debug|Demo|Gallery|Sandbox)")

    private fun shippedClassNames(): List<String> {
        val location = File(LocationKit::class.java.protectionDomain.codeSource.location.toURI())
        return if (location.isDirectory) {
            location.walkTopDown().filter { it.isFile && it.extension == "class" }
                .map { it.relativeTo(location).path.removeSuffix(".class").replace(File.separatorChar, '.') }
                .toList()
        } else {
            ZipFile(location).use { zip ->
                zip.entries().asSequence().map { it.name }.filter { it.endsWith(".class") }
                    .map { it.removeSuffix(".class").replace('/', '.') }.toList()
            }
        }
    }

    @Test
    fun releaseClassesHaveNoDebugOrSimulatorTypes() {
        val names = shippedClassNames()
        assertTrue("no :location classes found", names.any { it.startsWith("dev.rd.kit.location.") })
        val offenders = names.filter { name -> banned.containsMatchIn(name.substringAfterLast('.')) }
        assertEquals("Debug or simulator types in release :location: $offenders", emptyList<String>(), offenders)
    }

    @Test
    fun releaseClasspathHasNoSimulatedBackend() {
        listOf("dev.rd.kit.core.SimulatedBackend", "dev.rd.kit.demo.DemoActivity").forEach { name ->
            try {
                Class.forName(name, false, javaClass.classLoader)
                throw AssertionError("Release build must not contain $name")
            } catch (_: ClassNotFoundException) {
                // Expected.
            }
        }
    }
}
