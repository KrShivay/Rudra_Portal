# Consumer ProGuard / R8 rules for :camera

# Keep CaptureActivity launched via CaptureContract
-keep class dev.rd.kit.camera.CaptureActivity

# Keep @Serializable models in dev.rd.kit.camera
-if @kotlinx.serialization.Serializable class dev.rd.kit.camera.**
-keepclassmembers class <1> {
    static <1>$Companion Companion;
}
-if @kotlinx.serialization.Serializable class dev.rd.kit.camera.**
-keep class <1>$Companion {
    kotlinx.serialization.KSerializer serializer(...);
}
-if @kotlinx.serialization.Serializable class dev.rd.kit.camera.**
-keep class <1>$serializer { *; }
