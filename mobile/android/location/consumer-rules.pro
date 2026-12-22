# Consumer ProGuard / R8 rules for :location

# Keep WorkManager worker constructor instantiated via reflection
-keep class dev.rd.kit.location.tracking.LocationTrailUploadWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# Keep foreground tracking service
-keep class dev.rd.kit.location.tracking.LocationTrackingService

# Keep @Serializable models in dev.rd.kit.location
-if @kotlinx.serialization.Serializable class dev.rd.kit.location.**
-keepclassmembers class <1> {
    static <1>$Companion Companion;
}
-if @kotlinx.serialization.Serializable class dev.rd.kit.location.**
-keep class <1>$Companion {
    kotlinx.serialization.KSerializer serializer(...);
}
-if @kotlinx.serialization.Serializable class dev.rd.kit.location.**
-keep class <1>$serializer { *; }
